const express = require('express');
const { getOne, getAll, query, withTransaction } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { isAnyUserOnline } = require('../socket');
const {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
} = require('../utils/authorization');

const router = express.Router();

// 1. Silent Emergency Gesture Recognition -> Creates emergency alert + gesture event + notifies team
router.post('/emergency-gesture', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    const {
      gesture_type = 'triple_intentional_blink',
      blink_pattern = '3x intentional blink',
      confidence = 0.9,
      category = 'Immediate Assistance',
    } = req.body || {};

    const pSettings = await getOne(
      'SELECT silent_gesture_enabled FROM patient_settings WHERE patient_id = $1',
      [req.user.id]
    );
    if (pSettings && !pSettings.silent_gesture_enabled) {
      return res
        .status(403)
        .json({ error: 'Silent emergency gesture recognition is disabled in settings.' });
    }

    const cooldownCutoff = new Date(Date.now() - 12 * 1000).toISOString();
    const recentGesture = await getOne(
      `SELECT id, created_at FROM emergency_gesture_events
       WHERE patient_id = $1 AND created_at >= $2
       ORDER BY id DESC LIMIT 1`,
      [req.user.id, cooldownCutoff]
    );
    if (recentGesture) {
      return res.status(429).json({
        error: 'Silent emergency gesture cooldown active to prevent accidental duplicates.',
      });
    }

    const profile = await getOne('SELECT room_number FROM patients WHERE id = $1', [req.user.id]);
    const contacts = await getAuthorizedContactsForPatient(req.user.id);
    const firstCg = contacts.caregivers[0] || null;
    const anyOnline = isAnyUserOnline(contacts.allUserIds);
    const deliveryStatus = anyOnline ? 'delivered_realtime' : 'delivered_server';
    const nowIso = new Date().toISOString();

    const { alertId, gestureId } = await withTransaction(async (client) => {
      const alertRes = await client.query(
        `INSERT INTO emergency_alerts (
          patient_id, caregiver_id, category, severity, notes,
          confirmation_method, delivery_status, created_at
        ) VALUES ($1, $2, $3, 'critical', $4, 'silent_eye_gesture', $5, $6)
        RETURNING id`,
        [
          req.user.id,
          firstCg ? firstCg.id : null,
          category,
          `Silent gesture detected: ${blink_pattern} (${Math.round(Number(confidence) * 100)}% confidence).`,
          deliveryStatus,
          nowIso,
        ]
      );
      const newAlertId = alertRes.rows[0].id;

      const gestRes = await client.query(
        `INSERT INTO emergency_gesture_events (
          patient_id, gesture_type, confidence, blink_pattern, alert_id, delivery_status, created_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING id`,
        [
          req.user.id,
          String(gesture_type),
          Number(confidence),
          String(blink_pattern),
          newAlertId,
          deliveryStatus,
          nowIso,
        ]
      );

      return { alertId: newAlertId, gestureId: gestRes.rows[0].id };
    });

    const [alert, gestureEvent] = await Promise.all([
      getOne(
        `SELECT ea.*, p.name AS patient_name, pt.room_number, cg.name AS caregiver_name
         FROM emergency_alerts ea
         JOIN users p ON p.id = ea.patient_id
         LEFT JOIN patients pt ON pt.id = ea.patient_id
         LEFT JOIN users cg ON cg.id = ea.caregiver_id
         WHERE ea.id = $1`,
        [alertId]
      ),
      getOne('SELECT * FROM emergency_gesture_events WHERE id = $1', [gestureId]),
    ]);

    const io = req.app.get('io');
    for (const contactId of contacts.allUserIds) {
      const notif = await createNotification({
        recipientUserId: contactId,
        patientId: req.user.id,
        type: 'emergency_gesture',
        referenceId: alertId,
        title: `Silent SOS Gesture: ${req.user.name}`,
        body: `${blink_pattern} detected in ${profile?.room_number || 'Care Unit'}.`,
      });
      if (io) {
        io.to(`user:${contactId}`).emit('emergency:new', alert);
        io.to(`user:${contactId}`).emit('ai:gesture', gestureEvent);
        io.to(`user:${contactId}`).emit('notification:new', notif);
      }
    }

    return res.status(201).json({
      alert,
      gestureEvent,
      delivery: {
        status: deliveryStatus,
        realtimeDelivered: anyOnline,
        notifiedContactsCount: contacts.allUserIds.length,
        message: anyOnline
          ? `Silent emergency gesture alert delivered live to ${contacts.allUserIds.length} authorized contact(s).`
          : 'Silent emergency gesture saved on server, but no authorized contact is currently online.',
      },
    });
  } catch (err) {
    console.error('Silent emergency gesture error:', err);
    return res.status(500).json({ error: 'Failed to record silent emergency gesture.' });
  }
});

