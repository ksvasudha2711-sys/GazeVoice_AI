const express = require('express');
const { getOne, getAll, query, generateInviteCode } = require('../db');
const { authenticateToken, requireRole } = require('../middleware/auth');
const { createNotification } = require('../utils/authorization');

const router = express.Router();

const ASSIGNMENT_TABLES = {
  caregiver: { table: 'patient_caregiver_assignments', col: 'caregiver_id' },
  doctor: { table: 'patient_doctor_assignments', col: 'doctor_id' },
  family_member: { table: 'patient_family_assignments', col: 'family_member_id' },
};

// Patient views their invitation code + all linked/pending team members
router.get('/my-team', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    let patientRow = await getOne('SELECT invitation_code FROM patients WHERE id = $1', [req.user.id]);
    if (!patientRow) {
      const code = generateInviteCode('GV');
      await query('INSERT INTO patients (id, invitation_code) VALUES ($1, $2)', [req.user.id, code]);
      patientRow = { invitation_code: code };
    } else if (!patientRow.invitation_code) {
      const code = generateInviteCode('GV');
      await query('UPDATE patients SET invitation_code = $1 WHERE id = $2', [code, req.user.id]);
      patientRow.invitation_code = code;
    }

    const [caregivers, doctors, familyMembers] = await Promise.all([
      getAll(
        `SELECT a.id AS assignment_id, a.status, a.requested_by, a.created_at, a.approved_at,
                u.id AS user_id, u.name, u.email, u.phone, c.specialty
         FROM patient_caregiver_assignments a
         JOIN users u ON u.id = a.caregiver_id
         LEFT JOIN caregivers c ON c.id = u.id
         WHERE a.patient_id = $1 AND a.status != 'revoked'
         ORDER BY (a.status = 'pending') DESC, a.id DESC`,
        [req.user.id]
      ),
      getAll(
        `SELECT a.id AS assignment_id, a.status, a.requested_by, a.created_at, a.approved_at,
                u.id AS user_id, u.name, u.email, u.phone, d.medical_registration_number, d.hospital_clinic_name, d.specialty
         FROM patient_doctor_assignments a
         JOIN users u ON u.id = a.doctor_id
         LEFT JOIN doctors d ON d.id = u.id
         WHERE a.patient_id = $1 AND a.status != 'revoked'
         ORDER BY (a.status = 'pending') DESC, a.id DESC`,
        [req.user.id]
      ),
      getAll(
        `SELECT a.id AS assignment_id, a.status, a.requested_by, a.relationship, a.created_at, a.approved_at,
                u.id AS user_id, u.name, u.email, u.phone, fm.relationship_with_patient
         FROM patient_family_assignments a
         JOIN users u ON u.id = a.family_member_id
         LEFT JOIN family_members fm ON fm.id = u.id
         WHERE a.patient_id = $1 AND a.status != 'revoked'
         ORDER BY (a.status = 'pending') DESC, a.id DESC`,
        [req.user.id]
      ),
    ]);

    return res.json({
      invitationCode: patientRow.invitation_code,
      caregivers,
      doctors,
      familyMembers,
    });
  } catch (err) {
    console.error('Get my-team error:', err);
    return res.status(500).json({ error: 'Failed to load care team.' });
  }
});

// Patient regenerates invitation code
router.post('/regenerate-code', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    const newCode = generateInviteCode('GV');
    await query('UPDATE patients SET invitation_code = $1, updated_at = NOW() WHERE id = $2', [
      newCode,
      req.user.id,
    ]);
    return res.json({ invitationCode: newCode });
  } catch (err) {
    console.error('Regenerate code error:', err);
    return res.status(500).json({ error: 'Failed to regenerate code.' });
  }
});

