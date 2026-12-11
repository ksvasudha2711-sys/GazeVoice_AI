const express = require('express');
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
} = require('../utils/authorization');

const router = express.Router();

// Medical Records
router.get('/records', authenticateToken, (req, res) => {
  const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
  if (requestedId && !canAccessPatient(req.user, requestedId)) {
    return res.status(403).json({ error: 'Access denied to patient medical records.' });
  }
  const authorizedIds = requestedId ? [requestedId] : getAuthorizedPatientIds(req.user);
  if (authorizedIds.length === 0) return res.json({ records: [] });

  const placeholders = authorizedIds.map(() => '?').join(',');
  const records = db
    .prepare(
      `SELECT mr.*, u.name AS patient_name, cb.name AS created_by_name, cb.role AS created_by_role
       FROM medical_records mr
       JOIN users u ON u.id = mr.patient_id
       LEFT JOIN users cb ON cb.id = mr.created_by
       WHERE mr.patient_id IN (${placeholders})
       ORDER BY datetime(mr.recorded_at) DESC, mr.id DESC`
    )
    .all(...authorizedIds);

  return res.json({ records });
});

router.post(
  '/records',
  authenticateToken,
  requireRole('doctor', 'caregiver'),
  (req, res) => {
    const { patient_id, record_type = 'clinical_note', title, summary } = req.body || {};
    const pid = Number(patient_id);
    if (!pid || !title || !summary) {
      return res.status(400).json({ error: 'patient_id, title, and summary are required.' });
    }
    if (!canAccessPatient(req.user, pid)) {
      return res.status(403).json({ error: 'Access denied. Patient is not assigned to you.' });
    }

    const nowIso = new Date().toISOString();
    const ins = db
      .prepare(
        `INSERT INTO medical_records (patient_id, created_by, record_type, title, summary, recorded_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .run(pid, req.user.id, record_type, String(title).trim(), String(summary).trim(), nowIso);

    const record = db
      .prepare(
        `SELECT mr.*, u.name AS patient_name, cb.name AS created_by_name
         FROM medical_records mr
         JOIN users u ON u.id = mr.patient_id
         LEFT JOIN users cb ON cb.id = mr.created_by
         WHERE mr.id = ?`
      )
      .get(Number(ins.lastInsertRowid));

    return res.status(201).json({ record });
  }
);

// Medication Reminders
router.get('/medications', authenticateToken, (req, res) => {
  const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
  if (requestedId && !canAccessPatient(req.user, requestedId)) {
    return res.status(403).json({ error: 'Access denied to medication reminders.' });
  }
  const authorizedIds = requestedId ? [requestedId] : getAuthorizedPatientIds(req.user);
  if (authorizedIds.length === 0) return res.json({ medications: [] });

  const placeholders = authorizedIds.map(() => '?').join(',');
  const medications = db
    .prepare(
      `SELECT m.*, u.name AS patient_name, cb.name AS created_by_name
       FROM medication_reminders m
       JOIN users u ON u.id = m.patient_id
       LEFT JOIN users cb ON cb.id = m.created_by
       WHERE m.patient_id IN (${placeholders})
       ORDER BY datetime(m.schedule_time) ASC, m.id DESC`
    )
    .all(...authorizedIds);

  return res.json({ medications });
});

router.post(
  '/medications',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  (req, res) => {
    const { patient_id, medication_name, dosage, schedule_time } = req.body || {};
    const pid = req.user.role === 'patient' ? req.user.id : Number(patient_id);
    if (!pid || !medication_name || !dosage || !schedule_time) {
      return res
        .status(400)
        .json({ error: 'patient_id, medication_name, dosage, and schedule_time are required.' });
    }
    if (!canAccessPatient(req.user, pid)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const ins = db
      .prepare(
        `INSERT INTO medication_reminders (patient_id, created_by, medication_name, dosage, schedule_time, status)
         VALUES (?, ?, ?, ?, ?, 'upcoming')`
      )
      .run(pid, req.user.id, String(medication_name).trim(), String(dosage).trim(), schedule_time);

    const med = db
      .prepare('SELECT m.*, u.name AS patient_name FROM medication_reminders m JOIN users u ON u.id = m.patient_id WHERE m.id = ?')
      .get(Number(ins.lastInsertRowid));

    const notif = createNotification({
      recipientUserId: pid,
      patientId: pid,
      type: 'care_reminder',
      referenceId: med.id,
      title: `Medication Scheduled: ${med.medication_name}`,
      body: `${med.dosage} at ${new Date(med.schedule_time).toLocaleString()}`,
    });
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${pid}`).emit('notification:new', notif);
      io.to(`user:${pid}`).emit('care:updated', { kind: 'medication', item: med });
    }

    return res.status(201).json({ medication: med });
  }
);

