const express = require('express');
const db = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { isAnyUserOnline } = require('../socket');
const {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
} = require('../utils/authorization');

const router = express.Router();

const CATEGORY_SEVERITY = {
  'Breathing Difficulty': 'critical',
  'Medical Emergency': 'critical',
  'Severe Pain': 'critical',
  'Immediate Assistance': 'high',
  Other: 'moderate',
};

router.get('/', authenticateToken, (req, res) => {
  const authorizedIds = getAuthorizedPatientIds(req.user);
  if (authorizedIds.length === 0) {
    return res.json({ alerts: [] });
  }

  const placeholders = authorizedIds.map(() => '?').join(',');
  const alerts = db
    .prepare(
      `SELECT ea.*, p.name AS patient_name, pt.room_number, pt.condition_summary,
              ack.name AS acknowledged_by_name, ack.role AS acknowledged_by_role,
              resv.name AS resolved_by_name, cg.name AS caregiver_name
       FROM emergency_alerts ea
       JOIN users p ON p.id = ea.patient_id
       LEFT JOIN patients pt ON pt.id = ea.patient_id
       LEFT JOIN users ack ON ack.id = ea.acknowledged_by
       LEFT JOIN users resv ON resv.id = ea.resolved_by
       LEFT JOIN users cg ON cg.id = COALESCE(ea.resolved_by, ea.acknowledged_by, ea.caregiver_id)
       WHERE ea.patient_id IN (${placeholders})
       ORDER BY datetime(ea.created_at) DESC, ea.id DESC
       LIMIT 100`
    )
    .all(...authorizedIds);

  return res.json({ alerts });
});