// 2. AI Crying Gesture Detection (Possible Crying Detected — non-diagnostic, cooldown-protected)
router.post('/crying', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    const { confidence = 0, cues = [] } = req.body || {};
    const conf = Number(confidence);
    if (!Number.isFinite(conf) || conf < 0.55) {
      return res.status(400).json({ error: 'Visual cue confidence below threshold.' });
    }

    const pSettings = await getOne(
      'SELECT crying_detection_enabled, crying_cooldown_sec FROM patient_settings WHERE patient_id = $1',
      [req.user.id]
    );

    if (pSettings && !pSettings.crying_detection_enabled) {
      return res.status(403).json({ error: 'Crying gesture detection is disabled.' });
    }

    const cooldownSec = Number(pSettings?.crying_cooldown_sec || 120);
    const cutoffIso = new Date(Date.now() - cooldownSec * 1000).toISOString();
    const recent = await getOne(
      `SELECT id, created_at FROM crying_detection_events
       WHERE patient_id = $1 AND created_at >= $2
       ORDER BY id DESC LIMIT 1`,
      [req.user.id, cutoffIso]
    );

    if (recent) {
      return res.status(200).json({
        suppressed: true,
        reason: 'Cooldown active for continuous event.',
        event: recent,
      });
    }

    const nowIso = new Date().toISOString();
    const inserted = await getOne(
      `INSERT INTO crying_detection_events (patient_id, confidence, cues_json, status, created_at)
       VALUES ($1, $2, $3, 'detected', $4)
       RETURNING id`,
      [req.user.id, conf, JSON.stringify(Array.isArray(cues) ? cues : []), nowIso]
    );

    const eventId = inserted.id;
    const event = await getOne(
      `SELECT ce.*, u.name AS patient_name, pt.room_number
       FROM crying_detection_events ce
       JOIN users u ON u.id = ce.patient_id
       LEFT JOIN patients pt ON pt.id = ce.patient_id
       WHERE ce.id = $1`,
      [eventId]
    );

    const contacts = await getAuthorizedContactsForPatient(req.user.id);
    const anyOnline = isAnyUserOnline(contacts.allUserIds);
    const io = req.app.get('io');

    for (const contactId of contacts.allUserIds) {
      const notif = await createNotification({
        recipientUserId: contactId,
        patientId: req.user.id,
        type: 'crying_detection',
        referenceId: eventId,
        title: `Possible Crying Detected — ${req.user.name}`,
        body: `Visual eye-region cues observed (${Math.round(conf * 100)}% cue score). Not a medical diagnosis.`,
      });
      if (io) {
        io.to(`user:${contactId}`).emit('ai:crying', event);
        io.to(`user:${contactId}`).emit('notification:new', notif);
      }
    }

    return res.status(201).json({
      event,
      delivery: {
        realtimeDelivered: anyOnline,
        notifiedContactsCount: contacts.allUserIds.length,
      },
    });
  } catch (err) {
    console.error('Crying event error:', err);
    return res.status(500).json({ error: 'Failed to log crying detection event.' });
  }
});

router.patch(
  '/crying/:id/respond',
  authenticateToken,
  requireRole('caregiver', 'doctor', 'family_member'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { status = 'acknowledged', notes = '' } = req.body || {};
      if (!['acknowledged', 'resolved'].includes(status)) {
        return res.status(400).json({ error: 'Status must be acknowledged or resolved.' });
      }

      const existing = await getOne('SELECT * FROM crying_detection_events WHERE id = $1', [id]);
      if (!existing) return res.status(404).json({ error: 'Event not found.' });
      if (!(await canAccessPatient(req.user, existing.patient_id))) {
        return res.status(403).json({ error: 'Access denied.' });
      }

      const nowIso = new Date().toISOString();
      await query(
        `UPDATE crying_detection_events
         SET status = $1, acknowledged_by = $2, acknowledged_at = $3, notes = $4
         WHERE id = $5`,
        [status, req.user.id, nowIso, String(notes || `${status} by ${req.user.name}`), id]
      );

      const updated = await getOne(
        `SELECT ce.*, u.name AS patient_name, ack.name AS acknowledged_by_name
         FROM crying_detection_events ce
         JOIN users u ON u.id = ce.patient_id
         LEFT JOIN users ack ON ack.id = ce.acknowledged_by
         WHERE ce.id = $1`,
        [id]
      );

      const contacts = await getAuthorizedContactsForPatient(updated.patient_id);
      const notif = await createNotification({
        recipientUserId: updated.patient_id,
        patientId: updated.patient_id,
        type: 'response',
        referenceId: id,
        title: `Comfort Check Acknowledged by ${req.user.name}`,
        body: updated.notes,
      });

      const io = req.app.get('io');
      if (io) {
        io.to(`user:${updated.patient_id}`).emit('ai:crying_updated', updated);
        io.to(`user:${updated.patient_id}`).emit('notification:new', notif);
        for (const cid of contacts.allUserIds) {
          io.to(`user:${cid}`).emit('ai:crying_updated', updated);
        }
      }

      return res.json({ event: updated });
    } catch (err) {
      console.error('Respond crying error:', err);
      return res.status(500).json({ error: 'Failed to update crying event.' });
    }
  }
);

