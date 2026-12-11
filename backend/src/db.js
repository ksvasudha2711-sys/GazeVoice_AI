const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const bcrypt = require('bcryptjs');
const config = require('./config');

const dbDir = path.dirname(config.dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new DatabaseSync(config.dbPath);
db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

function generateInviteCode(prefix = 'GV') {
  const token = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${token}`;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('patient', 'caregiver', 'doctor', 'family_member')),
      phone TEXT DEFAULT '',
      specialty TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS patients (
      id INTEGER PRIMARY KEY,
      condition_summary TEXT DEFAULT 'Assistive Eye-Gaze Communication User',
      room_number TEXT DEFAULT 'Suite 204',
      emergency_contact_name TEXT DEFAULT 'Family Care Contact',
      emergency_contact_phone TEXT DEFAULT '+1-555-0199',
      preferred_language TEXT DEFAULT 'en-US',
      invitation_code TEXT UNIQUE,
      notes TEXT DEFAULT 'Uses GazeVoice AI browser eye-tracking and intentional blink selection.',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS caregivers (
      id INTEGER PRIMARY KEY,
      specialty TEXT DEFAULT 'Critical Care & Assistive Support',
      shift_unit TEXT DEFAULT 'Unit A',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id INTEGER PRIMARY KEY,
      medical_registration_number TEXT NOT NULL,
      hospital_clinic_name TEXT NOT NULL,
      specialty TEXT DEFAULT 'Neurology & Rehabilitation',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS family_members (
      id INTEGER PRIMARY KEY,
      relationship_with_patient TEXT NOT NULL DEFAULT 'Family Member',
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patient_caregiver_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      caregiver_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'revoked')),
      requested_by TEXT NOT NULL DEFAULT 'patient',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT,
      UNIQUE(patient_id, caregiver_id),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (caregiver_id) REFERENCES caregivers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patient_doctor_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'revoked')),
      requested_by TEXT NOT NULL DEFAULT 'doctor',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT,
      UNIQUE(patient_id, doctor_id),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patient_family_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      family_member_id INTEGER NOT NULL,
      relationship TEXT DEFAULT 'Family Member',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'revoked')),
      requested_by TEXT NOT NULL DEFAULT 'family_member',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      approved_at TEXT,
      UNIQUE(patient_id, family_member_id),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (family_member_id) REFERENCES family_members(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS patient_settings (
      patient_id INTEGER PRIMARY KEY,
      text_scale TEXT NOT NULL DEFAULT 'large',
      high_contrast INTEGER NOT NULL DEFAULT 0,
      gaze_dwell_ms INTEGER NOT NULL DEFAULT 2000,
      blink_threshold_ms INTEGER NOT NULL DEFAULT 500,
      speech_rate REAL NOT NULL DEFAULT 1.0,
      speech_voice TEXT DEFAULT '',
      sound_feedback INTEGER NOT NULL DEFAULT 1,
      privacy_local_only INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS communication_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'phrase',
      input_method TEXT NOT NULL DEFAULT 'eye_gaze',
      spoken INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'sent' CHECK(status IN ('sent', 'pending', 'acknowledged', 'resolved')),
      responded_by INTEGER,
      caregiver_response TEXT DEFAULT '',
      responded_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (responded_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS message_responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_id INTEGER,
      patient_id INTEGER NOT NULL,
      responder_id INTEGER NOT NULL,
      responder_role TEXT NOT NULL,
      response_text TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'acknowledged',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (message_id) REFERENCES communication_messages(id) ON DELETE CASCADE,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (responder_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS emergency_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      caregiver_id INTEGER,
      category TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'critical' CHECK(severity IN ('critical', 'high', 'moderate')),
      notes TEXT DEFAULT '',
      confirmation_method TEXT NOT NULL DEFAULT 'intentional_blink',
      delivery_status TEXT NOT NULL DEFAULT 'delivered_server' CHECK(delivery_status IN ('delivered_server', 'delivered_realtime', 'acknowledged', 'resolved')),
      caregiver_response TEXT DEFAULT '',
      acknowledged_by INTEGER,
      acknowledged_at TEXT,
      resolved_by INTEGER,
      resolved_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (caregiver_id) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (acknowledged_by) REFERENCES users(id) ON DELETE SET NULL,
      FOREIGN KEY (resolved_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      recipient_user_id INTEGER NOT NULL,
      patient_id INTEGER,
      type TEXT NOT NULL CHECK(type IN (
        'communication', 'emergency', 'response', 'link_request',
        'emergency_gesture', 'crying_detection', 'patient_visibility', 'care_reminder'
      )),
      reference_id INTEGER,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS emergency_gesture_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      gesture_type TEXT NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.0,
      blink_pattern TEXT DEFAULT '',
      alert_id INTEGER,
      delivery_status TEXT NOT NULL DEFAULT 'delivered_server',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (alert_id) REFERENCES emergency_alerts(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS crying_detection_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      confidence REAL NOT NULL DEFAULT 0.0,
      cues_json TEXT DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'detected' CHECK(status IN ('detected', 'acknowledged', 'resolved')),
      acknowledged_by INTEGER,
      acknowledged_at TEXT,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (acknowledged_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS patient_visibility_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('not_visible', 'visible_restored', 'camera_disconnected', 'permission_denied')),
      grace_sec INTEGER NOT NULL DEFAULT 8,
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'acknowledged', 'resolved')),
      duration_sec INTEGER DEFAULT 0,
      restored_at TEXT,
      acknowledged_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (acknowledged_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS behaviour_activity_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      action_type TEXT NOT NULL,
      label TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'phrase',
      hour_of_day INTEGER NOT NULL DEFAULT 12,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS medical_records (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      created_by INTEGER,
      record_type TEXT NOT NULL DEFAULT 'clinical_note',
      title TEXT NOT NULL,
      summary TEXT NOT NULL,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS medication_reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      created_by INTEGER,
      medication_name TEXT NOT NULL,
      dosage TEXT NOT NULL,
      schedule_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'upcoming' CHECK(status IN ('upcoming', 'due', 'taken', 'skipped')),
      last_reminded_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER,
      created_by INTEGER,
      title TEXT NOT NULL,
      appointment_time TEXT NOT NULL,
      location TEXT DEFAULT 'Neuro Care Suite / Telehealth',
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'completed', 'cancelled')),
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES doctors(id) ON DELETE SET NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS doctor_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id INTEGER NOT NULL,
      doctor_id INTEGER NOT NULL,
      date_from TEXT NOT NULL,
      date_to TEXT NOT NULL,
      summary_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE,
      FOREIGN KEY (doctor_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      reset_code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
}

function seedDatabase() {
  const existingUsers = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (existingUsers.count > 0) {
    return;
  }

  const hashPatient = bcrypt.hashSync('Patient@123', 10);
  const hashCaregiver = bcrypt.hashSync('Caregiver@123', 10);
  const hashDoctor = bcrypt.hashSync('Doctor@123', 10);
  const hashFamily = bcrypt.hashSync('Family@123', 10);

  const insertUser = db.prepare(`
    INSERT INTO users (name, username, email, password_hash, role, phone, specialty)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  // 1. Caregiver
  const cgRes = insertUser.run(
    'Dr. Elena Vance',
    'elena.care',
    'caregiver@gazevoice.ai',
    hashCaregiver,
    'caregiver',
    '+1 (555) 234-8890',
    'Neurology & Critical Care Nursing'
  );
  const caregiverId = Number(cgRes.lastInsertRowid);
  db.prepare('INSERT INTO caregivers (id, specialty, shift_unit) VALUES (?, ?, ?)').run(
    caregiverId,
    'Neurology & Critical Care Nursing',
    'Neuro Care Suite'
  );

  // 2. Doctor
  const docRes = insertUser.run(
    'Dr. Marcus Sterling',
    'dr.sterling',
    'doctor@gazevoice.ai',
    hashDoctor,
    'doctor',
    '+1 (555) 709-3312',
    'Neurorehabilitation & ALS Care'
  );
  const doctorId = Number(docRes.lastInsertRowid);
  db.prepare(
    'INSERT INTO doctors (id, medical_registration_number, hospital_clinic_name, specialty) VALUES (?, ?, ?, ?)'
  ).run(doctorId, 'MED-2026-4419', 'Metro Neuro Care Center', 'Neurorehabilitation & ALS Care');

  // 3. Family Member
  const famRes = insertUser.run(
    'Daniel Lin',
    'daniel.lin',
    'family@gazevoice.ai',
    hashFamily,
    'family_member',
    '+1 (555) 891-9012',
    ''
  );
  const familyId = Number(famRes.lastInsertRowid);
  db.prepare('INSERT INTO family_members (id, relationship_with_patient) VALUES (?, ?)').run(
    familyId,
    'Spouse'
  );

  // 4. Patient 1 (Maya Lin)
  const p1Res = insertUser.run(
    'Maya Lin',
    'maya.lin',
    'patient@gazevoice.ai',
    hashPatient,
    'patient',
    '+1 (555) 891-4421',
    ''
  );
  const patient1Id = Number(p1Res.lastInsertRowid);
  db.prepare(
    `INSERT INTO patients (
      id, condition_summary, room_number, emergency_contact_name,
      emergency_contact_phone, preferred_language, invitation_code, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    patient1Id,
    'Post-Stroke Motor Recovery (Assistive Prototype User)',
    'Neuro Care Suite 3B',
    'Daniel Lin (Spouse)',
    '+1 (555) 891-9012',
    'en-US',
    'GV-MAYA26',
    'Prefers 2.0s gaze dwell and 500ms intentional blink confirmation.'
  );

  // 5. Patient 2 (Arthur Pendelton — linked ONLY to Caregiver to verify Doctor/Family isolation)
  const p2Res = insertUser.run(
    'Arthur Pendelton',
    'arthur.p',
    'arthur@gazevoice.ai',
    hashPatient,
    'patient',
    '+1 (555) 402-7731',
    ''
  );
  const patient2Id = Number(p2Res.lastInsertRowid);
  db.prepare(
    `INSERT INTO patients (
      id, condition_summary, room_number, emergency_contact_name,
      emergency_contact_phone, preferred_language, invitation_code, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    patient2Id,
    'ALS Stage III — Non-Verbal Assistive Communication',
    'Home Care Unit 12',
    'Claire Pendelton',
    '+1 (555) 402-9910',
    'en-US',
    'GV-ART26',
    'High-contrast interface preferred during evening hours.'
  );

  // Settings
  const insertSettings = db.prepare(`
    INSERT INTO patient_settings (
      patient_id, text_scale, high_contrast, gaze_dwell_ms,
      blink_threshold_ms, speech_rate, speech_voice, sound_feedback, privacy_local_only
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertSettings.run(patient1Id, 'large', 0, 2000, 500, 1.0, '', 1, 1);
  insertSettings.run(patient2Id, 'xl', 1, 2000, 550, 0.95, '', 1, 1);

  // Approved Assignments
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by, approved_at)
     VALUES (?, ?, 'approved', 'patient', ?)`
  ).run(patient1Id, caregiverId, nowIso);
  db.prepare(
    `INSERT INTO patient_caregiver_assignments (patient_id, caregiver_id, status, requested_by, approved_at)
     VALUES (?, ?, 'approved', 'patient', ?)`
  ).run(patient2Id, caregiverId, nowIso);

  // Doctor & Family assigned ONLY to Maya Lin (patient1Id)
  db.prepare(
    `INSERT INTO patient_doctor_assignments (patient_id, doctor_id, status, requested_by, approved_at)
     VALUES (?, ?, 'approved', 'patient', ?)`
  ).run(patient1Id, doctorId, nowIso);

  db.prepare(
    `INSERT INTO patient_family_assignments (patient_id, family_member_id, relationship, status, requested_by, approved_at)
     VALUES (?, ?, 'Spouse', 'approved', 'patient', ?)`
  ).run(patient1Id, familyId, nowIso);

  // Seed initial communication messages
  const insertComm = db.prepare(`
    INSERT INTO communication_messages (
      patient_id, message, category, input_method, spoken, status, responded_by, caregiver_response, responded_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const c1 = insertComm.run(
    patient1Id,
    'I NEED WATER',
    'essential_need',
    'eye_gaze_blink',
    1,
    'resolved',
    caregiverId,
    'Bringing fresh water to Suite 3B right away.',
    new Date(Date.now() - 2.0 * 3600 * 1000).toISOString(),
    new Date(Date.now() - 2.2 * 3600 * 1000).toISOString()
  );
  insertComm.run(
    patient1Id,
    'I AM UNCOMFORTABLE',
    'comfort',
    'eye_gaze_dwell',
    1,
    'acknowledged',
    doctorId,
    'Reviewed comfort note — adjusting evening posture schedule.',
    new Date(Date.now() - 45 * 60 * 1000).toISOString(),
    new Date(Date.now() - 50 * 60 * 1000).toISOString()
  );
  insertComm.run(
    patient1Id,
    'THANK YOU',
    'social',
    'eye_gaze_blink',
    1,
    'sent',
    null,
    '',
    null,
    new Date(Date.now() - 25 * 60 * 1000).toISOString()
  );
  insertComm.run(
    patient2Id,
    'CALL MY CAREGIVER',
    'assistance',
    'manual_fallback',
    1,
    'pending',
    null,
    '',
    null,
    new Date(Date.now() - 12 * 60 * 1000).toISOString()
  );

  // Seed message responses
  db.prepare(
    `INSERT INTO message_responses (message_id, patient_id, responder_id, responder_role, response_text, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    Number(c1.lastInsertRowid),
    patient1Id,
    caregiverId,
    'caregiver',
    'Bringing fresh water to Suite 3B right away.',
    'resolved',
    new Date(Date.now() - 2.0 * 3600 * 1000).toISOString()
  );

  // Seed emergency alerts
  const insertAlert = db.prepare(`
    INSERT INTO emergency_alerts (
      patient_id, caregiver_id, category, severity, notes,
      confirmation_method, delivery_status, caregiver_response, acknowledged_by, acknowledged_at, resolved_by, resolved_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAlert.run(
    patient1Id,
    caregiverId,
    'Severe Pain',
    'critical',
    'Triggered via intentional blink confirmation.',
    'intentional_blink',
    'resolved',
    'Pain relief protocol administered and vitals checked.',
    caregiverId,
    new Date(Date.now() - 5.9 * 3600 * 1000).toISOString(),
    caregiverId,
    new Date(Date.now() - 5.5 * 3600 * 1000).toISOString(),
    new Date(Date.now() - 6 * 3600 * 1000).toISOString()
  );

  insertAlert.run(
    patient2Id,
    caregiverId,
    'Breathing Difficulty',
    'critical',
    'Patient requested immediate airway check.',
    'manual_sos',
    'delivered_realtime',
    '',
    null,
    null,
    null,
    null,
    new Date(Date.now() - 8 * 60 * 1000).toISOString()
  );
}

initSchema();
migrateSchemaNonDestructively();
seedDatabase();
seedExtendedCareIfEmpty();

function migrateSchemaNonDestructively() {
  // 1. Add new columns to patient_settings if missing without dropping data
  const settingsCols = db.prepare('PRAGMA table_info(patient_settings)').all().map((c) => c.name);
  const newSettingCols = [
    ['silent_gesture_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['lip_movement_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['behaviour_learning_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['crying_detection_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['visibility_monitoring_enabled', 'INTEGER NOT NULL DEFAULT 1'],
    ['visibility_grace_sec', 'INTEGER NOT NULL DEFAULT 8'],
    ['crying_cooldown_sec', 'INTEGER NOT NULL DEFAULT 120'],
  ];
  for (const [col, def] of newSettingCols) {
    if (!settingsCols.includes(col)) {
      db.exec(`ALTER TABLE patient_settings ADD COLUMN ${col} ${def};`);
    }
  }

  // 2. Non-destructively upgrade notifications CHECK constraint if an existing DB has the old 4-type CHECK
  const notifTable = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'notifications'")
    .get();
  if (notifTable?.sql && !notifTable.sql.includes('emergency_gesture')) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec(`
      CREATE TABLE notifications_migrated (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        recipient_user_id INTEGER NOT NULL,
        patient_id INTEGER,
        type TEXT NOT NULL CHECK(type IN (
          'communication', 'emergency', 'response', 'link_request',
          'emergency_gesture', 'crying_detection', 'patient_visibility', 'care_reminder'
        )),
        reference_id INTEGER,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        is_read INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (recipient_user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (patient_id) REFERENCES patients(id) ON DELETE CASCADE
      );
      INSERT INTO notifications_migrated (id, recipient_user_id, patient_id, type, reference_id, title, body, is_read, created_at)
      SELECT id, recipient_user_id, patient_id, type, reference_id, title, body, is_read, created_at FROM notifications;
      DROP TABLE notifications;
      ALTER TABLE notifications_migrated RENAME TO notifications;
    `);
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

function seedExtendedCareIfEmpty() {
  const maya = db.prepare("SELECT id FROM users WHERE email = 'patient@gazevoice.ai'").get();
  const doc = db.prepare("SELECT id FROM users WHERE email = 'doctor@gazevoice.ai'").get();
  if (!maya) return;

  const medCount = db.prepare('SELECT COUNT(*) AS count FROM medication_reminders').get().count;
  if (medCount === 0) {
    db.prepare(
      `INSERT INTO medication_reminders (patient_id, created_by, medication_name, dosage, schedule_time, status)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      maya.id,
      doc ? doc.id : maya.id,
      'Riluzole (Neuroprotective Schedule)',
      '50 mg Oral / Tube',
      new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
      'upcoming'
    );
  }

  const apptCount = db.prepare('SELECT COUNT(*) AS count FROM appointments').get().count;
  if (apptCount === 0) {
    db.prepare(
      `INSERT INTO appointments (patient_id, doctor_id, created_by, title, appointment_time, location, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      maya.id,
      doc ? doc.id : null,
      doc ? doc.id : maya.id,
      'Neuro-Rehabilitation & Respiratory Review',
      new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      'Neuro Care Suite 3B / Telehealth',
      'scheduled',
      'Review eye-gaze comfort communication logs and medication tolerance.'
    );
  }

  const recCount = db.prepare('SELECT COUNT(*) AS count FROM medical_records').get().count;
  if (recCount === 0) {
    db.prepare(
      `INSERT INTO medical_records (patient_id, created_by, record_type, title, summary, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      maya.id,
      doc ? doc.id : maya.id,
      'baseline_care_plan',
      'Assistive Communication Care Plan',
      'Patient uses browser-based eye gaze and intentional blink selection. Keep physical call bell accessible.',
      new Date().toISOString()
    );
  }

  // Backfill behaviour_activity_records from existing communication_messages if empty
  const behCount = db.prepare('SELECT COUNT(*) AS count FROM behaviour_activity_records').get().count;
  if (behCount === 0) {
    const existingComms = db
      .prepare('SELECT patient_id, message, category, created_at FROM communication_messages')
      .all();
    const insBeh = db.prepare(
      `INSERT INTO behaviour_activity_records (patient_id, action_type, label, category, hour_of_day, created_at)
       VALUES (?, 'communication', ?, ?, ?, ?)`
    );
    for (const c of existingComms) {
      const hr = new Date(c.created_at).getHours();
      insBeh.run(c.patient_id, c.message, c.category, Number.isFinite(hr) ? hr : 12, c.created_at);
    }
  }
}

module.exports = db;
module.exports.generateInviteCode = generateInviteCode;