// Patient directly invites/links an existing Caregiver, Doctor, or Family Member by email/username
router.post('/invite', authenticateToken, requireRole('patient'), async (req, res) => {
  try {
    const { identifier } = req.body || {};
    const clean = String(identifier || '').trim().toLowerCase();
    if (!clean) {
      return res.status(400).json({ error: 'Contact email or username is required.' });
    }

    const target = await getOne(
      "SELECT id, name, role, email FROM users WHERE (LOWER(email) = $1 OR LOWER(username) = $2) AND role != 'patient'",
      [clean, clean]
    );

    if (!target) {
      return res.status(404).json({
        error: 'No caregiver, doctor, or family member found with that email/username.',
      });
    }

    const meta = ASSIGNMENT_TABLES[target.role];
    if (!meta) {
      return res.status(400).json({ error: 'Unsupported role for linking.' });
    }

    const nowIso = new Date().toISOString();
    if (target.role === 'family_member') {
      const fm = await getOne('SELECT relationship_with_patient FROM family_members WHERE id = $1', [
        target.id,
      ]);
      await query(
        `INSERT INTO patient_family_assignments (patient_id, family_member_id, relationship, status, requested_by, approved_at)
         VALUES ($1, $2, $3, 'approved', 'patient', $4)
         ON CONFLICT (patient_id, family_member_id) DO UPDATE SET status = 'approved', approved_at = EXCLUDED.approved_at`,
        [req.user.id, target.id, fm?.relationship_with_patient || 'Family Member', nowIso]
      );
    } else {
      await query(
        `INSERT INTO ${meta.table} (patient_id, ${meta.col}, status, requested_by, approved_at)
         VALUES ($1, $2, 'approved', 'patient', $3)
         ON CONFLICT (patient_id, ${meta.col}) DO UPDATE SET status = 'approved', approved_at = EXCLUDED.approved_at`,
        [req.user.id, target.id, nowIso]
      );
    }

    const notif = await createNotification({
      recipientUserId: target.id,
      patientId: req.user.id,
      type: 'link_request',
      title: 'Patient Approved Connection',
      body: `${req.user.name} linked your account to their GazeVoice care network.`,
    });

    const io = req.app.get('io');
    if (io) {
      io.to(`user:${target.id}`).emit('notification:new', notif);
      io.to(`user:${target.id}`).emit('link:updated', { status: 'approved', patientId: req.user.id });
    }

    return res.status(201).json({
      message: `${target.name} (${target.role.replace('_', ' ')}) linked successfully.`,
    });
  } catch (err) {
    console.error('Invite contact error:', err);
    return res.status(500).json({ error: 'Failed to invite contact.' });
  }
});

// Doctor, Caregiver, or Family Member requests access to a patient via Invitation Code or Email/Username
router.post(
  '/request',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'family_member'),
  async (req, res) => {
    try {
      const { patientInviteCode, patientIdentifier } = req.body || {};
      const code = String(patientInviteCode || '').trim();
      const ident = String(patientIdentifier || '').trim().toLowerCase();

      if (!code && !ident) {
        return res.status(400).json({
          error: 'Provide a Patient Invitation Code or Patient Email/Username.',
        });
      }

      let patient = null;
      if (code) {
        patient = await getOne(
          `SELECT u.id, u.name, u.email
           FROM patients p
           JOIN users u ON u.id = p.id
           WHERE UPPER(p.invitation_code) = UPPER($1)`,
          [code]
        );
      } else {
        patient = await getOne(
          "SELECT id, name, email FROM users WHERE role = 'patient' AND (LOWER(email) = $1 OR LOWER(username) = $2)",
          [ident, ident]
        );
      }

      if (!patient) {
        return res.status(404).json({
          error: 'No matching patient found for that invitation code or identifier.',
        });
      }

      const meta = ASSIGNMENT_TABLES[req.user.role];
      const existing = await getOne(
        `SELECT id, status FROM ${meta.table} WHERE patient_id = $1 AND ${meta.col} = $2`,
        [patient.id, req.user.id]
      );

      if (existing && existing.status === 'approved') {
        return res.json({
          message: `You are already approved to access ${patient.name}.`,
          status: 'approved',
        });
      }

      if (req.user.role === 'family_member') {
        const fm = await getOne(
          'SELECT relationship_with_patient FROM family_members WHERE id = $1',
          [req.user.id]
        );
        await query(
          `INSERT INTO patient_family_assignments (patient_id, family_member_id, relationship, status, requested_by)
           VALUES ($1, $2, $3, 'pending', 'family_member')
           ON CONFLICT (patient_id, family_member_id) DO UPDATE SET status = 'pending', requested_by = 'family_member'`,
          [patient.id, req.user.id, fm?.relationship_with_patient || 'Family Member']
        );
      } else {
        await query(
          `INSERT INTO ${meta.table} (patient_id, ${meta.col}, status, requested_by)
           VALUES ($1, $2, 'pending', $3)
           ON CONFLICT (patient_id, ${meta.col}) DO UPDATE SET status = 'pending', requested_by = EXCLUDED.requested_by`,
          [patient.id, req.user.id, req.user.role]
        );
      }

      const notif = await createNotification({
        recipientUserId: patient.id,
        patientId: patient.id,
        type: 'link_request',
        referenceId: req.user.id,
        title: `Access Request: ${req.user.name}`,
        body: `${req.user.name} (${req.user.role.replace('_', ' ')}) requested access to your GazeVoice profile. Approve in Profile.`,
      });

      const io = req.app.get('io');
      if (io) {
        io.to(`user:${patient.id}`).emit('notification:new', notif);
        io.to(`user:${patient.id}`).emit('link:requested', notif);
      }

      return res.status(201).json({
        status: 'pending',
        message: `Access request sent to ${patient.name}. Patient approval is required before patient data becomes visible.`,
      });
    } catch (err) {
      console.error('Link request error:', err);
      return res.status(500).json({ error: 'Failed to submit link request.' });
    }
  }
);

