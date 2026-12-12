const express = require('express');
const { getOne, getAll, query } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
} = require('../utils/authorization');

const router = express.Router();

// Medical Records
router.get('/records', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res.status(403).json({ error: 'Access denied to patient medical records.' });
    }
    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) return res.json({ records: [] });

    const records = await getAll(
      `SELECT mr.*, u.name AS patient_name, cb.name AS created_by_name, cb.role AS created_by_role
       FROM medical_records mr
       JOIN users u ON u.id = mr.patient_id
       LEFT JOIN users cb ON cb.id = mr.created_by
       WHERE mr.patient_id = ANY($1::int[])
       ORDER BY mr.recorded_at DESC, mr.id DESC`,
      [authorizedIds]
    );

    return res.json({ records });
  } catch (err) {
    console.error('Get medical records error:', err);
    return res.status(500).json({ error: 'Failed to load medical records.' });
  }
});

router.post(
  '/records',
  authenticateToken,
  requireRole('doctor', 'caregiver'),
  async (req, res) => {
    try {
      const { patient_id, record_type = 'clinical_note', title, summary } = req.body || {};
      const pid = Number(patient_id);
      if (!pid || !title || !summary) {
        return res.status(400).json({ error: 'patient_id, title, and summary are required.' });
      }
      if (!(await canAccessPatient(req.user, pid))) {
        return res.status(403).json({ error: 'Access denied. Patient is not assigned to you.' });
      }

      const nowIso = new Date().toISOString();
      const ins = await getOne(
        `INSERT INTO medical_records (patient_id, created_by, record_type, title, summary, recorded_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id`,
        [pid, req.user.id, record_type, String(title).trim(), String(summary).trim(), nowIso]
      );

      const record = await getOne(
        `SELECT mr.*, u.name AS patient_name, cb.name AS created_by_name
         FROM medical_records mr
         JOIN users u ON u.id = mr.patient_id
         LEFT JOIN users cb ON cb.id = mr.created_by
         WHERE mr.id = $1`,
        [ins.id]
      );

      return res.status(201).json({ record });
    } catch (err) {
      console.error('Create medical record error:', err);
      return res.status(500).json({ error: 'Failed to create medical record.' });
    }
  }
);

// Medication Reminders
router.get('/medications', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res.status(403).json({ error: 'Access denied to medication reminders.' });
    }
    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) return res.json({ medications: [] });

    const medications = await getAll(
      `SELECT m.*, u.name AS patient_name, cb.name AS created_by_name
       FROM medication_reminders m
       JOIN users u ON u.id = m.patient_id
       LEFT JOIN users cb ON cb.id = m.created_by
       WHERE m.patient_id = ANY($1::int[])
       ORDER BY m.schedule_time ASC, m.id DESC`,
      [authorizedIds]
    );

    return res.json({ medications });
  } catch (err) {
    console.error('Get medications error:', err);
    return res.status(500).json({ error: 'Failed to load medication reminders.' });
  }
});

