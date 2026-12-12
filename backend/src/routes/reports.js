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

  const [
    messages,
    alerts,
    medications,
    appointments,
    cryingEvents,
    visibilityEvents,
    gestureEvents,
    pSettings,
  ] = await Promise.all([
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
    getAll(
      `SELECT gesture_type, blink_pattern, confidence, delivery_status, created_at
       FROM emergency_gesture_events
       WHERE patient_id = $1 AND created_at >= $2 AND created_at <= $3
       ORDER BY created_at DESC`,
      [patientId, fromIso, toIso]
    ),
    getOne(
      `SELECT learned_baseline_ear, learned_blink_samples, behaviour_learning_enabled
       FROM patient_settings
       WHERE patient_id = $1`,
      [patientId]
    ),
  ]);

  const freqMap = new Map();
  const hourMap = new Map();
  for (const m of messages) {
    freqMap.set(m.message, (freqMap.get(m.message) || 0) + 1);
    const hr = new Date(m.created_at).getHours();
    hourMap.set(hr, (hourMap.get(hr) || 0) + 1);
  }
  const topMessages = Array.from(freqMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([message, count]) => ({ message, count }));

  const peakHours = Array.from(hourMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([hour, count]) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      count,
    }));

  const eyeGazeSelections = messages.filter((m) => String(m.input_method).includes('eye')).length;
  const lipGestureSelections = messages.filter((m) => String(m.input_method).includes('lip')).length;
  const manualSelections = Math.max(0, messages.length - eyeGazeSelections - lipGestureSelections);
  const visibilityIncidents = visibilityEvents.filter((v) => v.event_type === 'not_visible').length;
  const learnedBaselineEAR = Number(pSettings?.learned_baseline_ear ?? 0.29);
  const learnedBlinkSamples = Number(pSettings?.learned_blink_samples ?? 0);

  const recordedObservations = [
    `Logged ${messages.length} total communication selection(s) between ${dateFrom} and ${dateTo} (${eyeGazeSelections} eye-gaze/blink, ${lipGestureSelections} experimental lip, ${manualSelections} touch/keyboard).`,
    `Recorded ${alerts.length} emergency alert(s), including ${gestureEvents.length} silent eye-gesture trigger(s).`,
    `Visual monitoring logged ${cryingEvents.length} possible crying indicator event(s) and ${visibilityIncidents} face-not-visible event(s).`,
  ];
  if (learnedBlinkSamples > 0) {
    recordedObservations.push(
      `Individual eye-blink baseline EAR calibrated at ${learnedBaselineEAR.toFixed(3)} across ${learnedBlinkSamples} valid open-eye samples.`
    );
  }
  if (peakHours[0]) {
    recordedObservations.push(
      `Highest logged communication frequency occurred around ${peakHours[0].label} (${peakHours[0].count} event(s)).`
    );
  }

  const aiSuggestions = [];
  if (topMessages[0]) {
    aiSuggestions.push(
      `Most repeated patient need ("${topMessages[0].message}") may warrant proactive bedside availability or quick-button positioning review.`
    );
  }
  if (alerts.length > 0 || cryingEvents.length > 0) {
    aiSuggestions.push(
      `Review timestamps of emergency alerts (${alerts.length}) and comfort indicator events (${cryingEvents.length}) against scheduled medication or positioning routines (non-diagnostic assistance note).`
    );
  } else if (messages.length === 0) {
    aiSuggestions.push(
      'No selections recorded in this period; confirm webcam calibration and patient gaze comfort during next check-in.'
    );
  }

  return {
    patient,
    dateFrom,
    dateTo,
    generatedAt: new Date().toISOString(),
    totals: {
      communications: messages.length,
      eyeGazeSelections,
      lipGestureSelections,
      manualSelections,
      emergencyAlerts: alerts.length,
      silentEmergencyGestures: gestureEvents.length,
      cryingDetections: cryingEvents.length,
      visibilityIncidents,
    },
    eyeTrackingObservations: {
      eyeGazeSelections,
      lipGestureSelections,
      manualSelections,
      silentEmergencyGestures: gestureEvents.length,
      cryingDetections: cryingEvents.length,
      visibilityIncidents,
      learnedBaselineEAR,
      learnedBlinkSamples,
    },
    behaviourSummary: {
      topMessages,
      peakHours,
      consentedLearningEnabled: pSettings ? Boolean(pSettings.behaviour_learning_enabled) : true,
    },
    topMessages,
    communicationHistory: messages.slice(0, 20),
    recentAlerts: alerts.slice(0, 10),
    medications,
    appointments,
    recordedObservations,
    aiSuggestions,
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

      doc.fontSize(13).fillColor('#0F172A').text('Eye-Tracking & Visual AI Observations');
      const etObs = summary.eyeTrackingObservations || summary.totals;
      doc
        .fontSize(10)
        .fillColor('#334155')
        .text(
          `Total Communications: ${summary.totals.communications} | Eye-Gaze/Blink: ${etObs.eyeGazeSelections} | Experimental Lip: ${etObs.lipGestureSelections || 0} | Silent SOS Gestures: ${etObs.silentEmergencyGestures || 0}`
        );
      doc.text(
        `Calibrated Blink Baseline EAR: ${Number(etObs.learnedBaselineEAR ?? 0.29).toFixed(3)} (${etObs.learnedBlinkSamples || 0} valid samples) | Possible Crying Events: ${summary.totals.cryingDetections} | Visibility Losses: ${summary.totals.visibilityIncidents}`
      );
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Behaviour Summary & Frequently Selected Messages');
      const peakHoursText = (summary.behaviourSummary?.peakHours || [])
        .map((p) => `${p.label} (${p.count})`)
        .join(', ');
      if (peakHoursText) {
        doc.fontSize(10).fillColor('#334155').text(`Peak Activity Hours: ${peakHoursText}`);
      }
      if (summary.topMessages.length === 0) {
        doc.fontSize(10).fillColor('#64748B').text('No messages recorded in this date range.');
      } else {
        summary.topMessages.forEach((m, i) => {
          doc.fontSize(10).fillColor('#334155').text(`${i + 1}. "${m.message}" — ${m.count} time(s)`);
        });
      }
      doc.moveDown(0.8);

      doc.fontSize(13).fillColor('#0F172A').text('Communication History (Recent)');
      const historyItems = (summary.communicationHistory || []).slice(0, 12);
      if (historyItems.length === 0) {
        doc.fontSize(10).fillColor('#64748B').text('No communication messages recorded in this date range.');
      } else {
        historyItems.forEach((m) => {
          doc
            .fontSize(10)
            .fillColor('#334155')
            .text(
              `• [${new Date(m.created_at).toLocaleString()}] (${m.input_method}) "${m.message}" — ${m.status}${m.caregiver_response ? ` | Reply: ${m.caregiver_response}` : ''}`
            );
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

      doc.fontSize(13).fillColor('#0F172A').text('Recorded Observations vs AI-Generated Suggestions');
      (summary.recordedObservations || []).forEach((obs) => {
        doc.fontSize(10).fillColor('#334155').text(`• [Recorded Observation] ${obs}`);
      });
      (summary.aiSuggestions || []).forEach((sug) => {
        doc.fontSize(10).fillColor('#475569').text(`• [AI Suggestion — Non-Diagnostic] ${sug}`);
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
