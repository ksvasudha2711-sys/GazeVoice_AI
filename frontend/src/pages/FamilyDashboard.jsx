import React, { useCallback, useEffect, useState } from 'react';
import {
  Users,
  Heart,
  ShieldAlert,
  MessageSquare,
  Bell,
  Send,
  AlertTriangle,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import TopNav from '../components/TopNav';
import TeamLinkRequestCard from '../components/TeamLinkRequestCard';
import AIMonitoringEventsCard from '../components/AIMonitoringEventsCard';
import IntegratedCareSection from '../components/IntegratedCareSection';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../services/api';

export default function FamilyDashboard() {
  const { user } = useAuth();
  const { socket, presence, unreadCount, markAllRead } = useSocket();

  const [patients, setPatients] = useState([]);
  const [communications, setCommunications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [replyTargetPatientId, setReplyTargetPatientId] = useState('');
  const [replyText, setReplyText] = useState('');
  const [commReplyDrafts, setCommReplyDrafts] = useState({});
  const [alertReplyDrafts, setAlertReplyDrafts] = useState({});
  const [toast, setToast] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [pRes, fRes] = await Promise.all([
        apiRequest('/api/team/patients'),
        apiRequest('/api/team/feed'),
      ]);
      const list = pRes.patients || [];
      setPatients(list);
      setCommunications(fRes.communications || []);
      setAlerts(fRes.alerts || []);
      if (list[0]?.id) {
        setReplyTargetPatientId((prev) => prev || String(list[0].id));
      }
    } catch (err) {
      setToast(err?.message || 'Unable to load linked patient updates.');
    }
  }, []);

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

  const handleAckComm = async (commId, status) => {
    try {
      const reply =
        commReplyDrafts[commId] ||
        `Family member ${user.name} acknowledged your message.`;
      const res = await apiRequest('/api/team/respond', {
        method: 'POST',
        body: { communication_id: commId, status, response_message: reply },
      });
      if (res?.communication) {
        setCommunications((prev) =>
          prev.map((c) => (c.id === commId ? res.communication : c))
        );
        setToast('Message acknowledged and reply delivered to patient.');
      }
    } catch (err) {
      setToast(err.message);
    }
  };

  const handleAlertAction = async (alertId, status) => {
    try {
      const msg =
        alertReplyDrafts[alertId] ||
        (status === 'resolved'
          ? `Resolved by family member ${user.name}.`
          : `Acknowledged by family member ${user.name}.`);
      const res = await apiRequest(`/api/alerts/${alertId}/respond`, {
        method: 'PATCH',
        body: { status, response_message: msg },
      });
      if (res?.alert) {
        setAlerts((prev) => prev.map((a) => (a.id === alertId ? res.alert : a)));
        setToast(`SOS alert marked ${status}.`);
      }
    } catch (err) {
      setToast(err.message);
    }
  };

  const handleSendFamilyMessage = async (e) => {
    e.preventDefault();
    if (!replyTargetPatientId || !replyText.trim()) return;
    try {
      await apiRequest('/api/team/message-patient', {
        method: 'POST',
        body: {
          patient_id: Number(replyTargetPatientId),
          message: replyText.trim(),
        },
      });
      setToast('Message sent live to your loved one.');
      setReplyText('');
    } catch (err) {
      setToast(err.message);
    }
  };

  return (
    <div className="min-h-screen pb-14">
      <TopNav />
      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Family Header */}
        <section className="gv-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-1.5">
            <span className="gv-pill bg-emerald-500/15 border-emerald-400/40 text-emerald-300">
              <Heart className="w-3.5 h-3.5" />
              Family Care Portal •{' '}
              {user?.familyProfile?.relationship_with_patient || 'Family Member'}
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Welcome, {user?.name}
            </h1>
            <p className="text-sm text-slate-300">
              Stay connected in real time with your linked patient&apos;s eye-gaze messages and SOS alerts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={markAllRead}
              className="px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-2.5 hover:border-[#20D6C2]/40"
            >
              <Bell className="w-4 h-4 text-[#22D3EE]" />
              <div className="text-left">
                <div className="text-[11px] text-slate-400">Unread Notifications</div>
                <div className="font-display font-bold text-base text-white">
                  {unreadCount} {unreadCount > 0 ? '(Click to clear)' : ''}
                </div>
              </div>
            </button>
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

        {/* Linked Patient Card + Reply + Request Link */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-7 gv-card p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-[#20D6C2]" />
              Linked Patient Information
            </h2>

            {patients.length === 0 ? (
              <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/10 text-sm text-slate-400 text-center">
                No approved linked patient yet. Request access using the patient&apos;s Invitation Code.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {patients.map((p) => {
                  const isOnline = presence.onlinePatientIds.includes(p.id) || p.online;
                  return (
                    <div
                      key={p.id}
                      className={`p-4 rounded-2xl border space-y-2.5 ${
                        p.active_alerts > 0
                          ? 'bg-rose-950/30 border-rose-500/45'
                          : 'bg-white/[0.03] border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="font-display font-bold text-lg text-white">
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
                      {p.last_message && (
                        <div className="p-2.5 rounded-xl bg-[#070C16]/80 border border-white/10 text-xs">
                          <span className="text-slate-400">Latest Message: </span>
                          <span className="text-white font-semibold">{p.last_message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="xl:col-span-5 space-y-6">
            <section className="gv-card p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[#22D3EE]" />
                Reply to Patient
              </h2>
              <form onSubmit={handleSendFamilyMessage} className="space-y-3">
                <select
                  value={replyTargetPatientId}
                  onChange={(e) => setReplyTargetPatientId(e.target.value)}
                  disabled={patients.length === 0}
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                >
                  {patients.length === 0 && <option value="">No linked patient</option>}
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a loving message or reply (can be spoken aloud to patient)..."
                  className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={patients.length === 0 || !replyText.trim()}
                  className="gv-btn-primary w-full py-3 text-sm disabled:opacity-40"
                >
                  <Send className="w-4 h-4" />
                  Send Reply to Patient
                </button>
              </form>
            </section>

            <TeamLinkRequestCard onApprovedLink={loadData} />
          </div>
        </div>

        {/* Emergency SOS + Real-Time Messages */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <section className="gv-card p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-rose-400" />
              Emergency SOS Notifications
            </h2>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {alerts.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No SOS alerts recorded.</p>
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
                      <div className="flex items-center justify-between gap-2">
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
                        {new Date(a.created_at).toLocaleString()}
                      </div>
                      {!resolved && (
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={alertReplyDrafts[a.id] || ''}
                            onChange={(e) =>
                              setAlertReplyDrafts((prev) => ({ ...prev, [a.id]: e.target.value }))
                            }
                            placeholder="Family response note..."
                            className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleAlertAction(a.id, 'acknowledged')}
                            className="px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-200 text-xs font-semibold"
                          >
                            Acknowledge
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAlertAction(a.id, 'resolved')}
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
              <MessageSquare className="w-5 h-5 text-[#20D6C2]" />
              Real-Time Patient Messages &amp; History
            </h2>
            <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
              {communications.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">No patient messages yet.</p>
              ) : (
                communications.map((c) => (
                  <div
                    key={c.id}
                    className={`p-4 rounded-2xl border space-y-2.5 ${
                      c.status === 'resolved'
                        ? 'bg-[#20D6C2]/10 border-[#20D6C2]/30'
                        : c.status === 'pending'
                        ? 'bg-amber-500/15 border-amber-400/45'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-display font-bold text-sm text-white">
                          {c.message}
                        </div>
                        <div className="text-xs text-slate-400">
                          {c.patient_name} • {new Date(c.created_at).toLocaleString()}
                        </div>
                      </div>
                      <span className="gv-pill bg-white/10 border-white/15 text-[11px]">
                        {c.status}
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
                          placeholder="Reply to this message..."
                          className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleAckComm(c.id, 'acknowledged')}
                          className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white"
                        >
                          Acknowledge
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
                ))
              )}
            </div>
          </section>
        </div>

        {/* AI Camera Monitoring + Behaviour & Care Reminders */}
        <AIMonitoringEventsCard patientId={replyTargetPatientId || null} />
        <IntegratedCareSection patientId={replyTargetPatientId || null} />
      </main>
    </div>
  );
}
