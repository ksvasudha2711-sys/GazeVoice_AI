const express = require('express');
const PDFDocument = require('pdfkit');
const { getOne, getAll } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { getAuthorizedPatientIds, canAccessPatient } = require('../utils/authorization');

const router = express.Router();

async function buildReportSummary(patientId, dateFrom, dateTo) {
  const patient = await getOne(
    `SELECT u.id, u.name, u.email, u.phone, p.room_number, p.condition_summary
     FROM users u
     LEFT JOIN patients p ON p.id = u.id
     WHERE u.id = $1 AND u.role = 'patient'`,
    [patientId]
  );

  if (!patient) return null;

  const fromIso = new Date(`${dateFrom}T00:00:00.000Z`).toISOString();
  const toIso = new Date(`${dateTo}T23:59:59.999Z`).toISOString();

  const [messages, alerts, medications, appointments, cryingEvents, visibilityEvents] =
    await Promise.all([
      getAll(
        `SELECT message, category, input_method, status, caregiver_response, created_at
         FROM communication_messages
         WHERE patient_id = $1 AND created_at >= $2 AND created_at <= $3
         ORDER BY created_at DESC`,
        [patientId, fromIso, toIso]
      ),
      getAll(
        `SELECT category, severity, confirmation_method, delivery_status, caregiver_response, created_at
         FROM emergency_alerts
         WHERE patient_id = $1 AND created_at >= $2 AND created_at <= $3
         ORDER BY created_at DESC`,
        [patientId, fromIso, toIso]
      ),
      getAll(
        `SELECT medication_name, dosage, schedule_time, status
         FROM medication_reminders
         WHERE patient_id = $1
         ORDER BY schedule_time ASC`,
        [patientId]
      ),
      getAll(
        `SELECT title, appointment_time, location, status
         FROM appointments
         WHERE patient_id = $1
         ORDER BY appointment_time ASC`,
        [patientId]
      ),
      getAll(
        `SELECT confidence, status, created_at
         FROM crying_detection_events
         WHERE patient_id = $1 AND created_at >= $2 AND created_at <= $3`,
        [patientId, fromIso, toIso]
      ),
      getAll(
        `SELECT event_type, duration_sec, status, created_at
         FROM patient_visibility_events
         WHERE patient_id = $1 AND created_at >= $2 AND created_at <= $3`,
        [patientId, fromIso, toIso]
      ),
    ]);

  const freqMap = new Map();
  for (const m of messages) {
    freqMap.set(m.message, (freqMap.get(m.message) || 0) + 1);
  }
  const topMessages = Array.from(freqMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([message, count]) => ({ message, count }));

  return {
    patient,
    dateFrom,
    dateTo,
    generatedAt: new Date().toISOString(),
    totals: {
      communications: messages.length,
      eyeGazeSelections: messages.filter((m) => String(m.input_method).includes('eye')).length,
      emergencyAlerts: alerts.length,
      cryingDetections: cryingEvents.length,
      visibilityIncidents: visibilityEvents.filter((v) => v.event_type === 'not_visible').length,
    },
    topMessages,
    recentAlerts: alerts.slice(0, 10),
    medications,
    appointments,
  };
}

// List generated reports strictly for authorized patients
router.get(
  '/',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  async (req, res) => {
    try {
      const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
      if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
        return res.status(403).json({ error: 'Access denied to patient reports.' });
      }
      const authorizedIds = requestedId
        ? [requestedId]
        : await getAuthorizedPatientIds(req.user);
      if (authorizedIds.length === 0) return res.json({ reports: [] });

      const rows = await getAll(
        `SELECT dr.*, p.name AS patient_name, d.name AS doctor_name
         FROM doctor_reports dr
         JOIN users p ON p.id = dr.patient_id
         JOIN users d ON d.id = dr.doctor_id
         WHERE dr.patient_id = ANY($1::int[])
         ORDER BY dr.created_at DESC, dr.id DESC LIMIT 40`,
        [authorizedIds]
      );

      const reports = rows.map((r) => ({
        ...r,
        summary: JSON.parse(r.summary_json),
      }));

      return res.json({ reports });
    } catch (err) {
      console.error('List reports error:', err);
      return res.status(500).json({ error: 'Failed to load reports.' });
    }
  }
);

