const express = require('express');
const { getOne, getAll, query, withTransaction, generateInviteCode } = require('../db');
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

router.get('/profile', authenticateToken, async (req, res) => {
  try {
    const patientId = resolvePatientId(req);
    if (!patientId) {
      return res.status(400).json({ error: 'Patient ID is required.' });
    }
    if (!(await canAccessPatient(req.user, patientId))) {
      return res
        .status(403)
        .json({ error: 'Access denied. You are not linked/approved for this patient.' });
    }

    const patient = await getOne(
      "SELECT id, name, username, email, phone, role, created_at FROM users WHERE id = $1 AND role = 'patient'",
      [patientId]
    );

    if (!patient) {
      return res.status(404).json({ error: 'Patient profile not found.' });
    }

    let profile = await getOne('SELECT * FROM patients WHERE id = $1', [patientId]);
    if (!profile) {
      const code = generateInviteCode('GV');
      profile = await getOne(
        'INSERT INTO patients (id, invitation_code) VALUES ($1, $2) RETURNING *',
        [patientId, code]
      );
    }

    const contacts = await getAuthorizedContactsForPatient(patientId);
    const firstCg = contacts.caregivers[0] || null;
    let assignedCaregiver = null;
    if (firstCg) {
      const cgUser = await getOne(
        'SELECT id, name, email, phone, specialty FROM users WHERE id = $1',
        [firstCg.id]
      );
      if (cgUser) {
        assignedCaregiver = {
          ...cgUser,
          online: isUserOnline(firstCg.id),
        };
      }
    }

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
  } catch (err) {
    console.error('Get patient profile error:', err);
    return res.status(500).json({ error: 'Failed to load patient profile.' });
  }
});

router.put('/profile', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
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

    await withTransaction(async (client) => {
      if (name || phone !== undefined) {
        const curRes = await client.query('SELECT name, phone FROM users WHERE id = $1', [
          patientId,
        ]);
        const currentUser = curRes.rows[0];
        if (currentUser) {
          await client.query('UPDATE users SET name = $1, phone = $2 WHERE id = $3', [
            name !== undefined ? String(name).trim() : currentUser.name,
            phone !== undefined ? String(phone).trim() : currentUser.phone,
            patientId,
          ]);
        }
      }

      let patRes = await client.query('SELECT * FROM patients WHERE id = $1', [patientId]);
      let current = patRes.rows[0];
      if (!current) {
        patRes = await client.query(
          'INSERT INTO patients (id, invitation_code) VALUES ($1, $2) RETURNING *',
          [patientId, generateInviteCode('GV')]
        );
        current = patRes.rows[0];
      }

      await client.query(
        `UPDATE patients
         SET condition_summary = $1,
             room_number = $2,
             emergency_contact_name = $3,
             emergency_contact_phone = $4,
             preferred_language = $5,
             notes = $6,
             updated_at = NOW()
         WHERE id = $7`,
        [
          condition_summary !== undefined ? condition_summary : current.condition_summary,
          room_number !== undefined ? room_number : current.room_number,
          emergency_contact_name !== undefined
            ? emergency_contact_name
            : current.emergency_contact_name,
          emergency_contact_phone !== undefined
            ? emergency_contact_phone
            : current.emergency_contact_phone,
          preferred_language !== undefined ? preferred_language : current.preferred_language,
          notes !== undefined ? notes : current.notes,
          patientId,
        ]
      );

      if (assigned_caregiver_id) {
        const cgId = Number(assigned_caregiver_id);
        const cgExists = await client.query('SELECT id FROM caregivers WHERE id = $1', [cgId]);
        if (cgExists.rows[0]) {
          await client.query(
            `INSERT INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by, approved_at)
             VALUES ($1, $2, 'approved', 'patient', $3)
             ON CONFLICT (patient_id, caregiver_id) DO UPDATE SET status = 'approved', approved_at = EXCLUDED.approved_at`,
            [patientId, cgId, new Date().toISOString()]
          );
        }
      }
    });

    const updatedPatient = await getOne(
      'SELECT id, name, username, email, phone, role FROM users WHERE id = $1',
      [patientId]
    );
    const updatedProfile = await getOne('SELECT * FROM patients WHERE id = $1', [patientId]);

    return res.json({ patient: updatedPatient, profile: updatedProfile });
  } catch (err) {
    console.error('Update patient profile error:', err);
    return res.status(500).json({ error: 'Failed to update patient profile.' });
  }
});