// 3. Patient Not Visible / Face Restored Monitoring (Never auto-triggers SOS)
router.post('/visibility', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    const { event_type, grace_sec = 8 } = req.body || {};
    if (
      !['not_visible', 'visible_restored', 'camera_disconnected', 'permission_denied'].includes(
        event_type
      )
    ) {
      return res.status(400).json({ error: 'Invalid visibility event_type.' });
    }

    const pSettings = await getOne(
      'SELECT visibility_monitoring_enabled FROM patient_settings WHERE patient_id = $1',
      [req.user.id]
    );
    const notifyEnabled = !pSettings || Boolean(pSettings.visibility_monitoring_enabled);

    const nowIso = new Date().toISOString();
    const contacts = await getAuthorizedContactsForPatient(req.user.id);
    const io = req.app.get('io');

    if (
      event_type === 'not_visible' ||
      event_type === 'camera_disconnected' ||
      event_type === 'permission_denied'
    ) {
      const existingOpen = await getOne(
        `SELECT * FROM patient_visibility_events
         WHERE patient_id = $1 AND event_type = $2 AND status = 'open'
         ORDER BY id DESC LIMIT 1`,
        [req.user.id, event_type]
      );
      if (existingOpen) {
        return res.status(200).json({ deduplicated: true, event: existingOpen });
      }

      const ins = await getOne(
        `INSERT INTO patient_visibility_events (patient_id, event_type, grace_sec, status, created_at)
         VALUES ($1, $2, $3, 'open', $4)
         RETURNING id`,
        [req.user.id, event_type, Number(grace_sec), nowIso]
      );

      const ev = await getOne(
        `SELECT ve.*, u.name AS patient_name, pt.room_number
         FROM patient_visibility_events ve
         JOIN users u ON u.id = ve.patient_id
         LEFT JOIN patients pt ON pt.id = ve.patient_id
         WHERE ve.id = $1`,
        [ins.id]
      );

      if (notifyEnabled) {
        const label =
          event_type === 'not_visible'
            ? `Patient Not Visible — ${req.user.name}`
            : event_type === 'permission_denied'
            ? `Camera Permission Denied — ${req.user.name}`
            : `Camera Disconnected — ${req.user.name}`;
        const desc =
          event_type === 'not_visible'
            ? `Face not detected in webcam frame beyond ${grace_sec}s grace period (visibility check only, not an automatic SOS).`
            : `Camera access issue (${event_type.replace('_', ' ')}).`;

        for (const contactId of contacts.allUserIds) {
          const notif = await createNotification({
            recipientUserId: contactId,
            patientId: req.user.id,
            type: 'patient_visibility',
            referenceId: ev.id,
            title: label,
            body: desc,
          });
          if (io) {
            io.to(`user:${contactId}`).emit('ai:visibility', ev);
            io.to(`user:${contactId}`).emit('notification:new', notif);
          }
        }
      }

      return res
        .status(201)
        .json({ event: ev, realtimeDelivered: isAnyUserOnline(contacts.allUserIds) });
    }

    // event_type === 'visible_restored'
    const openIncidents = await getAll(
      `SELECT * FROM patient_visibility_events
       WHERE patient_id = $1 AND status = 'open'
       ORDER BY id DESC`,
      [req.user.id]
    );

    let durationSec = 0;
    if (openIncidents.length > 0) {
      const oldest = openIncidents[openIncidents.length - 1];
      durationSec = Math.max(
        1,
        Math.round((Date.now() - new Date(oldest.created_at).getTime()) / 1000)
      );
      await query(
        `UPDATE patient_visibility_events
         SET status = 'resolved', duration_sec = $1, restored_at = $2
         WHERE patient_id = $3 AND status = 'open'`,
        [durationSec, nowIso, req.user.id]
      );
    }

    const insRestored = await getOne(
      `INSERT INTO patient_visibility_events (patient_id, event_type, grace_sec, status, duration_sec, restored_at, created_at)
       VALUES ($1, 'visible_restored', $2, 'resolved', $3, $4, $5)
       RETURNING id`,
      [req.user.id, Number(grace_sec), durationSec, nowIso, nowIso]
    );

    const restoredEv = await getOne(
      `SELECT ve.*, u.name AS patient_name
       FROM patient_visibility_events ve
       JOIN users u ON u.id = ve.patient_id
       WHERE ve.id = $1`,
      [insRestored.id]
    );

    if (notifyEnabled && openIncidents.length > 0) {
      for (const contactId of contacts.allUserIds) {
        const notif = await createNotification({
          recipientUserId: contactId,
          patientId: req.user.id,
          type: 'patient_visibility',
          referenceId: restoredEv.id,
          title: `Patient Visible Again — ${req.user.name}`,
          body: `Camera face visibility restored after ${durationSec}s.`,
        });
        if (io) {
          io.to(`user:${contactId}`).emit('ai:visibility', restoredEv);
          io.to(`user:${contactId}`).emit('notification:new', notif);
        }
      }
    }

    return res.status(201).json({ event: restoredEv, closedCount: openIncidents.length });
  } catch (err) {
    console.error('Visibility event error:', err);
    return res.status(500).json({ error: 'Failed to log visibility event.' });
  }
});