// Generate a Smart Doctor Report from actual stored patient records
router.post(
  '/generate',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  async (req, res) => {
    try {
      const { patientId, dateFrom, dateTo } = req.body || {};
      const pid = req.user.role === 'patient' ? req.user.id : Number(patientId);
      if (!pid) {
        return res.status(400).json({ error: 'patientId is required.' });
      }
      if (!(await canAccessPatient(req.user, pid))) {
        return res
          .status(403)
          .json({ error: 'Access denied. Patient is not assigned to your account.' });
      }

      const to = dateTo || new Date().toISOString().slice(0, 10);
      const from =
        dateFrom || new Date(Date.now() - 7 * 86400 * 1000).toISOString().slice(0, 10);

      const summary = await buildReportSummary(pid, from, to);
      if (!summary) {
        return res.status(404).json({ error: 'Patient not found.' });
      }

      const ins = await getOne(
        `INSERT INTO doctor_reports (patient_id, doctor_id, date_from, date_to, summary_json)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [pid, req.user.id, from, to, JSON.stringify(summary)]
      );

      const saved = await getOne(
        `SELECT dr.*, p.name AS patient_name, d.name AS doctor_name
         FROM doctor_reports dr
         JOIN users p ON p.id = dr.patient_id
         JOIN users d ON d.id = dr.doctor_id
         WHERE dr.id = $1`,
        [ins.id]
      );

      return res.status(201).json({
        report: {
          ...saved,
          summary,
        },
      });
    } catch (err) {
      console.error('Generate report error:', err);
      return res.status(500).json({ error: 'Failed to generate report.' });
    }
  }
);

// Export PDF strictly protected by patient authorization
router.get(
  '/:id/pdf',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  async (req, res) => {
    try {
      const reportId = Number(req.params.id);
      const row = await getOne(
        `SELECT dr.*, d.name AS generated_by_name, d.role AS generated_by_role
         FROM doctor_reports dr
         JOIN users d ON d.id = dr.doctor_id
         WHERE dr.id = $1`,
        [reportId]
      );

      if (!row) {
        return res.status(404).json({ error: 'Report not found.' });
      }
      if (!(await canAccessPatient(req.user, row.patient_id))) {
        return res.status(403).json({ error: 'Access denied to export this patient report.' });
      }

      const summary = JSON.parse(row.summary_json);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="GazeVoice_Report_${summary.patient.name.replace(/\s+/g, '_')}_${row.date_from}_to_${row.date_to}.pdf"`
      );

      const doc = new PDFDocument({ margin: 48 });
      doc.pipe(res);

      doc.fontSize(20).fillColor('#0B1220').text('GazeVoice AI — Clinical Communication Summary');
      doc
        .fontSize(10)
        .fillColor('#475569')
        .text(
          `Generated: ${new Date(row.created_at).toLocaleString()} | Prepared by: ${row.generated_by_name} (${row.generated_by_role})`
        );
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Patient Information');
      doc.fontSize(10).fillColor('#334155').text(`Name: ${summary.patient.name}`);
      doc.text(`Unit / Room: ${summary.patient.room_number || 'N/A'}`);
      doc.text(`Condition Note: ${summary.patient.condition_summary || 'N/A'}`);
      doc.text(`Date Range: ${row.date_from} to ${row.date_to}`);
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Activity Totals');
      doc
        .fontSize(10)
        .fillColor('#334155')
        .text(
          `Total Communications: ${summary.totals.communications} | Eye-Gaze Selections: ${summary.totals.eyeGazeSelections} | Emergency Alerts: ${summary.totals.emergencyAlerts} | Possible Crying Events: ${summary.totals.cryingDetections} | Visibility Losses: ${summary.totals.visibilityIncidents}`
        );
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Frequently Selected Messages');
      if (summary.topMessages.length === 0) {
        doc.fontSize(10).fillColor('#64748B').text('No messages recorded in this date range.');
      } else {
        summary.topMessages.forEach((m, i) => {
          doc.fontSize(10).fillColor('#334155').text(`${i + 1}. "${m.message}" — ${m.count} time(s)`);
        });
      }
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Emergency Alert History');
      if (summary.recentAlerts.length === 0) {
        doc.fontSize(10).fillColor('#64748B').text('No emergency alerts in this date range.');
      } else {
        summary.recentAlerts.forEach((a) => {
          doc
            .fontSize(10)
            .fillColor('#334155')
            .text(
              `• [${new Date(a.created_at).toLocaleString()}] ${a.category} (${a.delivery_status}) — ${a.caregiver_response || a.confirmation_method}`
            );
        });
      }
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Medication Reminders & Appointments');
      summary.medications.forEach((med) => {
        doc
          .fontSize(10)
          .fillColor('#334155')
          .text(
            `• Med: ${med.medication_name} (${med.dosage}) — Status: ${med.status} | Scheduled: ${new Date(med.schedule_time).toLocaleString()}`
          );
      });
      summary.appointments.forEach((ap) => {
        doc
          .fontSize(10)
          .fillColor('#334155')
          .text(
            `• Appt: ${ap.title} (${ap.status}) — ${new Date(ap.appointment_time).toLocaleString()} @ ${ap.location}`
          );
      });

      doc.moveDown(1.2);
      doc
        .fontSize(9)
        .fillColor('#64748B')
        .text(
          'Disclaimer: GazeVoice AI is an assistive communication prototype and not a certified medical diagnostic device. Observed communication metrics reflect actual logged selections only.'
        );

      doc.end();
    } catch (err) {
      console.error('Export PDF error:', err);
      return res.status(500).json({ error: 'Failed to export PDF report.' });
    }
  }
);

module.exports = router;
