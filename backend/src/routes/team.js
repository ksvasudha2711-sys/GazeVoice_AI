const express = require('express');
const { getOne, getAll, query, withTransaction } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { isUserOnline } = require('../socket');
const {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
} = require('../utils/authorization');

const router = express.Router();

// Assigned patients list for Caregiver, Doctor, or Family Member
router.get(
  '/patients',
  authenticateToken,
  requireRole('caregiver', 'doctor', 'family_member'),
  async (req, res) => {
    try {
      const authorizedIds = await getAuthorizedPatientIds(req.user);
      if (authorizedIds.length === 0) {
        return res.json({ patients: [] });
      }

      const rows = await getAll(
        `SELECT u.id, u.name, u.username, u.email, u.phone,
                pt.condition_summary, pt.room_number,
                pt.emergency_contact_name, pt.emergency_contact_phone, pt.notes,
                (SELECT COUNT(*)::int FROM emergency_alerts ea WHERE ea.patient_id = u.id AND ea.delivery_status != 'resolved') AS active_alerts,
                (SELECT COUNT(*)::int FROM communication_messages cm WHERE cm.patient_id = u.id AND cm.status = 'pending') AS pending_requests,
                (SELECT message FROM communication_messages cm2 WHERE cm2.patient_id = u.id ORDER BY cm2.created_at DESC, cm2.id DESC LIMIT 1) AS last_message,
                (SELECT created_at FROM communication_messages cm3 WHERE cm3.patient_id = u.id ORDER BY cm3.created_at DESC, cm3.id DESC LIMIT 1) AS last_message_at
         FROM users u
         LEFT JOIN patients pt ON pt.id = u.id
         WHERE u.id = ANY($1::int[]) AND u.role = 'patient'
         ORDER BY active_alerts DESC, pending_requests DESC, u.id ASC`,
        [authorizedIds]
      );

      const patients = rows.map((p) => ({
        ...p,
        online: isUserOnline(p.id),
        isAssignedToMe: true,
      }));

      return res.json({ patients });
    } catch (err) {
      console.error('Get team patients error:', err);
      return res.status(500).json({ error: 'Failed to load patients.' });
    }
  }
);