router.get('/settings', authenticateToken, async (req, res) => {
  try {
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
          learned_baseline_ear: 0.29,
          learned_blink_samples: 0,
        },
      });
    }
    if (!(await canAccessPatient(req.user, patientId))) {
      return res.status(403).json({ error: 'Access denied to patient settings.' });
    }

    let settings = await getOne('SELECT * FROM patient_settings WHERE patient_id = $1', [patientId]);
    if (!settings) {
      settings = await getOne(
        'INSERT INTO patient_settings (patient_id) VALUES ($1) ON CONFLICT (patient_id) DO NOTHING RETURNING *',
        [patientId]
      );
      if (!settings) {
        settings = await getOne('SELECT * FROM patient_settings WHERE patient_id = $1', [patientId]);
      }
    }
    return res.json({ settings });
  } catch (err) {
    console.error('Get settings error:', err);
    return res.status(500).json({ error: 'Failed to load settings.' });
  }
});

router.put('/settings', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    const patientId = req.user.id;
    await query('INSERT INTO patient_settings (patient_id) VALUES ($1) ON CONFLICT (patient_id) DO NOTHING', [
      patientId,
    ]);
    const current = await getOne('SELECT * FROM patient_settings WHERE patient_id = $1', [patientId]);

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
      learned_baseline_ear,
      learned_blink_samples,
    } = req.body || {};

    const clampedBaselineEar =
      learned_baseline_ear !== undefined
        ? Math.max(0.21, Math.min(0.39, Number(learned_baseline_ear)))
        : current.learned_baseline_ear ?? 0.29;
    const nextSamples =
      learned_blink_samples !== undefined
        ? Math.max(0, Number(learned_blink_samples))
        : current.learned_blink_samples ?? 0;

    const settings = await getOne(
      `UPDATE patient_settings
       SET text_scale = $1,
           high_contrast = $2,
           gaze_dwell_ms = $3,
           blink_threshold_ms = $4,
           speech_rate = $5,
           speech_voice = $6,
           sound_feedback = $7,
           privacy_local_only = $8,
           silent_gesture_enabled = $9,
           lip_movement_enabled = $10,
           behaviour_learning_enabled = $11,
           crying_detection_enabled = $12,
           visibility_monitoring_enabled = $13,
           visibility_grace_sec = $14,
           crying_cooldown_sec = $15,
           learned_baseline_ear = $16,
           learned_blink_samples = $17,
           updated_at = NOW()
       WHERE patient_id = $18
       RETURNING *`,
      [
        text_scale !== undefined ? text_scale : current.text_scale,
        high_contrast !== undefined ? (high_contrast ? 1 : 0) : current.high_contrast,
        gaze_dwell_ms !== undefined ? Number(gaze_dwell_ms) : current.gaze_dwell_ms,
        blink_threshold_ms !== undefined ? Number(blink_threshold_ms) : current.blink_threshold_ms,
        speech_rate !== undefined ? Number(speech_rate) : current.speech_rate,
        speech_voice !== undefined ? String(speech_voice) : current.speech_voice,
        sound_feedback !== undefined ? (sound_feedback ? 1 : 0) : current.sound_feedback,
        privacy_local_only !== undefined
          ? privacy_local_only
            ? 1
            : 0
          : current.privacy_local_only,
        silent_gesture_enabled !== undefined
          ? silent_gesture_enabled
            ? 1
            : 0
          : current.silent_gesture_enabled,
        lip_movement_enabled !== undefined
          ? lip_movement_enabled
            ? 1
            : 0
          : current.lip_movement_enabled,
        behaviour_learning_enabled !== undefined
          ? behaviour_learning_enabled
            ? 1
            : 0
          : current.behaviour_learning_enabled,
        crying_detection_enabled !== undefined
          ? crying_detection_enabled
            ? 1
            : 0
          : current.crying_detection_enabled,
        visibility_monitoring_enabled !== undefined
          ? visibility_monitoring_enabled
            ? 1
            : 0
          : current.visibility_monitoring_enabled,
        visibility_grace_sec !== undefined
          ? Math.max(3, Math.min(60, Number(visibility_grace_sec)))
          : current.visibility_grace_sec,
        crying_cooldown_sec !== undefined
          ? Math.max(30, Math.min(600, Number(crying_cooldown_sec)))
          : current.crying_cooldown_sec,
        clampedBaselineEar,
        nextSamples,
        patientId,
      ]
    );

    return res.json({ settings });
  } catch (err) {
    console.error('Update settings error:', err);
    return res.status(500).json({ error: 'Failed to update settings.' });
  }
});

