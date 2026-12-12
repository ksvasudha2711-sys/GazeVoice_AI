const { getAll, getOne } = require('../db');

async function getAuthorizedPatientIds(user) {
  if (!user) return [];
  if (user.role === 'patient') {
    return [Number(user.id)];
  }
  if (user.role === 'caregiver') {
    const rows = await getAll(
      "SELECT patient_id FROM patient_caregiver_assignments WHERE caregiver_id = $1 AND status = 'approved'",
      [user.id]
    );
    return rows.map((r) => Number(r.patient_id));
  }
  if (user.role === 'doctor') {
    const rows = await getAll(
      "SELECT patient_id FROM patient_doctor_assignments WHERE doctor_id = $1 AND status = 'approved'",
      [user.id]
    );
    return rows.map((r) => Number(r.patient_id));
  }
  if (user.role === 'family_member') {
    const rows = await getAll(
      "SELECT patient_id FROM patient_family_assignments WHERE family_member_id = $1 AND status = 'approved'",
      [user.id]
    );
    return rows.map((r) => Number(r.patient_id));
  }
  return [];
}

async function canAccessPatient(user, patientId) {
  const ids = await getAuthorizedPatientIds(user);
  return ids.includes(Number(patientId));
}

async function getAuthorizedContactsForPatient(patientId) {
  const pid = Number(patientId);
  const [caregivers, doctors, familyMembers] = await Promise.all([
    getAll(
      `SELECT u.id, u.name, u.role
       FROM patient_caregiver_assignments a
       JOIN users u ON u.id = a.caregiver_id
       WHERE a.patient_id = $1 AND a.status = 'approved'`,
      [pid]
    ),
    getAll(
      `SELECT u.id, u.name, u.role
       FROM patient_doctor_assignments a
       JOIN users u ON u.id = a.doctor_id
       WHERE a.patient_id = $1 AND a.status = 'approved'`,
      [pid]
    ),
    getAll(
      `SELECT u.id, u.name, u.role
       FROM patient_family_assignments a
       JOIN users u ON u.id = a.family_member_id
       WHERE a.patient_id = $1 AND a.status = 'approved'`,
      [pid]
    ),
  ]);

  return {
    caregivers,
    doctors,
    familyMembers,
    allUserIds: [...caregivers, ...doctors, ...familyMembers].map((c) => Number(c.id)),
  };
}

async function createNotification({
  recipientUserId,
  patientId = null,
  type,
  referenceId = null,
  title,
  body,
}) {
  const nowIso = new Date().toISOString();
  return getOne(
    `INSERT INTO notifications (recipient_user_id, patient_id, type, reference_id, title, body, is_read, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 0, $7)
     RETURNING *`,
    [recipientUserId, patientId, type, referenceId, title, body, nowIso]
  );
}

module.exports = {
  getAuthorizedPatientIds,
  canAccessPatient,
  getAuthorizedContactsForPatient,
  createNotification,
};
