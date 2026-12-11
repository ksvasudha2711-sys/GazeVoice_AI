import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldAlert,
  Users,
  MessageSquare,
  CheckCircle2,
  Clock,
  Send,
  AlertTriangle,
  ArrowRight,
  Stethoscope,
} from 'lucide-react';
import TopNav from '../components/TopNav';
import TeamLinkRequestCard from '../components/TeamLinkRequestCard';
import AIMonitoringEventsCard from '../components/AIMonitoringEventsCard';
import IntegratedCareSection from '../components/IntegratedCareSection';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../services/api';

export default function CaregiverDashboard() {
  const { user } = useAuth();
  const { socket, presence } = useSocket();

  const [patients, setPatients] = useState([]);
  const [communications, setCommunications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [directMessagePatient, setDirectMessagePatient] = useState('');
  const [directMessageText, setDirectMessageText] = useState('');
  const [toast, setToast] = useState('');

  const loadFeed = useCallback(async () => {
    try {
      const [pRes, fRes] = await Promise.all([
        apiRequest('/api/caregiver/patients'),
        apiRequest('/api/caregiver/feed'),
      ]);
      setPatients(pRes.patients || []);
      setCommunications(fRes.communications || []);
      setAlerts(fRes.alerts || []);
      if (pRes.patients?.[0]?.id) {
        setDirectMessagePatient((prev) => prev || String(pRes.patients[0].id));
      }
    } catch (err) {
      setToast(err?.message || 'Failed loading caregiver feed from server.');
    }
  }, []);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    if (!socket) return;
    const onNewAlert = (alert) => {
      setAlerts((prev) => [alert, ...prev.filter((a) => a.id !== alert.id)]);
      loadFeed();
    };
    const onUpdatedAlert = (alert) => {
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? alert : a)));
      loadFeed();
    };
    const onNewComm = (comm) => {
      setCommunications((prev) => [comm, ...prev.filter((c) => c.id !== comm.id)]);
      loadFeed();
    };
    const onUpdatedComm = (comm) => {
      setCommunications((prev) => prev.map((c) => (c.id === comm.id ? comm : c)));
    };

    socket.on('emergency:new', onNewAlert);
    socket.on('emergency:updated', onUpdatedAlert);
    socket.on('communication:new', onNewComm);
    socket.on('communication:updated', onUpdatedComm);
    socket.on('link:updated', loadFeed);

    return () => {
      socket.off('emergency:new', onNewAlert);
      socket.off('emergency:updated', onUpdatedAlert);
      socket.off('communication:new', onNewComm);
      socket.off('communication:updated', onUpdatedComm);
      socket.off('link:updated', loadFeed);
    };
  }, [socket, loadFeed]);

  const handleRespondAlert = async (alertId, status) => {
    const responseMessage =
      replyDrafts[`alert-${alertId}`] ||
      (status === 'resolved'
        ? 'Caregiver attended patient and resolved emergency.'
        : 'Caregiver acknowledged SOS and is on the way.');
    try {
      const res = await apiRequest(`/api/alerts/${alertId}/respond`, {
        method: 'PATCH',
        body: { status, response_message: responseMessage },
      });
      if (res?.alert) {
        setAlerts((prev) => prev.map((a) => (a.id === alertId ? res.alert : a)));
        setToast(`Emergency #${alertId} marked as ${status}.`);
      }
    } catch (err) {
      setToast(err.message);
    }
  };

  const handleRespondComm = async (commId, status) => {
    const responseMessage =
      replyDrafts[`comm-${commId}`] ||
      (status === 'resolved'
        ? 'Request fulfilled by caregiver.'
        : 'Received — coming to assist shortly.');
    try {
      const res = await apiRequest('/api/caregiver/respond', {
        method: 'POST',
        body: {
          communication_id: commId,
          status,
          response_message: responseMessage,
        },
      });
      if (res?.communication) {
        setCommunications((prev) =>
          prev.map((c) => (c.id === commId ? res.communication : c))
        );
        setToast(`Patient request marked ${status}.`);
      }
    } catch (err) {
      setToast(err.message);
    }
  };

  const handleSendDirectMessage = async (e) => {
    e.preventDefault();
    if (!directMessagePatient || !directMessageText.trim()) return;
    try {
      await apiRequest('/api/caregiver/message-patient', {
        method: 'POST',
        body: {
          patient_id: Number(directMessagePatient),
          message: directMessageText.trim(),
        },
      });
      setToast('Live voice/text message sent to patient.');
      setDirectMessageText('');
    } catch (err) {
      setToast(err.message);
    }
  };

  const activeEmergencies = alerts.filter((a) => a.delivery_status !== 'resolved');
  const pendingComms = communications.filter((c) => c.status === 'pending');
  const resolvedCount =
    alerts.filter((a) => a.delivery_status === 'resolved').length +
    communications.filter((c) => c.status === 'resolved').length;

  return (
    <div className="min-h-screen pb-14">
      <TopNav />

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Header Summary */}
        <section className="gv-card p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <span className="gv-pill bg-[#A78BFA]/15 border-[#A78BFA]/35 text-[#A78BFA] mb-2">
              <Stethoscope className="w-3.5 h-3.5" />
              Caregiver Command Center
            </span>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Welcome, {user?.name}
            </h1>
            <p className="text-sm text-slate-300 mt-1">
              Monitor assigned patients, respond to eye-gaze requests, and triage real-time SOS alerts.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="px-4 py-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-center">
              <div className="text-[11px] text-rose-200 uppercase">Emergencies</div>
              <div className="font-display text-2xl font-bold text-rose-400">
                {activeEmergencies.length}
              </div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-center">
              <div className="text-[11px] text-amber-200 uppercase">Pending</div>
              <div className="font-display text-2xl font-bold text-amber-300">
                {pendingComms.length}
              </div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-[#20D6C2]/15 border border-[#20D6C2]/40 text-center">
              <div className="text-[11px] text-teal-200 uppercase">Resolved</div>
              <div className="font-display text-2xl font-bold text-[#20D6C2]">
                {resolvedCount}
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

        {/* Assigned Patients + Quick Message */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-8 gv-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Users className="w-5 h-5 text-[#22D3EE]" />
                Monitored Patients
              </h2>
              <Link
                to="/caregiver/emergencies"
                className="text-xs text-[#20D6C2] hover:underline inline-flex items-center gap-1"
              >
                Open Emergency Console <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {patients.map((p) => {
                const isOnline = presence.onlinePatientIds.includes(p.id) || p.online;
                return (
                  <div
                    key={p.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      p.active_alerts > 0
                        ? 'bg-rose-950/30 border-rose-500/45'
                        : 'bg-white/[0.03] border-white/10'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-display font-bold text-base text-white">{p.name}</div>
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
                        <span className="text-slate-400">Latest: </span>
                        <span className="text-white font-medium">{p.last_message}</span>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-rose-300 font-medium">
                        {p.active_alerts} active SOS
                      </span>
                      <span className="text-amber-300 font-medium">
                        {p.pending_requests} pending requests
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Direct Message to Patient */}
          <section className="lg:col-span-4 gv-card p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-[#A78BFA]" />
              Send Live Response
            </h2>
            <p className="text-xs text-slate-400">
              Deliver an immediate voice + banner reassurance directly to a patient&apos;s screen.
            </p>
            <form onSubmit={handleSendDirectMessage} className="space-y-3">
              <select
                value={directMessagePatient}
                onChange={(e) => setDirectMessagePatient(e.target.value)}
                className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.room_number})
                  </option>
                ))}
              </select>

              <textarea
                rows={3}
                value={directMessageText}
                onChange={(e) => setDirectMessageText(e.target.value)}
                placeholder="e.g., I see your request. Entering your room in 1 minute."
                className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#20D6C2]"
              />

              <div className="flex flex-wrap gap-2">
                {['On my way now.', 'Help is arriving.', 'Everything is okay.'].map((quick) => (
                  <button
                    key={quick}
                    type="button"
                    onClick={() => setDirectMessageText(quick)}
                    className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 text-[11px] text-slate-300 hover:border-[#20D6C2]/40"
                  >
                    {quick}
                  </button>
                ))}
              </div>

              <button type="submit" className="gv-btn-primary w-full py-3 text-sm">
                <Send className="w-4 h-4" />
                Send Live to Patient
              </button>
            </form>

            <div className="pt-2">
              <TeamLinkRequestCard onApprovedLink={loadFeed} />
            </div>
          </section>
        </div>

        {/* Live Severity-Coded Alert & Communication Panel */}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* Emergencies (Red / Teal when resolved) */}
          <section className="gv-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-400" />
                Live Emergency Alerts
              </h2>
              <span className="gv-pill bg-rose-500/15 border-rose-500/40 text-rose-200">
                Red = Active • Teal = Resolved
              </span>
            </div>

            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
              {alerts.map((a) => {
                const isResolved = a.delivery_status === 'resolved';
                return (
                  <div
                    key={a.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      isResolved
                        ? 'bg-[#20D6C2]/10 border-[#20D6C2]/35'
                        : 'bg-rose-500/15 border-rose-500/50'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <AlertTriangle
                          className={`w-4 h-4 ${isResolved ? 'text-[#20D6C2]' : 'text-rose-400'}`}
                        />
                        <span className="font-display font-bold text-white">{a.category}</span>
                        <span className="text-xs text-slate-300">
                          — {a.patient_name} ({a.room_number})
                        </span>
                      </div>
                      <span
                        className={`gv-pill ${
                          isResolved
                            ? 'bg-[#20D6C2]/20 border-[#20D6C2]/45 text-[#20D6C2]'
                            : 'bg-rose-500/25 border-rose-400/50 text-rose-100'
                        }`}
                      >
                        {a.delivery_status}
                      </span>
                    </div>

                    <div className="text-xs text-slate-300 flex flex-wrap gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(a.created_at).toLocaleString()}
                      </span>
                      <span>Notes: {a.notes || 'None'}</span>
                    </div>

                    {!isResolved && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={replyDrafts[`alert-${a.id}`] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [`alert-${a.id}`]: e.target.value,
                            }))
                          }
                          placeholder="Response note to patient..."
                          className="flex-1 rounded-xl bg-[#070C16]/90 border border-white/15 px-3 py-2 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleRespondAlert(a.id, 'acknowledged')}
                          className="px-3.5 py-2 rounded-xl bg-amber-500/20 border border-amber-400/45 text-amber-200 text-xs font-semibold"
                        >
                          Acknowledge
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondAlert(a.id, 'resolved')}
                          className="px-3.5 py-2 rounded-xl bg-[#20D6C2] text-navy-950 text-xs font-bold"
                        >
                          Resolve
                        </button>
                      </div>
                    )}

                    {isResolved && a.caregiver_response && (
                      <div className="text-xs text-[#20D6C2] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        {a.caregiver_response}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Communication Requests (Amber = Pending, Teal = Resolved) */}
          <section className="gv-card p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-amber-300" />
                Patient Communication Requests
              </h2>
              <span className="gv-pill bg-amber-500/15 border-amber-500/40 text-amber-200">
                Amber = Pending • Teal = Resolved
              </span>
            </div>

            <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
              {communications.map((c) => {
                const isResolved = c.status === 'resolved';
                const isPending = c.status === 'pending';
                return (
                  <div
                    key={c.id}
                    className={`p-4 rounded-2xl border space-y-3 ${
                      isResolved
                        ? 'bg-[#20D6C2]/10 border-[#20D6C2]/35'
                        : isPending
                        ? 'bg-amber-500/15 border-amber-400/45'
                        : 'bg-white/[0.04] border-white/10'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-display font-bold text-white text-sm">
                          {c.message}
                        </span>
                        <div className="text-xs text-slate-300 mt-0.5">
                          {c.patient_name} ({c.room_number || 'Care Unit'}) •{' '}
                          {new Date(c.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                      <span
                        className={`gv-pill ${
                          isResolved
                            ? 'bg-[#20D6C2]/20 border-[#20D6C2]/45 text-[#20D6C2]'
                            : isPending
                            ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                            : 'bg-white/5 border-white/15 text-slate-300'
                        }`}
                      >
                        {c.status}
                      </span>
                    </div>

                    {!isResolved && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={replyDrafts[`comm-${c.id}`] || ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [`comm-${c.id}`]: e.target.value,
                            }))
                          }
                          placeholder="Reply to patient..."
                          className="flex-1 rounded-xl bg-[#070C16]/90 border border-white/15 px-3 py-2 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => handleRespondComm(c.id, 'acknowledged')}
                          className="px-3.5 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-white"
                        >
                          Acknowledge
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondComm(c.id, 'resolved')}
                          className="px-3.5 py-2 rounded-xl bg-[#20D6C2] text-navy-950 text-xs font-bold"
                        >
                          Mark Resolved
                        </button>
                      </div>
                    )}

                    {c.caregiver_response && (
                      <div className="text-xs text-[#20D6C2] flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        {c.caregiver_response}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* AI Camera Monitoring + Behaviour & Integrated Care */}
        <AIMonitoringEventsCard patientId={directMessagePatient || null} />
        <IntegratedCareSection patientId={directMessagePatient || null} />
      </main>
    </div>
  );
}