// 4. Fetch AI Events (Gesture, Crying, Visibility) scoped by patient authorization
router.get('/events', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res.status(403).json({ error: 'Access denied to patient AI events.' });
    }

    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) {
      return res.json({ gestureEvents: [], cryingEvents: [], visibilityEvents: [] });
    }

    const [gestureEvents, cryingEvents, visibilityEvents] = await Promise.all([
      getAll(
        `SELECT ge.*, u.name AS patient_name
         FROM emergency_gesture_events ge
         JOIN users u ON u.id = ge.patient_id
         WHERE ge.patient_id = ANY($1::int[])
         ORDER BY ge.created_at DESC, ge.id DESC LIMIT 30`,
        [authorizedIds]
      ),
      getAll(
        `SELECT ce.*, u.name AS patient_name, ack.name AS acknowledged_by_name
         FROM crying_detection_events ce
         JOIN users u ON u.id = ce.patient_id
         LEFT JOIN users ack ON ack.id = ce.acknowledged_by
         WHERE ce.patient_id = ANY($1::int[])
         ORDER BY ce.created_at DESC, ce.id DESC LIMIT 30`,
        [authorizedIds]
      ),
      getAll(
        `SELECT ve.*, u.name AS patient_name
         FROM patient_visibility_events ve
         JOIN users u ON u.id = ve.patient_id
         WHERE ve.patient_id = ANY($1::int[])
         ORDER BY ve.created_at DESC, ve.id DESC LIMIT 40`,
        [authorizedIds]
      ),
    ]);

    return res.json({ gestureEvents, cryingEvents, visibilityEvents });
  } catch (err) {
    console.error('Get AI events error:', err);
    return res.status(500).json({ error: 'Failed to load AI events.' });
  }
});

