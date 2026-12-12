const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getOne, getAll, query, withTransaction, generateInviteCode } = require('../db');
const config = require('../config');
const { authenticateToken } = require('../middleware/auth');
const { createNotification } = require('../utils/authorization');

const router = express.Router();

const ALLOWED_ROLES = ['patient', 'caregiver', 'doctor', 'family_member'];

function issueToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email },
    config.jwtSecret,
    { expiresIn: '7d' }
  );
}

async function hydrateUserProfile(user) {
  if (!user) return null;
  const base = {
    id: user.id,
    name: user.name,
    username: user.username || '',
    email: user.email,
    role: user.role,
    phone: user.phone || '',
    specialty: user.specialty || '',
    created_at: user.created_at,
  };

  if (user.role === 'doctor') {
    base.doctorProfile = await getOne('SELECT * FROM doctors WHERE id = $1', [user.id]);
  } else if (user.role === 'family_member') {
    base.familyProfile = await getOne('SELECT * FROM family_members WHERE id = $1', [user.id]);
  } else if (user.role === 'caregiver') {
    base.caregiverProfile = await getOne('SELECT * FROM caregivers WHERE id = $1', [user.id]);
  } else if (user.role === 'patient') {
    base.patientProfile = await getOne('SELECT * FROM patients WHERE id = $1', [user.id]);
  }

  return base;
}

