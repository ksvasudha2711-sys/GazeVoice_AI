const express = require('express');
const db = require('../db');
const { generateInviteCode } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { isUserOnline, isAnyUserOnline } = require('../socket');
const {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
} = require('../utils/authorization');

const router = express.Router();

function resolvePatientId(req) {
  if (req.user.role === 'patient') return req.user.id;
  if (req.query.patientId) return Number(req.query.patientId);
  return null;
}

router.get('/profile', authenticateToken, (req, res) => {
  const patientId = resolvePatientId(req);
  if (!patientId) {
    return res.status(400).json({ error: 'Patient ID is required.' });
  }
  if (!canAccessPatient(req.user, patientId)) {
    return res.status(403).json({ error: 'Access denied. You are not linked/approved for this patient.' });
  }

  const patient = db
    .prepare('SELECT id, name, username, email, phone, role, created_at FROM users WHERE id = ? AND role = ?')
    .get(patientId, 'patient');

  if (!patient) {
    return res.status(404).json({ error: 'Patient profile not found.' });
  }

  let profile = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  if (!profile) {
    const code = generateInviteCode('GV');
    db.prepare('INSERT INTO patients (id, invitation_code) VALUES (?, ?)').run(patientId, code);
    profile = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  }

  const contacts = getAuthorizedContactsForPatient(patientId);
  const firstCg = contacts.caregivers[0] || null;
  const assignedCaregiver = firstCg
    ? {
        ...db.prepare('SELECT id, name, email, phone, specialty FROM users WHERE id = ?').get(firstCg.id),
        online: isUserOnline(firstCg.id),
      }
    : null;

  return res.json({
    patient,
    profile: {
      ...profile,
      patient_id: profile.id,
      assigned_caregiver_id: assignedCaregiver?.id || null,
    },
    assignedCaregiver,
    authorizedContactsCount: contacts.allUserIds.length,
    anyCaregiverOnline: isAnyUserOnline(contacts.allUserIds),
  });
});