// 5. Personalized Behaviour Learning Summary (Observed Patterns vs AI Care Observations)
router.get('/behaviour', authenticateToken, async (req, res) => {
  try {
    const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
    if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
      return res.status(403).json({ error: 'Access denied to patient behaviour summary.' });
    }

    const authorizedIds = requestedId
      ? [requestedId]
      : await getAuthorizedPatientIds(req.user);
    if (authorizedIds.length === 0) {
      return res.json({ enabled: false, topMessages: [], peakHours: [], observations: [] });
    }

    const targetPatientId = authorizedIds[0];
    const pSettings = await getOne(
      'SELECT behaviour_learning_enabled, learned_baseline_ear, learned_blink_samples FROM patient_settings WHERE patient_id = $1',
      [targetPatientId]
    );

    if (pSettings && !pSettings.behaviour_learning_enabled) {
      return res.json({
        enabled: false,
        patientId: targetPatientId,
        learnedBaselineEAR: Number(pSettings.learned_baseline_ear ?? 0.29),
        learnedBlinkSamples: Number(pSettings.learned_blink_samples ?? 0),
        topMessages: [],
        peakHours: [],
        activityPatterns: [],
        observations: [
          {
            kind: 'privacy_notice',
            text: 'Personalized behaviour learning is currently paused by patient consent settings.',
          },
        ],
        recordedObservations: [],
        aiSuggestions: [],
      });
    }

    const rows = await getAll(
      `SELECT label, category, hour_of_day, created_at
       FROM behaviour_activity_records
       WHERE patient_id = $1
       ORDER BY created_at DESC LIMIT 500`,
      [targetPatientId]
    );

    const msgCounts = new Map();
    const hourCounts = new Map();
    const periodCounts = { Morning: 0, Afternoon: 0, Evening: 0, Night: 0 };
    const nowMs = Date.now();
    let todayCount = 0;
    let past7DaysCount = 0;

    for (const r of rows) {
      msgCounts.set(r.label, (msgCounts.get(r.label) || 0) + 1);
      hourCounts.set(r.hour_of_day, (hourCounts.get(r.hour_of_day) || 0) + 1);

      const h = Number(r.hour_of_day);
      if (h >= 6 && h < 12) periodCounts.Morning += 1;
      else if (h >= 12 && h < 18) periodCounts.Afternoon += 1;
      else if (h >= 18) periodCounts.Evening += 1;
      else periodCounts.Night += 1;

      const ageHours = (nowMs - new Date(r.created_at).getTime()) / 3600000;
      if (ageHours <= 24) todayCount += 1;
      if (ageHours <= 168) past7DaysCount += 1;
    }

    const topMessages = Array.from(msgCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([label, count]) => ({ label, count }));

    const peakHours = Array.from(hourCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([hour, count]) => ({
        hour,
        label: `${String(hour).padStart(2, '0')}:00`,
        count,
      }));

    const activityPatterns = Object.entries(periodCounts)
      .filter(([, count]) => count > 0)
      .map(([period, count]) => ({ period, count }));

    const avgDaily7d = Math.round((past7DaysCount / 7) * 10) / 10;
    const learnedBaselineEAR = Number(pSettings?.learned_baseline_ear ?? 0.29);
    const learnedBlinkSamples = Number(pSettings?.learned_blink_samples ?? 0);
    const observations = [];

    if (rows.length > 0 && topMessages[0]) {
      observations.push({
        kind: 'observed_pattern',
        text: `Most frequent phrase: "${topMessages[0].label}" (${topMessages[0].count} recorded selections).`,
      });
    }
    if (peakHours[0]) {
      observations.push({
        kind: 'observed_pattern',
        text: `Highest communication activity observed around ${peakHours[0].label}.`,
      });
    }
    if (learnedBlinkSamples > 0) {
      observations.push({
        kind: 'observed_pattern',
        text: `Individual resting eye-blink EAR baseline calibrated at ${learnedBaselineEAR.toFixed(3)} from ${learnedBlinkSamples} valid open-eye samples.`,
      });
    }
    if (avgDaily7d >= 2 && todayCount > avgDaily7d * 1.8) {
      observations.push({
        kind: 'ai_suggestion',
        text: `Activity frequency today (${todayCount}) is higher than the 7-day daily average (${avgDaily7d}). Non-diagnostic suggestion: consider checking patient comfort.`,
      });
    } else if (avgDaily7d >= 2 && todayCount === 0) {
      observations.push({
        kind: 'ai_suggestion',
        text: `No communication selections recorded in the last 24h compared to 7-day average (${avgDaily7d}/day). Non-diagnostic suggestion: verify eye-tracking comfort if needed.`,
      });
    } else if (rows.length === 0) {
      observations.push({
        kind: 'observed_pattern',
        text: 'Not enough consented activity recorded yet to summarize behavioural patterns.',
      });
    }

    return res.json({
      enabled: true,
      patientId: targetPatientId,
      totalRecorded: rows.length,
      todayCount,
      avgDaily7d,
      learnedBaselineEAR,
      learnedBlinkSamples,
      topMessages,
      peakHours,
      activityPatterns,
      observations,
      recordedObservations: observations.filter((o) => o.kind !== 'ai_suggestion'),
      aiSuggestions: observations.filter((o) => o.kind === 'ai_suggestion'),
    });
  } catch (err) {
    console.error('Get behaviour summary error:', err);
    return res.status(500).json({ error: 'Failed to load behaviour insights.' });
  }
});

module.exports = router;