router.post('/register', async (req, res) => {
  try {
    const {
      name,
      username,
      email,
      password,
      confirmPassword,
      role = 'patient',
      phone = '',
      specialty = '',
      roomNumber = 'Care Unit 101',
      conditionSummary = 'Assistive Eye-Gaze Communication User',
      assignedCaregiverId = null,
      medicalRegistrationNumber = '',
      hospitalClinicName = '',
      relationshipWithPatient = '',
      patientInviteCode = '',
    } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Full name, email, and password are required.' });
    }
    if (!ALLOWED_ROLES.includes(role)) {
      return res.status(400).json({ error: 'Invalid user role.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }
    if (confirmPassword !== undefined && password !== confirmPassword) {
      return res.status(400).json({ error: 'Password and confirm password do not match.' });
    }

    if (role === 'doctor') {
      if (!String(medicalRegistrationNumber).trim() || !String(hospitalClinicName).trim()) {
        return res.status(400).json({
          error: 'Medical registration number and hospital/clinic name are required for doctors.',
        });
      }
    }

    if (role === 'family_member' && !String(relationshipWithPatient).trim()) {
      return res.status(400).json({
        error: 'Relationship with patient is required for family members.',
      });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const normalizedUsername = username
      ? String(username).trim().toLowerCase()
      : normalizedEmail.split('@')[0] + '_' + crypto.randomBytes(2).toString('hex');

    const existingEmail = await getOne('SELECT id FROM users WHERE LOWER(email) = $1', [
      normalizedEmail,
    ]);
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingUsername = await getOne('SELECT id FROM users WHERE LOWER(username) = $1', [
      normalizedUsername,
    ]);
    if (existingUsername) {
      return res.status(409).json({ error: 'This username is already taken.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);

    const { userId, pendingInvitePatientId } = await withTransaction(async (client) => {
      const userIns = await client.query(
        `INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id`,
        [
          String(name).trim(),
          normalizedUsername,
          normalizedEmail,
          passwordHash,
          role,
          String(phone).trim(),
          String(specialty).trim(),
        ]
      );
      const newUserId = userIns.rows[0].id;

      if (role === 'patient') {
        const inviteCode = generateInviteCode('GV');
        await client.query(
          `INSERT INTO patients (id, condition_summary, room_number, invitation_code)
           VALUES ($1, $2, $3, $4)`,
          [newUserId, conditionSummary, roomNumber, inviteCode]
        );
        await client.query('INSERT INTO patient_settings (patient_id) VALUES ($1)', [newUserId]);

        if (assignedCaregiverId) {
          const cgRes = await client.query('SELECT id FROM caregivers WHERE id = $1', [
            Number(assignedCaregiverId),
          ]);
          if (cgRes.rows[0]) {
            await client.query(
              `INSERT INTO patient_caregiver_assignments
               (patient_id, caregiver_id, status, requested_by, approved_at)
               VALUES ($1, $2, 'approved', 'patient', $3)
               ON CONFLICT (patient_id, caregiver_id) DO NOTHING`,
              [newUserId, cgRes.rows[0].id, new Date().toISOString()]
            );
          }
        }
      } else if (role === 'caregiver') {
        await client.query('INSERT INTO caregivers (id, specialty) VALUES ($1, $2)', [
          newUserId,
          String(specialty).trim() || 'Assistive Caregiver',
        ]);
      } else if (role === 'doctor') {
        await client.query(
          `INSERT INTO doctors (id, medical_registration_number, hospital_clinic_name, specialty)
           VALUES ($1, $2, $3, $4)`,
          [
            newUserId,
            String(medicalRegistrationNumber).trim(),
            String(hospitalClinicName).trim(),
            String(specialty).trim() || 'Physician',
          ]
        );
      } else if (role === 'family_member') {
        await client.query(
          'INSERT INTO family_members (id, relationship_with_patient) VALUES ($1, $2)',
          [newUserId, String(relationshipWithPatient).trim()]
        );
      }

      let targetPatientId = null;
      if (role !== 'patient' && String(patientInviteCode).trim()) {
        const patRes = await client.query(
          'SELECT id FROM patients WHERE UPPER(invitation_code) = UPPER($1)',
          [String(patientInviteCode).trim()]
        );
        const patient = patRes.rows[0];
        if (patient) {
          targetPatientId = patient.id;
          if (role === 'doctor') {
            await client.query(
              `INSERT INTO patient_doctor_assignments (patient_id, doctor_id, status, requested_by)
               VALUES ($1, $2, 'pending', 'doctor')
               ON CONFLICT (patient_id, doctor_id) DO NOTHING`,
              [patient.id, newUserId]
            );
          } else if (role === 'caregiver') {
            await client.query(
              `INSERT INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by)
               VALUES ($1, $2, 'pending', 'caregiver')
               ON CONFLICT (patient_id, caregiver_id) DO NOTHING`,
              [patient.id, newUserId]
            );
          } else if (role === 'family_member') {
            await client.query(
              `INSERT INTO patient_family_assignments (patient_id, family_member_id, relationship, status, requested_by)
               VALUES ($1, $2, $3, 'pending', 'family_member')
               ON CONFLICT (patient_id, family_member_id) DO NOTHING`,
              [patient.id, newUserId, String(relationshipWithPatient).trim()]
            );
          }
        }
      }

      return { userId: newUserId, pendingInvitePatientId: targetPatientId };
    });

    if (pendingInvitePatientId) {
      const notif = await createNotification({
        recipientUserId: pendingInvitePatientId,
        patientId: pendingInvitePatientId,
        type: 'link_request',
        referenceId: userId,
        title: `New ${role.replace('_', ' ')} link request`,
        body: `${String(name).trim()} requested access to your GazeVoice care profile. Approve or decline in your Profile.`,
      });
      const io = req.app.get('io');
      if (io) {
        io.to(`user:${pendingInvitePatientId}`).emit('notification:new', notif);
      }
    }

    const user = await getOne('SELECT * FROM users WHERE id = $1', [userId]);
    const token = issueToken(user);

    return res.status(201).json({
      token,
      user: await hydrateUserProfile(user),
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    const { identifier, email, password, role } = req.body || {};
    const loginId = String(identifier || email || '').trim().toLowerCase();

    if (!loginId || !password) {
      return res.status(400).json({ error: 'Email or username and password are required.' });
    }

    const user = await getOne(
      'SELECT * FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2',
      [loginId, loginId]
    );

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({
        error: 'Invalid credentials. Please check your email/username and password.',
      });
    }

    if (role && user.role !== role) {
      return res.status(403).json({
        error: `This account is registered as ${user.role.replace('_', ' ')}. Please switch to that role tab.`,
      });
    }

    const token = issueToken(user);
    return res.json({
      token,
      user: await hydrateUserProfile(user),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed.' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const { identifier } = req.body || {};
    const loginId = String(identifier || '').trim().toLowerCase();
    if (!loginId) {
      return res.status(400).json({ error: 'Please enter your email or username.' });
    }

    const user = await getOne(
      'SELECT id, email, name FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2',
      [loginId, loginId]
    );

    if (!user) {
      return res.status(404).json({ error: 'No matching account found for that email or username.' });
    }

    const rawCode = String(crypto.randomInt(100000, 999999));
    const codeHash = bcrypt.hashSync(rawCode, 8);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

    await query('UPDATE password_reset_tokens SET used = 1 WHERE user_id = $1', [user.id]);
    await query(
      'INSERT INTO password_reset_tokens (user_id, reset_code_hash, expires_at) VALUES ($1, $2, $3)',
      [user.id, codeHash, expiresAt]
    );

    return res.json({
      message: '6-digit verification code generated (expires in 15 minutes).',
      localResetCode: rawCode,
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    return res.status(500).json({ error: 'Failed to generate reset code.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const { identifier, code, newPassword, confirmPassword } = req.body || {};
    const loginId = String(identifier || '').trim().toLowerCase();
    if (!loginId || !code || !newPassword) {
      return res.status(400).json({ error: 'Identifier, reset code, and new password are required.' });
    }
    if (String(newPassword).length < 6) {
      return res.status(400).json({ error: 'New password must be at least 6 characters.' });
    }
    if (confirmPassword !== undefined && newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Passwords do not match.' });
    }

    const user = await getOne(
      'SELECT id FROM users WHERE LOWER(email) = $1 OR LOWER(username) = $2',
      [loginId, loginId]
    );
    if (!user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    const tokenRow = await getOne(
      `SELECT * FROM password_reset_tokens
       WHERE user_id = $1 AND used = 0
       ORDER BY id DESC LIMIT 1`,
      [user.id]
    );

    if (!tokenRow || new Date(tokenRow.expires_at) < new Date()) {
      return res.status(400).json({ error: 'Reset code is invalid or expired.' });
    }

    if (!bcrypt.compareSync(String(code).trim(), tokenRow.reset_code_hash)) {
      return res.status(400).json({ error: 'Incorrect reset code.' });
    }

    const newHash = bcrypt.hashSync(newPassword, 10);
    await withTransaction(async (client) => {
      await client.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, user.id]);
      await client.query('UPDATE password_reset_tokens SET used = 1 WHERE id = $1', [tokenRow.id]);
    });

    return res.json({ message: 'Password updated successfully. You can now sign in.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

router.get('/me', authenticateToken, async (req, res) => {
  try {
    return res.json({ user: await hydrateUserProfile(req.user) });
  } catch (err) {
    console.error('Get me error:', err);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.get('/caregivers', async (req, res) => {
  try {
    const caregivers = await getAll(
      "SELECT id, name, email, phone, specialty FROM users WHERE role = 'caregiver' ORDER BY id ASC"
    );
    return res.json({ caregivers });
  } catch (err) {
    console.error('Get caregivers error:', err);
    return res.status(500).json({ error: 'Failed to load caregivers.' });
  }
});

module.exports = router;
