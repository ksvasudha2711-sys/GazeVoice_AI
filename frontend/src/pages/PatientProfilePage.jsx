import React, { useCallback, useEffect, useState } from 'react';
import {
  User,
  Save,
  CheckCircle2,
  HeartHandshake,
  ShieldCheck,
  KeyRound,
  RefreshCw,
  UserPlus,
  XCircle,
} from 'lucide-react';
import TopNav from '../components/TopNav';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

export default function PatientProfilePage() {
  const { refreshMe } = useAuth();
  const { socket } = useSocket();
  const [caregivers, setCaregivers] = useState([]);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    room_number: '',
    condition_summary: '',
    assigned_caregiver_id: '',
    emergency_contact_name: '',
    emergency_contact_phone: '',
    notes: '',
  });
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Linking & Approval state
  const [team, setTeam] = useState({
    invitationCode: '',
    caregivers: [],
    doctors: [],
    familyMembers: [],
  });
  const [inviteIdentifier, setInviteIdentifier] = useState('');
  const [linkStatusMsg, setLinkStatusMsg] = useState('');

  const loadTeam = useCallback(async () => {
    try {
      const data = await apiRequest('/api/links/my-team');
      setTeam(data);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    Promise.all([apiRequest('/api/patient/profile'), apiRequest('/api/auth/caregivers')])
      .then(([prof, cgs]) => {
        setCaregivers(cgs.caregivers || []);
        setForm({
          name: prof.patient?.name || '',
          email: prof.patient?.email || '',
          phone: prof.patient?.phone || '',
          room_number: prof.profile?.room_number || '',
          condition_summary: prof.profile?.condition_summary || '',
          assigned_caregiver_id: prof.profile?.assigned_caregiver_id
            ? String(prof.profile.assigned_caregiver_id)
            : '',
          emergency_contact_name: prof.profile?.emergency_contact_name || '',
          emergency_contact_phone: prof.profile?.emergency_contact_phone || '',
          notes: prof.profile?.notes || '',
        });
      })
      .catch((err) => setErrorMsg(err?.message || 'Unable to load patient profile.'));
    loadTeam();
  }, [loadTeam]);

  useEffect(() => {
    if (!socket) return;
    socket.on('link:requested', loadTeam);
    return () => socket.off('link:requested', loadTeam);
  }, [socket, loadTeam]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg('');
    setErrorMsg('');
    try {
      await apiRequest('/api/patient/profile', {
        method: 'PUT',
        body: {
          ...form,
          assigned_caregiver_id: form.assigned_caregiver_id
            ? Number(form.assigned_caregiver_id)
            : null,
        },
      });
      await refreshMe();
      await loadTeam();
      setSavedMsg('Patient profile saved to database.');
    } catch (err) {
      setErrorMsg(err?.message || 'Failed to save patient profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerateCode = async () => {
    const res = await apiRequest('/api/links/regenerate-code', { method: 'POST' });
    setTeam((prev) => ({ ...prev, invitationCode: res.invitationCode }));
    setLinkStatusMsg('New invitation code generated.');
  };

  const handleDirectInvite = async (e) => {
    e.preventDefault();
    setLinkStatusMsg('');
    try {
      const res = await apiRequest('/api/links/invite', {
        method: 'POST',
        body: { identifier: inviteIdentifier },
      });
      setLinkStatusMsg(res.message);
      setInviteIdentifier('');
      loadTeam();
    } catch (err) {
      setLinkStatusMsg(err.message);
    }
  };

  const handleDecision = async (roleType, assignmentId, action) => {
    await apiRequest(`/api/links/${roleType}/${assignmentId}/${action}`, { method: 'PATCH' });
    setLinkStatusMsg(`Access ${action === 'approve' ? 'approved' : 'revoked'}.`);
    loadTeam();
  };

  const renderGroup = (title, roleType, rows) => (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">{title}</div>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500 italic">None linked yet.</p>
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <div
              key={`${roleType}-${r.assignment_id}`}
              className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 ${
                r.status === 'pending'
                  ? 'bg-amber-500/15 border-amber-400/45'
                  : 'bg-white/[0.03] border-white/10'
              }`}
            >
              <div>
                <div className="font-semibold text-sm text-white">
                  {r.name}{' '}
                  <span className="text-xs text-slate-400 font-normal">({r.email})</span>
                </div>
                <div className="text-xs text-slate-400">
                  {r.hospital_clinic_name
                    ? `${r.hospital_clinic_name} • Reg #${r.medical_registration_number}`
                    : r.relationship_with_patient || r.specialty || 'Authorized Contact'}
                </div>
              </div>

              <div className="flex items-center gap-2">
                {r.status === 'pending' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => handleDecision(roleType, r.assignment_id, 'approve')}
                      className="px-3 py-1.5 rounded-lg bg-[#20D6C2] text-navy-950 text-xs font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDecision(roleType, r.assignment_id, 'revoke')}
                      className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Decline
                    </button>
                  </>
                ) : (
                  <>
                    <span className="gv-pill bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]">
                      Approved
                    </span>
                    <button
                      type="button"
                      onClick={() => handleDecision(roleType, r.assignment_id, 'revoke')}
                      className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-xs text-rose-300 hover:bg-rose-500/15"
                    >
                      Revoke
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen pb-14">
      <TopNav />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Authorized Care Team & Secure Linking */}
        <section className="gv-card p-6 sm:p-8 space-y-5 border-[#20D6C2]/30">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#20D6C2]" />
                Authorized Care Team &amp; Account Linking
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Only doctors, caregivers, and family members you approve can view your messages or SOS alerts.
              </p>
            </div>

            <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#070C16] border border-[#20D6C2]/40">
              <KeyRound className="w-4 h-4 text-[#20D6C2]" />
              <span className="text-xs text-slate-400">Invite Code:</span>
              <span className="font-mono font-bold text-sm text-[#22D3EE]">
                {team.invitationCode || '...'}
              </span>
              <button
                type="button"
                onClick={handleRegenerateCode}
                title="Regenerate invitation code"
                className="p-1 rounded-lg text-slate-400 hover:text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <form onSubmit={handleDirectInvite} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={inviteIdentifier}
              onChange={(e) => setInviteIdentifier(e.target.value)}
              placeholder="Invite Doctor, Caregiver, or Family Member by email or username..."
              className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
            />
            <button type="submit" className="gv-btn-primary py-2.5 px-5 text-xs sm:text-sm">
              <UserPlus className="w-4 h-4" />
              Link Contact
            </button>
          </form>

          {linkStatusMsg && (
            <div className="p-3 rounded-xl bg-[#20D6C2]/15 border border-[#20D6C2]/35 text-xs text-[#20D6C2]">
              {linkStatusMsg}
            </div>
          )}

          <div className="space-y-4 pt-2 border-t border-white/10">
            {renderGroup('Assigned Doctors', 'doctor', team.doctors || [])}
            {renderGroup('Assigned Caregivers', 'caregiver', team.caregivers || [])}
            {renderGroup('Linked Family Members', 'family_member', team.familyMembers || [])}
          </div>
        </section>

        {/* Patient Profile Details */}
        <div className="gv-card p-6 sm:p-8 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
                <User className="w-6 h-6 text-[#20D6C2]" />
                Patient Profile &amp; Care Team
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Information shared with your approved care team during communication and SOS alerts.
              </p>
            </div>
            <span className="gv-pill bg-[#20D6C2]/10 border-[#20D6C2]/30 text-[#20D6C2]">
              <HeartHandshake className="w-3.5 h-3.5" />
              Care Profile
            </span>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Patient Name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Email (Read Only)</label>
                <input
                  type="email"
                  disabled
                  value={form.email}
                  className="w-full rounded-xl bg-[#070C16]/60 border border-white/10 px-4 py-3 text-sm text-slate-400"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Room / Care Unit</label>
                <input
                  type="text"
                  value={form.room_number}
                  onChange={(e) => setForm({ ...form, room_number: e.target.value })}
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Primary Caregiver</label>
                <select
                  value={form.assigned_caregiver_id}
                  onChange={(e) => setForm({ ...form, assigned_caregiver_id: e.target.value })}
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                >
                  <option value="">Select Caregiver</option>
                  {caregivers.map((cg) => (
                    <option key={cg.id} value={cg.id}>
                      {cg.name} ({cg.specialty || 'Caregiver'})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Emergency Contact Name</label>
                <input
                  type="text"
                  value={form.emergency_contact_name}
                  onChange={(e) =>
                    setForm({ ...form, emergency_contact_name: e.target.value })
                  }
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                />
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1.5">Emergency Contact Phone</label>
                <input
                  type="text"
                  value={form.emergency_contact_phone}
                  onChange={(e) =>
                    setForm({ ...form, emergency_contact_phone: e.target.value })
                  }
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Condition / Support Summary</label>
              <input
                type="text"
                value={form.condition_summary}
                onChange={(e) => setForm({ ...form, condition_summary: e.target.value })}
                className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1.5">Care Preferences &amp; Notes</label>
              <textarea
                rows={3}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white"
              />
            </div>

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
                {errorMsg}
              </div>
            )}

            {savedMsg && (
              <div className="p-3 rounded-xl bg-[#20D6C2]/15 border border-[#20D6C2]/35 text-xs text-[#20D6C2] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" />
                {savedMsg}
              </div>
            )}

            <button type="submit" disabled={saving} className="gv-btn-primary px-6 py-3">
              <Save className="w-4 h-4" />
              {saving ? 'Saving Profile...' : 'Save Patient Profile'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}