router.post('/', authenticateToken, requireRole('patient'), (req, res) => {
  try {
    const {
      category = 'Immediate Assistance',
      notes = '',
      confirmation_method = 'intentional_blink',
    } = req.body || {};

    const profile = db
      .prepare('SELECT room_number FROM patients WHERE id = ?')
      .get(req.user.id);

    const contacts = getAuthorizedContactsForPatient(req.user.id);
    const firstCg = contacts.caregivers[0] || null;
    const anyAuthorizedOnline = isAnyUserOnline(contacts.allUserIds);
    const deliveryStatus = anyAuthorizedOnline ? 'delivered_realtime' : 'delivered_server';
    const severity = CATEGORY_SEVERITY[category] || 'critical';
    const nowIso = new Date().toISOString();

    const result = db
      .prepare(
        `INSERT INTO emergency_alerts (
          patient_id, caregiver_id, category, severity, notes,
          confirmation_method, delivery_status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        req.user.id,
        firstCg ? firstCg.id : null,
        category,
        severity,
        notes,
        confirmation_method,
        deliveryStatus,
        nowIso
      );

    const alertId = Number(result.lastInsertRowid);
    const alert = db
      .prepare(
        `SELECT ea.*, p.name AS patient_name, pt.room_number, cg.name AS caregiver_name
         FROM emergency_alerts ea
         JOIN users p ON p.id = ea.patient_id
         LEFT JOIN patients pt ON pt.id = ea.patient_id
         LEFT JOIN users cg ON cg.id = ea.caregiver_id
         WHERE ea.id = ?`
      )
      .get(alertId);

    const io = req.app.get('io');
    for (const contactId of contacts.allUserIds) {
      const notif = createNotification({
        recipientUserId: contactId,
        patientId: req.user.id,
        type: 'emergency',
        referenceId: alertId,
        title: `SOS: ${category} — ${req.user.name}`,
        body: notes || `Emergency alert triggered via ${confirmation_method.replace('_', ' ')} (${profile?.room_number || 'Care Unit'}).`,
      });
      if (io) {
        io.to(`user:${contactId}`).emit('emergency:new', alert);
        io.to(`user:${contactId}`).emit('notification:new', notif);
      }
    }

    const contactSummary =
      contacts.allUserIds.length > 0
        ? `${contacts.allUserIds.length} authorized contact(s)`
        : 'No linked contacts approved yet';

    return res.status(201).json({
      alert,
      delivery: {
        status: deliveryStatus,
        realtimeDelivered: anyAuthorizedOnline,
        assignedCaregiverName: firstCg?.name || contactSummary,
        notifiedContactsCount: contacts.allUserIds.length,
        message: anyAuthorizedOnline
          ? `Alert delivered in real time to active authorized care team (${contactSummary}).`
          : contacts.allUserIds.length === 0
          ? 'Alert recorded on server, but you have no approved caregivers, doctors, or family members linked yet. Use physical call bell or phone.'
          : 'Alert recorded on server, but none of your authorized contacts are currently online. Use physical call bell or emergency phone if immediate danger exists.',
      },
    });
  } catch (err) {
    console.error('Emergency alert creation error:', err);
    return res.status(500).json({ error: 'Backend failed to record or dispatch emergency alert.' });
  }
});

router.patch(
  '/:id/respond',
  authenticateToken,
  requireRole('caregiver', 'doctor', 'family_member'),
  (req, res) => {
    const alertId = Number(req.params.id);
    const { status, response_message = '' } = req.body || {};

    const existing = db.prepare('SELECT * FROM emergency_alerts WHERE id = ?').get(alertId);
    if (!existing) {
      return res.status(404).json({ error: 'Emergency alert not found.' });
    }

    if (!canAccessPatient(req.user, existing.patient_id)) {
      return res.status(403).json({ error: 'Access denied. You are not authorized for this patient.' });
    }

    if (!['acknowledged', 'resolved'].includes(status)) {
      return res.status(400).json({ error: 'Status must be acknowledged or resolved.' });
    }

    const nowIso = new Date().toISOString();
    const acknowledgedBy = existing.acknowledged_by || req.user.id;
    const acknowledgedAt = existing.acknowledged_at || nowIso;
    const resolvedBy = status === 'resolved' ? req.user.id : existing.resolved_by;
    const resolvedAt = status === 'resolved' ? nowIso : existing.resolved_at;
    const roleLabel = req.user.role.replace('_', ' ');
    const finalMsg =
      response_message ||
      existing.caregiver_response ||
      (status === 'resolved'
        ? `Resolved by ${req.user.name} (${roleLabel}).`
        : `Acknowledged by ${req.user.name} (${roleLabel}).`);

    db.prepare(
      `UPDATE emergency_alerts
       SET delivery_status = ?,
           caregiver_id = ?,
           caregiver_response = ?,
           acknowledged_by = ?,
           acknowledged_at = ?,
           resolved_by = ?,
           resolved_at = ?
       WHERE id = ?`
    ).run(
      status,
      req.user.id,
      finalMsg,
      acknowledgedBy,
      acknowledgedAt,
      resolvedBy,
      resolvedAt,
      alertId
    );

    const updated = db
      .prepare(
        `SELECT ea.*, p.name AS patient_name, pt.room_number,
                ack.name AS acknowledged_by_name, resv.name AS resolved_by_name,
                cg.name AS caregiver_name
         FROM emergency_alerts ea
         JOIN users p ON p.id = ea.patient_id
         LEFT JOIN patients pt ON pt.id = ea.patient_id
         LEFT JOIN users ack ON ack.id = ea.acknowledged_by
         LEFT JOIN users resv ON resv.id = ea.resolved_by
         LEFT JOIN users cg ON cg.id = ea.caregiver_id
         WHERE ea.id = ?`
      )
      .get(alertId);

    const contacts = getAuthorizedContactsForPatient(updated.patient_id);
    const notif = createNotification({
      recipientUserId: updated.patient_id,
      patientId: updated.patient_id,
      type: 'response',
      referenceId: alertId,
      title: `Emergency ${status} by ${req.user.name}`,
      body: finalMsg,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${updated.patient_id}`).emit('emergency:updated', updated);
      io.to(`user:${updated.patient_id}`).emit('notification:new', notif);
      for (const cid of contacts.allUserIds) {
        io.to(`user:${cid}`).emit('emergency:updated', updated);
      }
    }

    return res.json({ alert: updated });
  }
);

module.exports = router;
