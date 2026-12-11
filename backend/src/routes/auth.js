const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const { generateInviteCode } = require('../db');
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

function hydrateUserProfile(user) {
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
    base.doctorProfile = db.prepare('SELECT * FROM doctors WHERE id = ?').get(user.id) || null;
  } else if (user.role === 'family_member') {
    base.familyProfile =
      db.prepare('SELECT * FROM family_members WHERE id = ?').get(user.id) || null;
  } else if (user.role === 'caregiver') {
    base.caregiverProfile =
      db.prepare('SELECT * FROM caregivers WHERE id = ?').get(user.id) || null;
  } else if (user.role === 'patient') {
    base.patientProfile = db.prepare('SELECT * FROM patients WHERE id = ?').get(user.id) || null;
  }

  return base;
}

router.post('/register', (req, res) => {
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

    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existingEmail) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const existingUsername = db
      .prepare('SELECT id FROM users WHERE username = ?')
      .get(normalizedUsername);
    if (existingUsername) {
      return res.status(409).json({ error: 'This username is already taken.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = db
      .prepare(
        `INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(name).trim(),
        normalizedUsername,
        normalizedEmail,
        passwordHash,
        role,
        String(phone).trim(),
        String(specialty).trim()
      );

    const userId = Number(result.lastInsertRowid);

    if (role === 'patient') {
      const inviteCode = generateInviteCode('GV');
      db.prepare(
        `INSERT INTO patients (id, condition_summary, room_number, invitation_code)
         VALUES (?, ?, ?, ?)`
      ).run(userId, conditionSummary, roomNumber, inviteCode);

      db.prepare('INSERT INTO patient_settings (patient_id) VALUES (?)').run(userId);

      // Patient-selected caregiver during signup is approved by the patient immediately
      if (assignedCaregiverId) {
        const cg = db.prepare('SELECT id FROM caregivers WHERE id = ?').get(Number(assignedCaregiverId));
        if (cg) {
          db.prepare(
            `INSERT OR IGNORE INTO patient_caregiver_assignments
             (patient_id, caregiver_id, status, requested_by, approved_at)
             VALUES (?, ?, 'approved', 'patient', ?)`
          ).run(userId, cg.id, new Date().toISOString());
        }
      }
    } else if (role === 'caregiver') {
      db.prepare('INSERT INTO caregivers (id, specialty) VALUES (?, ?)').run(
        userId,
        String(specialty).trim() || 'Assistive Caregiver'
      );
    } else if (role === 'doctor') {
      db.prepare(
        `INSERT INTO doctors (id, medical_registration_number, hospital_clinic_name, specialty)
         VALUES (?, ?, ?, ?)`
      ).run(
        userId,
        String(medicalRegistrationNumber).trim(),
        String(hospitalClinicName).trim(),
        String(specialty).trim() || 'Physician'
      );
    } else if (role === 'family_member') {
      db.prepare(
        'INSERT INTO family_members (id, relationship_with_patient) VALUES (?, ?)'
      ).run(userId, String(relationshipWithPatient).trim());
    }

    // If an invitation code was provided during non-patient registration, create a PENDING request awaiting patient approval
    if (role !== 'patient' && String(patientInviteCode).trim()) {
      const patient = db
        .prepare('SELECT id FROM patients WHERE UPPER(invitation_code) = UPPER(?)')
        .get(String(patientInviteCode).trim());

      if (patient) {
        if (role === 'doctor') {
          db.prepare(
            `INSERT OR IGNORE INTO patient_doctor_assignments (patient_id, doctor_id, status, requested_by)
             VALUES (?, ?, 'pending', 'doctor')`
          ).run(patient.id, userId);
        } else if (role === 'caregiver') {
          db.prepare(
            `INSERT OR IGNORE INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by)
             VALUES (?, ?, 'pending', 'caregiver')`
          ).run(patient.id, userId);
        } else if (role === 'family_member') {
          db.prepare(
            `INSERT OR IGNORE INTO patient_family_assignments (patient_id, family_member_id, relationship, status, requested_by)
             VALUES (?, ?, ?, 'pending', 'family_member')`
          ).run(patient.id, userId, String(relationshipWithPatient).trim());
        }

        const notif = createNotification({
          recipientUserId: patient.id,
          patientId: patient.id,
          type: 'link_request',
          referenceId: userId,
          title: `New ${role.replace('_', ' ')} link request`,
          body: `${String(name).trim()} requested access to your GazeVoice care profile. Approve or decline in your Profile.`,
        });
        const io = req.app.get('io');
        if (io) {
          io.to(`user:${patient.id}`).emit('notification:new', notif);
        }
      }
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    const token = issueToken(user);

    return res.status(201).json({
      token,
      user: hydrateUserProfile(user),
    });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to create account.' });
  }
});

router.post('/login', (req, res) => {
  try {
    const { identifier, email, password, role } = req.body || {};
    const loginId = String(identifier || email || '').trim().toLowerCase();

    if (!loginId || !password) {
      return res.status(400).json({ error: 'Email or username and password are required.' });
    }

    const user = db
      .prepare('SELECT * FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?')
      .get(loginId, loginId);

    if (!user || !bcrypt.compareSync(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid credentials. Please check your email/username and password.' });
    }

    if (role && user.role !== role) {
      return res.status(403).json({
        error: `This account is registered as ${user.role.replace('_', ' ')}. Please switch to that role tab.`,
      });
    }

    const token = issueToken(user);
    return res.json({
      token,
      user: hydrateUserProfile(user),
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Login failed.' });
  }
});

router.post('/forgot-password', (req, res) => {
  const { identifier } = req.body || {};
  const loginId = String(identifier || '').trim().toLowerCase();
  if (!loginId) {
    return res.status(400).json({ error: 'Please enter your email or username.' });
  }

  const user = db
    .prepare('SELECT id, email, name FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?')
    .get(loginId, loginId);

  if (!user) {
    return res.status(404).json({ error: 'No matching account found for that email or username.' });
  }

  const rawCode = String(crypto.randomInt(100000, 999999));
  const codeHash = bcrypt.hashSync(rawCode, 8);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE user_id = ?').run(user.id);
  db.prepare(
    'INSERT INTO password_reset_tokens (user_id, reset_code_hash, expires_at) VALUES (?, ?, ?)'
  ).run(user.id, codeHash, expiresAt);

  return res.json({
    message: '6-digit verification code generated (expires in 15 minutes).',
    // Displayed locally because no external SMTP mail server is configured in local prototype mode
    localResetCode: rawCode,
  });
});

router.post('/reset-password', (req, res) => {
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

  const user = db
    .prepare('SELECT id FROM users WHERE LOWER(email) = ? OR LOWER(username) = ?')
    .get(loginId, loginId);
  if (!user) {
    return res.status(404).json({ error: 'Account not found.' });
  }

  const tokenRow = db
    .prepare(
      `SELECT * FROM password_reset_tokens
       WHERE user_id = ? AND used = 0
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id);

  if (!tokenRow || new Date(tokenRow.expires_at) < new Date()) {
    return res.status(400).json({ error: 'Reset code is invalid or expired.' });
  }

  if (!bcrypt.compareSync(String(code).trim(), tokenRow.reset_code_hash)) {
    return res.status(400).json({ error: 'Incorrect reset code.' });
  }

  const newHash = bcrypt.hashSync(newPassword, 10);
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(newHash, user.id);
  db.prepare('UPDATE password_reset_tokens SET used = 1 WHERE id = ?').run(tokenRow.id);

  return res.json({ message: 'Password updated successfully. You can now sign in.' });
});

router.get('/me', authenticateToken, (req, res) => {
  return res.json({ user: hydrateUserProfile(req.user) });
});

router.get('/caregivers', (req, res) => {
  const caregivers = db
    .prepare("SELECT id, name, email, phone, specialty FROM users WHERE role = 'caregiver' ORDER BY id ASC")
    .all();
  return res.json({ caregivers });
});

module.exports = router;