// Combined communications, alerts, responses, and 7-day trends strictly for authorized patients
router.get(
  '/feed',
  authenticateToken,
  requireRole('caregiver', 'doctor', 'family_member'),
  async (req, res) => {
    try {
      const requestedId = req.query.patientId ? Number(req.query.patientId) : null;
      if (requestedId && !(await canAccessPatient(req.user, requestedId))) {
        return res
          .status(403)
          .json({ error: 'Access denied. Patient is not assigned/linked to your account.' });
      }

      const authorizedIds = requestedId
        ? [requestedId]
        : await getAuthorizedPatientIds(req.user);
      if (authorizedIds.length === 0) {
        return res.json({ communications: [], alerts: [], responses: [], dailyStats: [] });
      }

      const [communications, alerts, responses] = await Promise.all([
        getAll(
          `SELECT cm.*, u.name AS patient_name, pt.room_number,
                  r.name AS caregiver_name, r.role AS responder_role
           FROM communication_messages cm
           JOIN users u ON u.id = cm.patient_id
           LEFT JOIN patients pt ON pt.id = cm.patient_id
           LEFT JOIN users r ON r.id = cm.responded_by
           WHERE cm.patient_id = ANY($1::int[])
           ORDER BY cm.created_at DESC, cm.id DESC
           LIMIT 100`,
          [authorizedIds]
        ),
        getAll(
          `SELECT ea.*, u.name AS patient_name, pt.room_number, pt.condition_summary,
                  ack.name AS acknowledged_by_name, resv.name AS resolved_by_name,
                  cg.name AS caregiver_name
           FROM emergency_alerts ea
           JOIN users u ON u.id = ea.patient_id
           LEFT JOIN patients pt ON pt.id = ea.patient_id
           LEFT JOIN users ack ON ack.id = ea.acknowledged_by
           LEFT JOIN users resv ON resv.id = ea.resolved_by
           LEFT JOIN users cg ON cg.id = COALESCE(ea.resolved_by, ea.acknowledged_by, ea.caregiver_id)
           WHERE ea.patient_id = ANY($1::int[])
           ORDER BY ea.created_at DESC, ea.id DESC
           LIMIT 100`,
          [authorizedIds]
        ),
        getAll(
          `SELECT mr.*, u.name AS responder_name, p.name AS patient_name
           FROM message_responses mr
           JOIN users u ON u.id = mr.responder_id
           JOIN users p ON p.id = mr.patient_id
           WHERE mr.patient_id = ANY($1::int[])
           ORDER BY mr.created_at DESC, mr.id DESC
           LIMIT 60`,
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
      for (const c of communications) {
        const day = new Date(c.created_at).toISOString().slice(0, 10);
        if (dailyBuckets[day]) dailyBuckets[day].communications += 1;
      }
      for (const a of alerts) {
        const day = new Date(a.created_at).toISOString().slice(0, 10);
        if (dailyBuckets[day]) dailyBuckets[day].alerts += 1;
      }

      return res.json({
        communications,
        alerts,
        responses,
        dailyStats: Object.values(dailyBuckets),
      });
    } catch (err) {
      console.error('Get team feed error:', err);
      return res.status(500).json({ error: 'Failed to load feed.' });
    }
  }
);

// Respond to a specific patient communication message
router.post(
  '/respond',
  authenticateToken,
  requireRole('caregiver', 'doctor', 'family_member'),
  async (req, res) => {
    try {
      const { communication_id, status = 'acknowledged', response_message = '' } = req.body || {};
      if (!communication_id) {
        return res.status(400).json({ error: 'communication_id is required.' });
      }
      if (!['acknowledged', 'resolved'].includes(status)) {
        return res.status(400).json({ error: 'Status must be acknowledged or resolved.' });
      }

      const existing = await getOne('SELECT * FROM communication_messages WHERE id = $1', [
        Number(communication_id),
      ]);
      if (!existing) {
        return res.status(404).json({ error: 'Communication entry not found.' });
      }

      if (!(await canAccessPatient(req.user, existing.patient_id))) {
        return res
          .status(403)
          .json({ error: 'Access denied. You are not authorized for this patient.' });
      }

      const nowIso = new Date().toISOString();
      const roleLabel = req.user.role.replace('_', ' ');
      const finalReply =
        String(response_message).trim() ||
        (status === 'resolved'
          ? `Resolved by ${req.user.name} (${roleLabel}).`
          : `Acknowledged by ${req.user.name} (${roleLabel}).`);

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE communication_messages
           SET status = $1,
               responded_by = $2,
               caregiver_response = $3,
               responded_at = $4
           WHERE id = $5`,
          [status, req.user.id, finalReply, nowIso, Number(communication_id)]
        );

        await client.query(
          `INSERT INTO message_responses (message_id, patient_id, responder_id, responder_role, response_text, status, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            Number(communication_id),
            existing.patient_id,
            req.user.id,
            req.user.role,
            finalReply,
            status,
            nowIso,
          ]
        );
      });

      const updated = await getOne(
        `SELECT cm.*, u.name AS patient_name, pt.room_number,
                r.name AS caregiver_name, r.role AS responder_role
         FROM communication_messages cm
         JOIN users u ON u.id = cm.patient_id
         LEFT JOIN patients pt ON pt.id = cm.patient_id
         LEFT JOIN users r ON r.id = cm.responded_by
         WHERE cm.id = $1`,
        [Number(communication_id)]
      );

      const notif = await createNotification({
        recipientUserId: updated.patient_id,
        patientId: updated.patient_id,
        type: 'response',
        referenceId: updated.id,
        title: `Reply from ${req.user.name} (${roleLabel})`,
        body: finalReply,
      });

      const contacts = await getAuthorizedContactsForPatient(updated.patient_id);
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${updated.patient_id}`).emit('communication:updated', updated);
        io.to(`user:${updated.patient_id}`).emit('notification:new', notif);
        for (const cid of contacts.allUserIds) {
          io.to(`user:${cid}`).emit('communication:updated', updated);
        }
      }

      return res.json({ communication: updated });
    } catch (err) {
      console.error('Respond communication error:', err);
      return res.status(500).json({ error: 'Failed to save response.' });
    }
  }
);

// Send direct message / medical instruction to an authorized patient
router.post(
  '/message-patient',
  authenticateToken,
  requireRole('caregiver', 'doctor', 'family_member'),
  async (req, res) => {
    try {
      const { patient_id, message } = req.body || {};
      if (!patient_id || !message || !String(message).trim()) {
        return res.status(400).json({ error: 'patient_id and message are required.' });
      }

      const pid = Number(patient_id);
      if (!(await canAccessPatient(req.user, pid))) {
        return res.status(403).json({
          error: 'Access denied. You can only message patients linked and approved on your account.',
        });
      }

      const cleanMsg = String(message).trim();
      const nowIso = new Date().toISOString();
      const roleLabel = req.user.role.replace('_', ' ');

      await query(
        `INSERT INTO message_responses (message_id, patient_id, responder_id, responder_role, response_text, status, created_at)
         VALUES (NULL, $1, $2, $3, $4, 'sent', $5)`,
        [pid, req.user.id, req.user.role, cleanMsg, nowIso]
      );

      const notif = await createNotification({
        recipientUserId: pid,
        patientId: pid,
        type: 'response',
        title: `${req.user.role === 'doctor' ? 'Doctor Instruction' : `Message from ${req.user.name}`} (${roleLabel})`,
        body: cleanMsg,
      });

      const payload = {
        patientId: pid,
        caregiverId: req.user.id,
        caregiverName: req.user.name,
        senderRole: req.user.role,
        message: cleanMsg,
        sentAt: nowIso,
      };

      const io = req.app.get('io');
      if (io) {
        io.to(`user:${pid}`).emit('caregiver:message', payload);
        io.to(`user:${pid}`).emit('notification:new', notif);
      }

      return res.json({ delivered: true, payload });
    } catch (err) {
      console.error('Message patient error:', err);
      return res.status(500).json({ error: 'Failed to send message.' });
    }
  }
);

module.exports = router;