router.post(
  '/medications',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  async (req, res) => {
    try {
      const { patient_id, medication_name, dosage, schedule_time } = req.body || {};
      const pid = req.user.role === 'patient' ? req.user.id : Number(patient_id);
      if (!pid || !medication_name || !dosage || !schedule_time) {
        return res
          .status(400)
          .json({ error: 'patient_id, medication_name, dosage, and schedule_time are required.' });
      }
      if (!(await canAccessPatient(req.user, pid))) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      const ins = await getOne(
        `INSERT INTO medication_reminders (patient_id, created_by, medication_name, dosage, schedule_time, status)
         VALUES ($1, $2, $3, $4, $5, 'upcoming')
         RETURNING id`,
        [pid, req.user.id, String(medication_name).trim(), String(dosage).trim(), schedule_time]
      );

      const med = await getOne(
        'SELECT m.*, u.name AS patient_name FROM medication_reminders m JOIN users u ON u.id = m.patient_id WHERE m.id = $1',
        [ins.id]
      );

      const notif = await createNotification({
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
    } catch (err) {
      console.error('Create medication error:', err);
      return res.status(500).json({ error: 'Failed to create medication reminder.' });
    }
  }
);

router.patch('/medications/:id', authenticateToken, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!['upcoming', 'due', 'taken', 'skipped'].includes(status)) {
      return res.status(400).json({ error: 'Invalid medication status.' });
    }

    const existing = await getOne('SELECT * FROM medication_reminders WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Medication reminder not found.' });
    if (!(await canAccessPatient(req.user, existing.patient_id))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    await query('UPDATE medication_reminders SET status = $1, updated_at = NOW() WHERE id = $2', [
      status,
      id,
    ]);
    const updated = await getOne(
      'SELECT m.*, u.name AS patient_name FROM medication_reminders m JOIN users u ON u.id = m.patient_id WHERE m.id = $1',
      [id]
    );

    const contacts = await getAuthorizedContactsForPatient(updated.patient_id);
    const io = req.app.get('io');
    if (io) {
      io.to(`user:${updated.patient_id}`).emit('care:updated', {
        kind: 'medication',
        item: updated,
      });
      for (const cid of contacts.allUserIds) {
        io.to(`user:${cid}`).emit('care:updated', { kind: 'medication', item: updated });
      }
    }

    return res.json({ medication: updated });
  } catch (err) {
    console.error('Update medication error:', err);
    return res.status(500).json({ error: 'Failed to update medication reminder.' });
  }
});

// Appointments
router.get('/appointments', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res.status(403).json({ error: 'Access denied to appointments.' });
    }
    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) return res.json({ appointments: [] });

    const appointments = await getAll(
      `SELECT a.*, u.name AS patient_name, d.name AS doctor_name
       FROM appointments a
       JOIN users u ON u.id = a.patient_id
       LEFT JOIN users d ON d.id = a.doctor_id
       WHERE a.patient_id = ANY($1::int[])
       ORDER BY a.appointment_time ASC, a.id DESC`,
      [authorizedIds]
    );

    return res.json({ appointments });
  } catch (err) {
    console.error('Get appointments error:', err);
    return res.status(500).json({ error: 'Failed to load appointments.' });
  }
});

router.post(
  '/appointments',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'patient'),
  async (req, res) => {
    try {
      const {
        patient_id,
        title,
        appointment_time,
        location = 'Neuro Care Suite / Telehealth',
        notes = '',
      } = req.body || {};
      const pid = req.user.role === 'patient' ? req.user.id : Number(patient_id);
      if (!pid || !title || !appointment_time) {
        return res
          .status(400)
          .json({ error: 'patient_id, title, and appointment_time are required.' });
      }
      if (!(await canAccessPatient(req.user, pid))) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      const docId = req.user.role === 'doctor' ? req.user.id : null;
      const ins = await getOne(
        `INSERT INTO appointments (patient_id, doctor_id, created_by, title, appointment_time, location, status, notes)
         VALUES ($1, $2, $3, $4, $5, $6, 'scheduled', $7)
         RETURNING id`,
        [pid, docId, req.user.id, String(title).trim(), appointment_time, location, notes]
      );

      const appt = await getOne(
        `SELECT a.*, u.name AS patient_name, d.name AS doctor_name
         FROM appointments a
         JOIN users u ON u.id = a.patient_id
         LEFT JOIN users d ON d.id = a.doctor_id
         WHERE a.id = $1`,
        [ins.id]
      );

      const notif = await createNotification({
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
    } catch (err) {
      console.error('Create appointment error:', err);
      return res.status(500).json({ error: 'Failed to schedule appointment.' });
    }
  }
);

router.patch('/appointments/:id', authenticateToken, async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = req.body || {};
    if (!['scheduled', 'completed', 'cancelled'].includes(status)) {
      return res.status(400).json({ error: 'Invalid appointment status.' });
    }
    const existing = await getOne('SELECT * FROM appointments WHERE id = $1', [id]);
    if (!existing) return res.status(404).json({ error: 'Appointment not found.' });
    if (!(await canAccessPatient(req.user, existing.patient_id))) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const updated = await getOne(
      'UPDATE appointments SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    return res.json({ appointment: updated });
  } catch (err) {
    console.error('Update appointment error:', err);
    return res.status(500).json({ error: 'Failed to update appointment.' });
  }
});

module.exports = router;
