import React, { useCallback, useEffect, useState } from 'react';
import {
  Stethoscope,
  Users,
  ShieldAlert,
  MessageSquare,
  Send,
  AlertTriangle,
  BarChart3,
  Clock,
  CheckCircle2,
  Building2,
  FileBadge2,
} from 'lucide-react';
import TopNav from '../components/TopNav';
import TeamLinkRequestCard from '../components/TeamLinkRequestCard';
import AIMonitoringEventsCard from '../components/AIMonitoringEventsCard';
import IntegratedCareSection from '../components/IntegratedCareSection';
import SmartDoctorReportsPanel from '../components/SmartDoctorReportsPanel';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../services/api';

const IMPORTANT_CATEGORIES = new Set(['medical', 'assistance', 'comfort']);

export default function DoctorDashboard() {
  const { user } = useAuth();
  const { socket, presence } = useSocket();

  const [patients, setPatients] = useState([]);
  const [selectedPatientId, setSelectedPatientId] = useState('');
  const [communications, setCommunications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [dailyStats, setDailyStats] = useState([]);
  const [instructionPatientId, setInstructionPatientId] = useState('');
  const [instructionText, setInstructionText] = useState('');
  const [alertReplyDrafts, setAlertReplyDrafts] = useState({});
  const [commReplyDrafts, setCommReplyDrafts] = useState({});
  const [toast, setToast] = useState('');

  const loadData = useCallback(async () => {
    try {
      const feedPath = selectedPatientId
        ? `/api/team/feed?patientId=${selectedPatientId}`
        : '/api/team/feed';
      const [pRes, fRes] = await Promise.all([
        apiRequest('/api/team/patients'),
        apiRequest(feedPath),
      ]);
      const list = pRes.patients || [];
      setPatients(list);
      setCommunications(fRes.communications || []);
      setAlerts(fRes.alerts || []);
      setDailyStats(fRes.dailyStats || []);
      if (list[0]?.id) {
        setInstructionPatientId((prev) => prev || String(list[0].id));
      }
    } catch (err) {
      setToast(err?.message || 'Unable to load assigned patient data.');
    }
  }, [selectedPatientId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!socket) return;
    const refresh = () => loadData();
    socket.on('emergency:new', refresh);
    socket.on('emergency:updated', refresh);
    socket.on('communication:new', refresh);
    socket.on('communication:updated', refresh);
    socket.on('link:updated', refresh);
    return () => {
      socket.off('emergency:new', refresh);
      socket.off('emergency:updated', refresh);
      socket.off('communication:new', refresh);
      socket.off('communication:updated', refresh);
      socket.off('link:updated', refresh);
    };
  }, [socket, loadData]);

  const handleAckAlert = async (alertId, status) => {
    try {
      const msg =
        alertReplyDrafts[alertId] ||
        (status === 'resolved'
          ? `Physician ${user.name} resolved clinical alert.`
          : `Physician ${user.name} reviewed and acknowledged emergency alert.`);
      const res = await apiRequest(`/api/alerts/${alertId}/respond`, {
        method: 'PATCH',
        body: { status, response_message: msg },
      });
      if (res?.alert) {
        setAlerts((prev) => prev.map((a) => (a.id === alertId ? res.alert : a)));
        setToast(`Alert #${alertId} marked ${status}.`);
      }
    } catch (err) {
      setToast(err.message);
    }
  };

  const handleReplyComm = async (commId, status) => {
    try {
      const msg =
        commReplyDrafts[commId] || `Dr. ${user.name} acknowledged your message.`;
      const res = await apiRequest('/api/team/respond', {
        method: 'POST',
        body: { communication_id: commId, status, response_message: msg },
      });
      if (res?.communication) {
        setCommunications((prev) =>
          prev.map((c) => (c.id === commId ? res.communication : c))
        );
        setToast('Clinical reply sent to patient.');
      }
    } catch (err) {
      setToast(err.message);
    }
  };

  const handleSendInstruction = async (e) => {
    e.preventDefault();
    if (!instructionPatientId || !instructionText.trim()) return;
    try {
      await apiRequest('/api/team/message-patient', {
        method: 'POST',
        body: {
          patient_id: Number(instructionPatientId),
          message: instructionText.trim(),
        },
      });
      setToast('Clinical instruction delivered live to patient.');
      setInstructionText('');
    } catch (err) {
      setToast(err.message);
    }
  };

  const importantMessages = communications.filter(
    (c) =>
      IMPORTANT_CATEGORIES.has(c.category) ||
      /pain|help|medical|breath|doctor/i.test(c.message)
  );
  const maxTrend = Math.max(1, ...dailyStats.map((d) => d.communications + d.alerts));

  return (
    <div className="min-h-screen pb-14">
      <TopNav />
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Doctor Profile Header */}
        <section className="gv-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2">
            <span className="gv-pill bg-[#A78BFA]/15 border-[#A78BFA]/40 text-[#A78BFA]">
              <Stethoscope className="w-3.5 h-3.5" />
              Doctor Clinical Portal
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              {user?.name}
            </h1>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <FileBadge2 className="w-4 h-4 text-[#20D6C2]" />
                Reg #: {user?.doctorProfile?.medical_registration_number || 'Verified Physician'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Building2 className="w-4 h-4 text-[#22D3EE]" />
                {user?.doctorProfile?.hospital_clinic_name || 'Partner Clinic'}
              </span>
              {user?.phone && <span>Phone: {user.phone}</span>}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 text-center">
              <div className="text-[11px] text-slate-400">Assigned Patients</div>
              <div className="font-display text-2xl font-bold text-[#20D6C2]">
                {patients.length}
              </div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-center">
              <div className="text-[11px] text-rose-200">Active SOS</div>
              <div className="font-display text-2xl font-bold text-rose-400">
                {alerts.filter((a) => a.delivery_status !== 'resolved').length}
              </div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-center">
              <div className="text-[11px] text-amber-200">Important Msgs</div>
              <div className="font-display text-2xl font-bold text-amber-300">
                {importantMessages.length}
              </div>
            </div>
          </div>
        </section>

        {toast && (
          <div className="gv-card px-4 py-3 border-[#20D6C2]/40 text-xs text-[#20D6C2] flex items-center justify-between">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast('')} className="text-slate-400 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        {/* Assigned Patients + Send Clinical Instruction + Request Patient Link */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-7 gv-card p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#22D3EE]" />
                Assigned Patients (Approved Only)
              </h2>
              {selectedPatientId && (
                <button
                  type="button"
                  onClick={() => setSelectedPatientId('')}
                  className="text-xs text-[#20D6C2] hover:underline"
                >
                  Show All Assigned
                </button>
              )}
            </div>

            {patients.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 text-sm text-slate-400 text-center">
                No patients are currently assigned to your account. Request access using a patient&apos;s Invitation Code on the right.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {patients.map((p) => {
                  const isOnline = presence.onlinePatientIds.includes(p.id) || p.online;
                  const isSelected = String(p.id) === selectedPatientId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setSelectedPatientId(isSelected ? '' : String(p.id))
                      }
                      className={`p-4 rounded-2xl border text-left space-y-2.5 transition-all ${
                        isSelected
                          ? 'bg-[#20D6C2]/15 border-[#20D6C2]'
                          : p.active_alerts > 0
                          ? 'bg-rose-950/30 border-rose-500/45'
                          : 'bg-white/[0.03] border-white/10 hover:border-[#22D3EE]/40'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display font-bold text-base text-white">
                            {p.name}
                          </div>
                          <div className="text-xs text-slate-400">{p.room_number}</div>
                        </div>
                        <span
                          className={`gv-pill ${
                            isOnline
                              ? 'bg-[#20D6C2]/15 border-[#20D6C2]/40 text-[#20D6C2]'
                              : 'bg-slate-800 border-white/10 text-slate-400'
                          }`}
                        >
                          {isOnline ? 'Online' : 'Offline'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-300">{p.condition_summary}</p>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="text-rose-300">{p.active_alerts} active SOS</span>
                        <span className="text-amber-300">{p.pending_requests} pending</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* 7-Day Communication Trends */}
            <div className="pt-4 border-t border-white/10">
              <div className="text-xs font-semibold text-slate-300 mb-3 flex items-center gap-1.5">
                <BarChart3 className="w-4 h-4 text-[#A78BFA]" />
                Assigned Patient Communication Trends (7 Days)
              </div>
              <div className="grid grid-cols-7 gap-2 items-end h-24">
                {dailyStats.map((d) => {
                  const h = Math.round(((d.communications + d.alerts) / maxTrend) * 100);
                  return (
                    <div key={d.date} className="flex flex-col items-center gap-1 h-full justify-end">
                      <div
                        className="w-4 rounded-t-md bg-gradient-to-t from-[#20D6C2] to-[#A78BFA]"
                        style={{ height: `${Math.max(d.communications + d.alerts > 0 ? 15 : 4, h)}%` }}
                        title={`${d.communications} messages, ${d.alerts} alerts`}
                      />
                      <span className="text-[10px] text-slate-400 font-mono">{d.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <div className="xl:col-span-5 space-y-6">
            {/* Send Clinical Instructions to Patient */}
            <section className="gv-card p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#A78BFA]" />
                Send Message or Instruction to Patient
              </h2>
              <form onSubmit={handleSendInstruction} className="space-y-3">
                <select
                  value={instructionPatientId}
                  onChange={(e) => setInstructionPatientId(e.target.value)}
                  disabled={patients.length === 0}
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  {patients.length === 0 && <option value="">No assigned patients</option>}
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.room_number})
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={instructionText}
                  onChange={(e) => setInstructionText(e.target.value)}
                  placeholder="Enter clinical guidance or reassurance (spoken aloud to patient)..."
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={patients.length === 0 || !instructionText.trim()}
                  className="gv-btn-primary w-full py-3 text-sm disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                  Send Instruction Live
                </button>
              </form>
            </section>

            <TeamLinkRequestCard onApprovedLink={loadData} />
          </div>
        </div>

        {/* Emergency Alerts + Important Patient Messages */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <section className="gv-card p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-400" />
              Patient Emergency Alerts
            </h2>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {alerts.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No emergency alerts for your assigned patients.
                </p>
              ) : (
                alerts.map((a) => {
                  const resolved = a.delivery_status === 'resolved';
                  return (
                    <div
                      key={a.id}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        resolved
                          ? 'bg-[#20D6C2]/10 border-[#20D6C2]/35'
                          : 'bg-rose-500/15 border-rose-500/50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-display font-bold text-white flex items-center gap-2">
                          <AlertTriangle className={`w-4 h-4 ${resolved ? 'text-[#20D6C2]' : 'text-rose-400'}`} />
                          {a.category} — {a.patient_name}
                        </div>
                        <span className="gv-pill bg-white/10 border-white/15 text-xs">
                          {a.delivery_status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-300 flex items-center gap-2">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(a.created_at).toLocaleString()} • {a.notes}
                      </div>
                      {!resolved && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={alertReplyDrafts[a.id] || ''}
                            onChange={(e) =>
                              setAlertReplyDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                            }
                            placeholder="Physician clinical note..."
                            className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleAckAlert(a.id, 'acknowledged')}
                            className="px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-200 text-xs font-semibold"
                          >
                            Acknowledge
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAckAlert(a.id, 'resolved')}
                            className="px-3.5 py-2 rounded-xl bg-[#20D6C2] text-navy-950 text-xs font-bold"
                          >
                            Resolve
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>

          <section className="gv-card p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-amber-300" />
              Patient Communication History &amp; Important Messages
            </h2>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {communications.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No communication history for assigned patients yet.
                </p>
              ) : (
                communications.map((c) => {
                  const isImportant = IMPORTANT_CATEGORIES.has(c.category);
                  return (
                    <div
                      key={c.id}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        c.status === 'resolved'
                          ? 'bg-[#20D6C2]/10 border-[#20D6C2]/30'
                          : isImportant
                          ? 'bg-amber-500/15 border-amber-400/45'
                          : 'bg-white/[0.03] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-display font-bold text-sm text-white">
                            {c.message}
                          </span>
                          <div className="text-xs text-slate-400">
                            {c.patient_name} • {new Date(c.created_at).toLocaleString()}
                          </div>
                        </div>
                        <span className="gv-pill bg-white/10 border-white/15 text-[11px]">
                          {isImportant ? 'Important' : c.status}
                        </span>
                      </div>

                      {c.status !== 'resolved' && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={commReplyDrafts[c.id] || ''}
                            onChange={(e) =>
                              setCommReplyDrafts((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                            placeholder="Reply to patient..."
                            className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleReplyComm(c.id, 'acknowledged')}
                            className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white"
                          >
                            Acknowledge
                          </button>
                          <button
                            type="button"
                            onClick={() => handleReplyComm(c.id, 'resolved')}
                            className="px-3.5 py-2 rounded-xl bg-[#20D6C2] text-navy-950 text-xs font-bold"
                          >
                            Resolve
                          </button>
                        </div>
                      )}

                      {c.caregiver_response && (
                        <div className="text-xs text-[#20D6C2] flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {c.caregiver_response}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </div>

        {/* Smart Doctor Reports (PDF Export) + AI Monitoring + Integrated Care */}
        <SmartDoctorReportsPanel
          patients={patients}
          selectedPatientId={selectedPatientId || instructionPatientId}
        />
        <AIMonitoringEventsCard patientId={selectedPatientId || instructionPatientId || null} />
        <IntegratedCareSection patientId={selectedPatientId || instructionPatientId || null} />
      </main>
    </div>
  );
}