router.put('/profile', authenticateToken, requireRole('patient'), (req, res) => {
  const patientId = req.user.id;

  const {
    name,
    phone,
    assigned_caregiver_id,
    condition_summary,
    room_number,
    emergency_contact_name,
    emergency_contact_phone,
    preferred_language,
    notes,
  } = req.body || {};

  if (name || phone !== undefined) {
    const currentUser = db.prepare('SELECT name, phone FROM users WHERE id = ?').get(patientId);
    if (currentUser) {
      db.prepare('UPDATE users SET name = ?, phone = ? WHERE id = ?').run(
        name !== undefined ? String(name).trim() : currentUser.name,
        phone !== undefined ? String(phone).trim() : currentUser.phone,
        patientId
      );
    }
  }

  let current = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  if (!current) {
    db.prepare('INSERT INTO patients (id, invitation_code) VALUES (?, ?)').run(
      patientId,
      generateInviteCode('GV')
    );
    current = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);
  }

  db.prepare(
    `UPDATE patients
     SET condition_summary = ?,
         room_number = ?,
         emergency_contact_name = ?,
         emergency_contact_phone = ?,
         preferred_language = ?,
         notes = ?,
         updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    condition_summary !== undefined ? condition_summary : current.condition_summary,
    room_number !== undefined ? room_number : current.room_number,
    emergency_contact_name !== undefined ? emergency_contact_name : current.emergency_contact_name,
    emergency_contact_phone !== undefined ? emergency_contact_phone : current.emergency_contact_phone,
    preferred_language !== undefined ? preferred_language : current.preferred_language,
    notes !== undefined ? notes : current.notes,
    patientId
  );

  if (assigned_caregiver_id) {
    const cgId = Number(assigned_caregiver_id);
    const cgExists = db.prepare('SELECT id FROM caregivers WHERE id = ?').get(cgId);
    if (cgExists) {
      db.prepare(
        `INSERT INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by, approved_at)
         VALUES (?, ?, 'approved', 'patient', ?)
         ON CONFLICT(patient_id, caregiver_id) DO UPDATE SET status = 'approved', approved_at = excluded.approved_at`
      ).run(patientId, cgId, new Date().toISOString());
    }
  }

  const updatedPatient = db
    .prepare('SELECT id, name, username, email, phone, role FROM users WHERE id = ?')
    .get(patientId);
  const updatedProfile = db.prepare('SELECT * FROM patients WHERE id = ?').get(patientId);

  return res.json({ patient: updatedPatient, profile: updatedProfile });
});

router.get('/settings', authenticateToken, (req, res) => {
  const patientId = req.user.role === 'patient' ? req.user.id : resolvePatientId(req);
  if (!patientId) {
    return res.json({
      settings: {
        text_scale: 'large',
        high_contrast: 0,
        gaze_dwell_ms: 2000,
        blink_threshold_ms: 500,
        speech_rate: 1.0,
        speech_voice: '',
        sound_feedback: 1,
        privacy_local_only: 1,
        silent_gesture_enabled: 1,
        lip_movement_enabled: 1,
        behaviour_learning_enabled: 1,
        crying_detection_enabled: 1,
        visibility_monitoring_enabled: 1,
        visibility_grace_sec: 8,
        crying_cooldown_sec: 120,
      },
    });
  }
  if (!canAccessPatient(req.user, patientId)) {
    return res.status(403).json({ error: 'Access denied to patient settings.' });
  }

  let settings = db.prepare('SELECT * FROM patient_settings WHERE patient_id = ?').get(patientId);
  if (!settings) {
    db.prepare('INSERT OR IGNORE INTO patient_settings (patient_id) VALUES (?)').run(patientId);
    settings = db.prepare('SELECT * FROM patient_settings WHERE patient_id = ?').get(patientId);
  }
  return res.json({ settings });
});

router.put('/settings', authenticateToken, requireRole('patient'), (req, res) => {
  const patientId = req.user.id;
  db.prepare('INSERT OR IGNORE INTO patient_settings (patient_id) VALUES (?)').run(patientId);
  const current = db.prepare('SELECT * FROM patient_settings WHERE patient_id = ?').get(patientId);

  const {
    text_scale,
    high_contrast,
    gaze_dwell_ms,
    blink_threshold_ms,
    speech_rate,
    speech_voice,
    sound_feedback,
    privacy_local_only,
    silent_gesture_enabled,
    lip_movement_enabled,
    behaviour_learning_enabled,
    crying_detection_enabled,
    visibility_monitoring_enabled,
    visibility_grace_sec,
    crying_cooldown_sec,
  } = req.body || {};

  db.prepare(
    `UPDATE patient_settings
     SET text_scale = ?,
         high_contrast = ?,
         gaze_dwell_ms = ?,
         blink_threshold_ms = ?,
         speech_rate = ?,
         speech_voice = ?,
         sound_feedback = ?,
         privacy_local_only = ?,
         silent_gesture_enabled = ?,
         lip_movement_enabled = ?,
         behaviour_learning_enabled = ?,
         crying_detection_enabled = ?,
         visibility_monitoring_enabled = ?,
         visibility_grace_sec = ?,
         crying_cooldown_sec = ?,
         updated_at = datetime('now')
     WHERE patient_id = ?`
  ).run(
    text_scale !== undefined ? text_scale : current.text_scale,
    high_contrast !== undefined ? (high_contrast ? 1 : 0) : current.high_contrast,
    gaze_dwell_ms !== undefined ? Number(gaze_dwell_ms) : current.gaze_dwell_ms,
    blink_threshold_ms !== undefined ? Number(blink_threshold_ms) : current.blink_threshold_ms,
    speech_rate !== undefined ? Number(speech_rate) : current.speech_rate,
    speech_voice !== undefined ? String(speech_voice) : current.speech_voice,
    sound_feedback !== undefined ? (sound_feedback ? 1 : 0) : current.sound_feedback,
    privacy_local_only !== undefined ? (privacy_local_only ? 1 : 0) : current.privacy_local_only,
    silent_gesture_enabled !== undefined ? (silent_gesture_enabled ? 1 : 0) : current.silent_gesture_enabled,
    lip_movement_enabled !== undefined ? (lip_movement_enabled ? 1 : 0) : current.lip_movement_enabled,
    behaviour_learning_enabled !== undefined ? (behaviour_learning_enabled ? 1 : 0) : current.behaviour_learning_enabled,
    crying_detection_enabled !== undefined ? (crying_detection_enabled ? 1 : 0) : current.crying_detection_enabled,
    visibility_monitoring_enabled !== undefined ? (visibility_monitoring_enabled ? 1 : 0) : current.visibility_monitoring_enabled,
    visibility_grace_sec !== undefined ? Math.max(3, Math.min(60, Number(visibility_grace_sec))) : current.visibility_grace_sec,
    crying_cooldown_sec !== undefined ? Math.max(30, Math.min(600, Number(crying_cooldown_sec))) : current.crying_cooldown_sec,
    patientId
  );

  const settings = db.prepare('SELECT * FROM patient_settings WHERE patient_id = ?').get(patientId);
  return res.json({ settings });
});

router.get('/communication', authenticateToken, (req, res) => {
  const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
  if (requestedId && !canAccessPatient(req.user, requestedId)) {
    return res.status(403).json({ error: 'Access denied to this patient\'s communication logs.' });
  }

  const authorizedIds = requestedId ? [requestedId] : getAuthorizedPatientIds(req.user);
  if (authorizedIds.length === 0) {
    return res.json({ logs: [] });
  }

  const placeholders = authorizedIds.map(() => '?').join(',');
  const logs = db
    .prepare(
      `SELECT cm.*, u.name AS patient_name, r.name AS caregiver_name, r.role AS responder_role
       FROM communication_messages cm
       JOIN users u ON u.id = cm.patient_id
       LEFT JOIN users r ON r.id = cm.responded_by
       WHERE cm.patient_id IN (${placeholders})
       ORDER BY datetime(cm.created_at) DESC, cm.id DESC
       LIMIT 100`
    )
    .all(...authorizedIds);

  return res.json({ logs });
});

router.post('/communication', authenticateToken, requireRole('patient'), (req, res) => {
  const {
    message,
    category = 'phrase',
    input_method = 'eye_gaze',
    spoken = true,
    notify_caregiver = true,
  } = req.body || {};

  if (!message || !String(message).trim()) {
    return res.status(400).json({ error: 'Message text is required.' });
  }

  const profile = db
    .prepare('SELECT room_number FROM patients WHERE id = ?')
    .get(req.user.id);

  const needsAttention = Boolean(notify_caregiver);
  const status = needsAttention ? 'pending' : 'sent';
  const nowIso = new Date().toISOString();
  const cleanMsg = String(message).trim();

  const result = db
    .prepare(
      `INSERT INTO communication_messages (patient_id, message, category, input_method, spoken, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(req.user.id, cleanMsg, category, input_method, spoken ? 1 : 0, status, nowIso);

  const logId = Number(result.lastInsertRowid);

  // Record consented behaviour activity if enabled
  const pSettings = db
    .prepare('SELECT behaviour_learning_enabled FROM patient_settings WHERE patient_id = ?')
    .get(req.user.id);
  if (!pSettings || pSettings.behaviour_learning_enabled) {
    db.prepare(
      `INSERT INTO behaviour_activity_records (patient_id, action_type, label, category, hour_of_day, created_at)
       VALUES (?, 'communication', ?, ?, ?, ?)`
    ).run(req.user.id, cleanMsg, category, new Date().getHours(), nowIso);
  }
  const log = db
    .prepare(
      `SELECT cm.*, u.name AS patient_name
       FROM communication_messages cm
       JOIN users u ON u.id = cm.patient_id
       WHERE cm.id = ?`
    )
    .get(logId);

  const contacts = getAuthorizedContactsForPatient(req.user.id);
  const payload = {
    ...log,
    room_number: profile?.room_number || 'Care Unit',
  };

  const io = req.app.get('io');
  for (const contactId of contacts.allUserIds) {
    const notif = createNotification({
      recipientUserId: contactId,
      patientId: req.user.id,
      type: 'communication',
      referenceId: logId,
      title: `${req.user.name} communicated`,
      body: cleanMsg,
    });
    if (io) {
      io.to(`user:${contactId}`).emit('communication:new', payload);
      io.to(`user:${contactId}`).emit('notification:new', notif);
    }
  }

  return res.status(201).json({ log, notifiedCount: contacts.allUserIds.length });
});