// Patient approves a pending link request
router.patch(
  '/:roleType/:assignmentId/approve',
  authenticateToken,
  requireRole('patient'),
  async (req, res) => {
    try {
      const { roleType, assignmentId } = req.params;
      const meta = ASSIGNMENT_TABLES[roleType];
      if (!meta) {
        return res.status(400).json({ error: 'Invalid role type.' });
      }

      const row = await getOne(
        `SELECT * FROM ${meta.table} WHERE id = $1 AND patient_id = $2`,
        [Number(assignmentId), req.user.id]
      );
      if (!row) {
        return res.status(404).json({ error: 'Link request not found.' });
      }

      const nowIso = new Date().toISOString();
      await query(`UPDATE ${meta.table} SET status = 'approved', approved_at = $1 WHERE id = $2`, [
        nowIso,
        Number(assignmentId),
      ]);

      const contactUserId = row[meta.col];
      const notif = await createNotification({
        recipientUserId: contactUserId,
        patientId: req.user.id,
        type: 'link_request',
        title: 'Access Approved by Patient',
        body: `${req.user.name} approved your connection. You can now view updates in your dashboard.`,
      });

      const io = req.app.get('io');
      if (io) {
        io.to(`user:${contactUserId}`).emit('notification:new', notif);
        io.to(`user:${contactUserId}`).emit('link:updated', {
          status: 'approved',
          patientId: req.user.id,
        });
      }

      return res.json({ status: 'approved', assignmentId: Number(assignmentId) });
    } catch (err) {
      console.error('Approve link error:', err);
      return res.status(500).json({ error: 'Failed to approve link.' });
    }
  }
);

// Patient revokes or declines a link
router.patch(
  '/:roleType/:assignmentId/revoke',
  authenticateToken,
  requireRole('patient'),
  async (req, res) => {
    try {
      const { roleType, assignmentId } = req.params;
      const meta = ASSIGNMENT_TABLES[roleType];
      if (!meta) {
        return res.status(400).json({ error: 'Invalid role type.' });
      }

      const row = await getOne(
        `SELECT * FROM ${meta.table} WHERE id = $1 AND patient_id = $2`,
        [Number(assignmentId), req.user.id]
      );
      if (!row) {
        return res.status(404).json({ error: 'Assignment not found.' });
      }

      await query(`UPDATE ${meta.table} SET status = 'revoked' WHERE id = $1`, [
        Number(assignmentId),
      ]);

      const contactUserId = row[meta.col];
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${contactUserId}`).emit('link:updated', {
          status: 'revoked',
          patientId: req.user.id,
        });
      }

      return res.json({ status: 'revoked', assignmentId: Number(assignmentId) });
    } catch (err) {
      console.error('Revoke link error:', err);
      return res.status(500).json({ error: 'Failed to revoke link.' });
    }
  }
);

// Non-patient views their own pending/approved link requests
router.get(
  '/my-requests',
  authenticateToken,
  requireRole('doctor', 'caregiver', 'family_member'),
  async (req, res) => {
    try {
      const meta = ASSIGNMENT_TABLES[req.user.role];
      const rows = await getAll(
        `SELECT a.id, a.patient_id, a.status, a.created_at, a.approved_at,
                u.name AS patient_name, p.room_number
         FROM ${meta.table} a
         JOIN users u ON u.id = a.patient_id
         LEFT JOIN patients p ON p.id = a.patient_id
         WHERE a.${meta.col} = $1 AND a.status != 'revoked'
         ORDER BY a.id DESC`,
        [req.user.id]
      );
      return res.json({ requests: rows });
    } catch (err) {
      console.error('Get my-requests error:', err);
      return res.status(500).json({ error: 'Failed to load link requests.' });
    }
  }
);

module.exports = router;
