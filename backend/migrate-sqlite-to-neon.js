const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const { Pool } = require('pg');
const config = require('./src/config');
const { PG_SCHEMA_SQL, IDENTITY_TABLES } = require('./src/schema');

const BACKUP_DB_PATH = path.resolve(__dirname, 'data/gazevoice_backup.db');

// Strict FK dependency order across all 22 tables
const TABLE_MIGRATION_ORDER = [
  { table: 'users', pk: 'id' },
  { table: 'patients', pk: 'id' },
  { table: 'caregivers', pk: 'id' },
  { table: 'doctors', pk: 'id' },
  { table: 'family_members', pk: 'id' },
  { table: 'patient_settings', pk: 'patient_id' },
  { table: 'patient_caregiver_assignments', pk: 'id' },
  { table: 'patient_doctor_assignments', pk: 'id' },
  { table: 'patient_family_assignments', pk: 'id' },
  { table: 'communication_messages', pk: 'id' },
  { table: 'message_responses', pk: 'id' },
  { table: 'emergency_alerts', pk: 'id' },
  { table: 'emergency_gesture_events', pk: 'id' },
  { table: 'crying_detection_events', pk: 'id' },
  { table: 'patient_visibility_events', pk: 'id' },
  { table: 'behaviour_activity_records', pk: 'id' },
  { table: 'medical_records', pk: 'id' },
  { table: 'medication_reminders', pk: 'id' },
  { table: 'appointments', pk: 'id' },
  { table: 'doctor_reports', pk: 'id' },
  { table: 'notifications', pk: 'id' },
  { table: 'password_reset_tokens', pk: 'id' },
];

const TIMESTAMP_COLS = new Set([
  'created_at',
  'updated_at',
  'approved_at',
  'responded_at',
  'acknowledged_at',
  'resolved_at',
  'restored_at',
  'recorded_at',
  'schedule_time',
  'last_reminded_at',
  'appointment_time',
  'expires_at',
]);

function normalizeValue(colName, val) {
  if (val === undefined || val === null) return null;
  if (TIMESTAMP_COLS.has(colName)) {
    const s = String(val).trim();
    if (!s) return null;
    // Handle SQLite datetime('now') format 'YYYY-MM-DD HH:MM:SS' as UTC
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s)) {
      return new Date(s.replace(' ', 'T') + 'Z').toISOString();
    }
    const parsed = new Date(s);
    return Number.isNaN(parsed.getTime()) ? s : parsed.toISOString();
  }
  return val;
}

async function runMigration() {
  const connectionString = config.databaseUrlUnpooled || config.databaseUrl;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not configured in environment variables.');
  }

  const sqlite = new DatabaseSync(BACKUP_DB_PATH, { readOnly: true });
  const pgPool = new Pool({
    connectionString,
    ssl: { rejectUnauthorized: false },
    max: 3,
  });

  const client = await pgPool.connect();

  try {
    console.log('Opening transaction on Neon PostgreSQL...');
    await client.query('BEGIN');

    // Create all 22 tables if missing
    await client.query(PG_SCHEMA_SQL);

    for (const { table, pk } of TABLE_MIGRATION_ORDER) {
      const rows = sqlite.prepare(`SELECT * FROM "${table}" ORDER BY "${pk}" ASC`).all();
      if (rows.length === 0) {
        console.log(`  [SKIP] ${table}: 0 rows in backup`);
        continue;
      }

      const cols = Object.keys(rows[0]);
      const colList = cols.map((c) => `"${c}"`).join(', ');
      const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
      const sql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders}) ON CONFLICT ("${pk}") DO NOTHING`;

      let inserted = 0;
      for (const row of rows) {
        const values = cols.map((c) => normalizeValue(c, row[c]));
        const res = await client.query(sql, values);
        inserted += res.rowCount;
      }

      console.log(`  [OK]   ${table}: ${rows.length} source rows (${inserted} newly inserted)`);
    }

    // Reset all PostgreSQL identity sequences to MAX(id)
    for (const table of IDENTITY_TABLES) {
      await client.query(
        `SELECT setval(
          pg_get_serial_sequence($1, 'id'),
          COALESCE((SELECT MAX(id) FROM "${table}"), 1),
          (SELECT COUNT(*) > 0 FROM "${table}")
        )`,
        [table]
      );
    }

    await client.query('COMMIT');
    console.log('\nMigration committed successfully. Verifying counts & foreign key parity...\n');

    let allMatched = true;
    for (const { table } of TABLE_MIGRATION_ORDER) {
      const sqliteCount = sqlite.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get().c;
      const pgRes = await client.query(`SELECT COUNT(*)::int AS c FROM "${table}"`);
      const pgCount = pgRes.rows[0].c;
      const match = sqliteCount === pgCount;
      if (!match) allMatched = false;
      console.log(
        `  ${match ? 'MATCH' : 'MISMATCH'} | ${table.padEnd(32)} | SQLite: ${String(sqliteCount).padStart(4)} | Neon PG: ${String(pgCount).padStart(4)}`
      );
    }

    if (!allMatched) {
      throw new Error('Row count mismatch detected between SQLite backup and Neon PostgreSQL!');
    }

    // Verify sample FK joins & ID preservation
    const fkCheck = await client.query(`
      SELECT u.id, u.name, u.email, p.invitation_code,
             (SELECT COUNT(*)::int FROM patient_doctor_assignments pda WHERE pda.patient_id = p.id AND pda.status = 'approved') AS docs,
             (SELECT COUNT(*)::int FROM communication_messages cm WHERE cm.patient_id = p.id) AS msgs
      FROM users u
      JOIN patients p ON p.id = u.id
      ORDER BY u.id ASC
    `);
    console.log('\nPatient FK & Relationship Verification:');
    for (const r of fkCheck.rows) {
      console.log(`  Patient #${r.id} (${r.name}, invite ${r.invitation_code}) -> ${r.docs} doctor(s), ${r.msgs} message(s)`);
    }

    console.log('\nAll 22 tables migrated and verified cleanly!');
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Migration failed and was rolled back:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pgPool.end();
    sqlite.close();
  }
}

runMigration();