router.get('/stats', authenticateToken, (req, res) => {
  const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
  if (requestedId && !canAccessPatient(req.user, requestedId)) {
    return res.status(403).json({ error: 'Access denied to patient statistics.' });
  }

  const authorizedIds = requestedId ? [requestedId] : getAuthorizedPatientIds(req.user);
  if (authorizedIds.length === 0) {
    return res.json({ totals: { communications: 0, alerts: 0, eyeGazeSelections: 0 }, daily: [] });
  }

  const placeholders = authorizedIds.map(() => '?').join(',');
  const commRows = db
    .prepare(`SELECT category, input_method, created_at FROM communication_messages WHERE patient_id IN (${placeholders})`)
    .all(...authorizedIds);
  const alertRows = db
    .prepare(`SELECT severity, delivery_status, created_at FROM emergency_alerts WHERE patient_id IN (${placeholders})`)
    .all(...authorizedIds);

  const dailyBuckets = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400 * 1000);
    const key = d.toISOString().slice(0, 10);
    dailyBuckets[key] = {
      date: key,
      label: d.toLocaleDateString('en-US', { weekday: 'short' }),
      communications: 0,
      alerts: 0,
    };
  }

  for (const row of commRows) {
    const day = String(row.created_at).slice(0, 10);
    if (dailyBuckets[day]) dailyBuckets[day].communications += 1;
  }
  for (const row of alertRows) {
    const day = String(row.created_at).slice(0, 10);
    if (dailyBuckets[day]) dailyBuckets[day].alerts += 1;
  }

  return res.json({
    totals: {
      communications: commRows.length,
      alerts: alertRows.length,
      eyeGazeSelections: commRows.filter((r) => String(r.input_method).includes('eye')).length,
    },
    daily: Object.values(dailyBuckets),
  });
});

module.exports = router;
