const db = require('../db');

function getAuthorizedPatientIds(user) {
  if (!user) return [];
  if (user.role === 'patient') {
    return [Number(user.id)];
  }
  if (user.role === 'caregiver') {
    return db
      .prepare(
        "SELECT patient_id FROM patient_caregiver_assignments WHERE caregiver_id = ? AND status = 'approved'"
      )
      .all(user.id)
      .map((r) => Number(r.patient_id));
  }
  if (user.role === 'doctor') {
    return db
      .prepare(
        "SELECT patient_id FROM patient_doctor_assignments WHERE doctor_id = ? AND status = 'approved'"
      )
      .all(user.id)
      .map((r) => Number(r.patient_id));
  }
  if (user.role === 'family_member') {
    return db
      .prepare(
        "SELECT patient_id FROM patient_family_assignments WHERE family_member_id = ? AND status = 'approved'"
      )
      .all(user.id)
      .map((r) => Number(r.patient_id));
  }
  return [];
}

function canAccessPatient(user, patientId) {
  const ids = getAuthorizedPatientIds(user);
  return ids.includes(Number(patientId));
}

function getAuthorizedContactsForPatient(patientId) {
  const pid = Number(patientId);
  const caregivers = db
    .prepare(
      `SELECT u.id, u.name, u.role
       FROM patient_caregiver_assignments a
       JOIN users u ON u.id = a.caregiver_id
       WHERE a.patient_id = ? AND a.status = 'approved'`
    )
    .all(pid);

  const doctors = db
    .prepare(
      `SELECT u.id, u.name, u.role
       FROM patient_doctor_assignments a
       JOIN users u ON u.id = a.doctor_id
       WHERE a.patient_id = ? AND a.status = 'approved'`
    )
    .all(pid);

  const familyMembers = db
    .prepare(
      `SELECT u.id, u.name, u.role
       FROM patient_family_assignments a
       JOIN users u ON u.id = a.family_member_id
       WHERE a.patient_id = ? AND a.status = 'approved'`
    )
    .all(pid);

  return {
    caregivers,
    doctors,
    familyMembers,
    allUserIds: [...caregivers, ...doctors, ...familyMembers].map((c) => Number(c.id)),
  };
}

function createNotification({ recipientUserId, patientId = null, type, referenceId = null, title, body }) {
  const nowIso = new Date().toISOString();
  const res = db
    .prepare(
      `INSERT INTO notifications (recipient_user_id, patient_id, type, reference_id, title, body, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?)`
    )
    .run(recipientUserId, patientId, type, referenceId, title, body, nowIso);

  return db.prepare('SELECT * FROM notifications WHERE id = ?').get(Number(res.lastInsertRowid));
}

module.exports = {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
};