router.patch('/medications/:id', authenticateToken, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['upcoming', 'due', 'taken', 'skipped'].includes(status)) {
    return res.status(400).json({ error: 'Invalid medication status.' });
  }

  const existing = db.prepare('SELECT * FROM medication_reminders WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Medication reminder not found.' });
  if (!canAccessPatient(req.user, existing.patient_id)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  db.prepare("UPDATE medication_reminders SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
    status,
    id
  );
  const updated = db
    .prepare('SELECT m.*, u.name AS patient_name FROM medication_reminders m JOIN users u ON u.id = m.patient_id WHERE m.id = ?')
    .get(id);

  const contacts = getAuthorizedContactsForPatient(updated.patient_id);
  const io = req.app.get('io');
  if (io) {
    io.to(`user:${updated.patient_id}`).emit('care:updated', { kind: 'medication', item: updated });
    for (const cid of contacts.allUserIds) {
      io.to(`user:${cid}`).emit('care:updated', { kind: 'medication', item: updated });
    }
  }

  return res.json({ medication: updated });
});

// Appointments
router.get('/appointments', authenticateToken, (req, res) => {
  const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
  if (requestedId && !canAccessPatient(req.user, requestedId)) {
    return res.status(403).json({ error: 'Access denied to appointments.' });
  }
  const authorizedIds = requestedId ? [requestedId] : getAuthorizedPatientIds(req.user);
  if (authorizedIds.length === 0) return res.json({ appointments: [] });

  const placeholders = authorizedIds.map(() => '?').join(',');
  const appointments = db
    .prepare(
      `SELECT a.*, u.name AS patient_name, d.name AS doctor_name
       FROM appointments a
       JOIN users u ON u.id = a.patient_id
       LEFT JOIN users d ON d.id = a.doctor_id
       WHERE a.patient_id IN (${placeholders})
       ORDER BY datetime(a.appointment_time) ASC, a.id DESC`
    )
    .all(...authorizedIds);

  return res.json({ appointments });
});

router.post(
  '/appointments',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  (req, res) => {
    const {
      patient_id,
      title,
      appointment_time,
      location = 'Neuro Care Suite / Telehealth',
      notes = '',
    } = req.body || {};
    const pid = req.user.role === 'patient' ? req.user.id : Number(patient_id);
    if (!pid || !title || !appointment_time) {
      return res.status(400).json({ error: 'patient_id, title, and appointment_time are required.' });
    }
    if (!canAccessPatient(req.user, pid)) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const docId = req.user.role === 'doctor' ? req.user.id : null;
    const ins = db
      .prepare(
        `INSERT INTO appointments (patient_id, doctor_id, created_by, title, appointment_time, location, status, notes)
         VALUES (?, ?, ?, ?, ?, ?, 'scheduled', ?)`
      )
      .run(pid, docId, req.user.id, String(title).trim(), appointment_time, location, notes);

    const appt = db
      .prepare(
        `SELECT a.*, u.name AS patient_name, d.name AS doctor_name
         FROM appointments a
         JOIN users u ON u.id = a.patient_id
         LEFT JOIN users d ON d.id = a.doctor_id
         WHERE a.id = ?`
      )
      .get(Number(ins.lastInsertRowid));

    const notif = createNotification({
      recipientUserId: pid,
      patientId: pid,
      type: 'care_reminder',
      referenceId: appt.id,
      title: `Appointment Scheduled: ${appt.title}`,
      body: `${new Date(appt.appointment_time).toLocaleString()} — ${appt.location}`,
    });
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${pid}`).emit('notification:new', notif);
      io.to(`user:${pid}`).emit('care:updated', { kind: 'appointment', item: appt });
    }

    return res.status(201).json({ appointment: appt });
  }
);

router.patch('/appointments/:id', authenticateToken, (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body || {};
  if (!['scheduled', 'completed', 'cancelled'].includes(status)) {
    return res.status(400).json({ error: 'Invalid appointment status.' });
  }
  const existing = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Appointment not found.' });
  if (!canAccessPatient(req.user, existing.patient_id)) {
    return res.status(403).json({ error: 'Access denied.' });
  }

  db.prepare('UPDATE appointments SET status = ? WHERE id = ?').run(status, id);
  const updated = db.prepare('SELECT * FROM appointments WHERE id = ?').get(id);
  return res.json({ appointment: updated });
});

module.exports = router;