router.get('/communication', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res
        .status(403)
        .json({ error: "Access denied to this patient's communication logs." });
    }

    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) {
      return res.json({ logs: [] });
    }

    const logs = await getAll(
      `SELECT cm.*, u.name AS patient_name, r.name AS caregiver_name, r.role AS responder_role
       FROM communication_messages cm
       JOIN users u ON u.id = cm.patient_id
       LEFT JOIN users r ON r.id = cm.responded_by
       WHERE cm.patient_id = ANY($1::int[])
       ORDER BY cm.created_at DESC, cm.id DESC
       LIMIT 100`,
      [authorizedIds]
    );

    return res.json({ logs });
  } catch (err) {
    console.error('Get communication error:', err);
    return res.status(500).json({ error: 'Failed to load communications.' });
  }
});

router.post('/communication', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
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

    const profile = await getOne('SELECT room_number FROM patients WHERE id = $1', [req.user.id]);
    const needsAttention = Boolean(notify_caregiver);
    const status = needsAttention ? 'pending' : 'sent';
    const nowIso = new Date().toISOString();
    const cleanMsg = String(message).trim();

    // Prevent rapid duplicate messages within 2 seconds
    const dupCutoff = new Date(Date.now() - 2000).toISOString();
    const recentDup = await getOne(
      `SELECT cm.*, u.name AS patient_name
       FROM communication_messages cm
       JOIN users u ON u.id = cm.patient_id
       WHERE cm.patient_id = $1 AND cm.message = $2 AND cm.created_at >= $3
       ORDER BY cm.id DESC LIMIT 1`,
      [req.user.id, cleanMsg, dupCutoff]
    );
    if (recentDup) {
      return res.status(200).json({ log: recentDup, deduplicated: true, notifiedCount: 0 });
    }

    const inserted = await getOne(
      `INSERT INTO communication_messages (patient_id, message, category, input_method, spoken, status, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [req.user.id, cleanMsg, category, input_method, spoken ? 1 : 0, status, nowIso]
    );
    const logId = inserted.id;

    const pSettings = await getOne(
      'SELECT behaviour_learning_enabled FROM patient_settings WHERE patient_id = $1',
      [req.user.id]
    );
    if (!pSettings || pSettings.behaviour_learning_enabled) {
      await query(
        `INSERT INTO behaviour_activity_records (patient_id, action_type, label, category, hour_of_day, created_at)
         VALUES ($1, 'communication', $2, $3, $4, $5)`,
        [req.user.id, cleanMsg, category, new Date().getHours(), nowIso]
      );
    }

    const log = await getOne(
      `SELECT cm.*, u.name AS patient_name
       FROM communication_messages cm
       JOIN users u ON u.id = cm.patient_id
       WHERE cm.id = $1`,
      [logId]
    );

    const contacts = await getAuthorizedContactsForPatient(req.user.id);
    const payload = {
      ...log,
      room_number: profile?.room_number || 'Care Unit',
    };

    const io = req.app.get('io');
    for (const contactId of contacts.allUserIds) {
      const notif = await createNotification({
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
  } catch (err) {
    console.error('Post communication error:', err);
    return res.status(500).json({ error: 'Failed to save communication.' });
  }
});

router.get('/stats', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res.status(403).json({ error: 'Access denied to patient statistics.' });
    }

    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) {
      return res.json({ totals: { communications: 0, alerts: 0, eyeGazeSelections: 0 }, daily: [] });
    }

    const [commRows, alertRows] = await Promise.all([
      getAll(
        'SELECT category, input_method, created_at FROM communication_messages WHERE patient_id = ANY($1::int[])',
        [authorizedIds]
      ),
      getAll(
        'SELECT severity, delivery_status, created_at FROM emergency_alerts WHERE patient_id = ANY($1::int[])',
        [authorizedIds]
      ),
    ]);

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
      const day = new Date(row.created_at).toISOString().slice(0, 10);
      if (dailyBuckets[day]) dailyBuckets[day].communications += 1;
    }
    for (const row of alertRows) {
      const day = new Date(row.created_at).toISOString().slice(0, 10);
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
  } catch (err) {
    console.error('Get stats error:', err);
    return res.status(500).json({ error: 'Failed to load stats.' });
  }
});

module.exports = router;
