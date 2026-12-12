const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { pool, query, getOne, getAll, withTransaction } = require('./postgres');
const { PG_SCHEMA_SQL } = require('./schema');

function generateInviteCode(prefix = 'GV') {
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${token}`;
}

async function initDatabase() {
  await pool.query(PG_SCHEMA_SQL);
  await pool.query(`
    ALTER TABLE patient_settings
      ADD COLUMN IF NOT EXISTS learned_baseline_ear DOUBLE PRECISION NOT NULL DEFAULT 0.29,
      ADD COLUMN IF NOT EXISTS learned_blink_samples INTEGER NOT NULL DEFAULT 0;
  `);
  await seedDatabaseIfEmpty();
}

async function seedDatabaseIfEmpty() {
  const existing = await getOne('SELECT COUNT(*)::int AS count FROM users');
  if (existing && existing.count > 0) {
    return;
  }

  const hashPatient = bcrypt.hashSync('Patient@123', 10);
  const hashCaregiver = bcrypt.hashSync('Caregiver@123', 10);
  const hashDoctor = bcrypt.hashSync('Doctor@123', 10);
  const hashFamily = bcrypt.hashSync('Family@123', 10);

  await withTransaction(async (client) => {
    const cgRes = await client.query(
      `INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
       VALUES ($1, $2, $3, $4, 'caregiver', $5, $6) RETURNING id`,
      ['Dr. Elena Vance', 'elena.care', 'caregiver@gazevoice.ai', hashCaregiver, '+1 (555) 234-8890', 'Neurology & Critical Care Nursing']
    );
    const caregiverId = cgRes.rows[0].id;
    await client.query('INSERT INTO caregivers (id, specialty, shift_unit) VALUES ($1, $2, $3)', [
      caregiverId,
      'Neurology & Critical Care Nursing',
      'Neuro Care Suite',
    ]);

    const docRes = await client.query(
      `INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
       VALUES ($1, $2, $3, $4, 'doctor', $5, $6) RETURNING id`,
      ['Dr. Marcus Sterling', 'dr.sterling', 'doctor@gazevoice.ai', hashDoctor, '+1 (555) 709-3312', 'Neurorehabilitation & ALS Care']
    );
    const doctorId = docRes.rows[0].id;
    await client.query(
      `INSERT INTO doctors (id, medical_registration_number, hospital_clinic_name, specialty)
       VALUES ($1, $2, $3, $4)`,
      [doctorId, 'MED-2026-4419', 'Metro Neuro Care Center', 'Neurorehabilitation & ALS Care']
    );

    const famRes = await client.query(
      `INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
       VALUES ($1, $2, $3, $4, 'family_member', $5, '') RETURNING id`,
      ['Daniel Lin', 'daniel.lin', 'family@gazevoice.ai', hashFamily, '+1 (555) 891-9012']
    );
    const familyId = famRes.rows[0].id;
    await client.query('INSERT INTO family_members (id, relationship_with_patient) VALUES ($1, $2)', [
      familyId,
      'Spouse',
    ]);

    const p1Res = await client.query(
      `INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
       VALUES ($1, $2, $3, $4, 'patient', $5, '') RETURNING id`,
      ['Maya Lin', 'maya.lin', 'patient@gazevoice.ai', hashPatient, '+1 (555) 891-4421']
    );
    const patient1Id = p1Res.rows[0].id;
    await client.query(
      `INSERT INTO patients (
        id, condition_summary, room_number, emergency_contact_name,
        emergency_contact_phone, preferred_language, invitation_code, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        patient1Id,
        'Post-Stroke Motor Recovery (Assistive Prototype User)',
        'Neuro Care Suite 3B',
        'Daniel Lin (Spouse)',
        '+1 (555) 891-9012',
        'en-US',
        'GV-MAYA26',
        'Prefers 2.0s gaze dwell and 500ms intentional blink confirmation.',
      ]
    );
    await client.query('INSERT INTO patient_settings (patient_id) VALUES ($1)', [patient1Id]);

    const nowIso = new Date().toISOString();
    await client.query(
      `INSERT INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by, approved_at)
       VALUES ($1, $2, 'approved', 'patient', $3)`,
      [patient1Id, caregiverId, nowIso]
    );
    await client.query(
      `INSERT INTO patient_doctor_assignments (patient_id, doctor_id, status, requested_by, approved_at)
       VALUES ($1, $2, 'approved', 'patient', $3)`,
      [patient1Id, doctorId, nowIso]
    );
    await client.query(
      `INSERT INTO patient_family_assignments (patient_id, family_member_id, relationship, status, requested_by, approved_at)
       VALUES ($1, $2, 'Spouse', 'approved', 'patient', $3)`,
      [patient1Id, familyId, nowIso]
    );
  });
}

module.exports = {
  pool,
  query,
  getOne,
  getAll,
  withTransaction,
  initDatabase,
  generateInviteCode,
};
