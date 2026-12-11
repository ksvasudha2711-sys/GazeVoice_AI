import React, { useCallback, useEffect, useState } from 'react';
import { Link2, Clock, CheckCircle2, Send } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSocket } from '../context/SocketContext';

export default function TeamLinkRequestCard({ onApprovedLink }) {
  const { socket } = useSocket();
  const [inviteCode, setInviteCode] = useState('');
  const [patientIdentifier, setPatientIdentifier] = useState('');
  const [requests, setRequests] = useState([]);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    try {
      const res = await apiRequest('/api/links/my-requests');
      setRequests(res.requests || []);
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

  useEffect(() => {
    if (!socket) return;
    const onLinkUpdated = () => {
      loadRequests();
      onApprovedLink?.();
    };
    socket.on('link:updated', onLinkUpdated);
    return () => socket.off('link:updated', onLinkUpdated);
  }, [socket, loadRequests, onApprovedLink]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setStatusMsg('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/links/request', {
        method: 'POST',
        body: {
          patientInviteCode: inviteCode.trim() || undefined,
          patientIdentifier: patientIdentifier.trim() || undefined,
        },
      });
      setStatusMsg(res.message);
      setInviteCode('');
      setPatientIdentifier('');
      loadRequests();
      if (res.status === 'approved') onApprovedLink?.();
    } catch (err) {
      setErrorMsg(err.message || 'Unable to send link request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="gv-card p-5 sm:p-6 space-y-4">
      <div>
        <h2 className="font-display text-base sm:text-lg font-bold text-white flex items-center gap-2">
          <Link2 className="w-4 h-4 text-[#20D6C2]" />
          Link to a Patient
        </h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Enter a patient&apos;s Invitation Code or Email. The patient must approve before data is accessible.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <input
            type="text"
            value={inviteCode}
            onChange={(e) => setInviteCode(e.target.value)}
            placeholder="Invitation Code (e.g., GV-MAYA26)"
            className="rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-xs text-white font-mono focus:outline-none focus:border-[#20D6C2]"
          />
          <input
            type="text"
            value={patientIdentifier}
            onChange={(e) => setPatientIdentifier(e.target.value)}
            placeholder="Or Patient Email / Username"
            className="rounded-xl bg-[#070C16] border border-white/15 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[#20D6C2]"
          />
        </div>

        {statusMsg && (
          <div className="p-2.5 rounded-xl bg-[#20D6C2]/15 border border-[#20D6C2]/35 text-xs text-[#20D6C2]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || (!inviteCode.trim() && !patientIdentifier.trim())}
          className="gv-btn-secondary w-full py-2.5 text-xs disabled:opacity-40"
        >
          <Send className="w-3.5 h-3.5 text-[#20D6C2]" />
          {submitting ? 'Sending Request...' : 'Request Patient Approval'}
        </button>
      </form>

      {requests.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="text-[11px] uppercase tracking-wider text-slate-400">
            Your Patient Links
          </div>
          {requests.map((r) => (
            <div
              key={r.id}
              className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10"
            >
              <span className="text-white font-medium">
                {r.patient_name} ({r.room_number || 'Unit'})
              </span>
              <span
                className={`gv-pill ${
                  r.status === 'approved'
                    ? 'bg-[#20D6C2]/15 border-[#20D6C2]/40 text-[#20D6C2]'
                    : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                }`}
              >
                {r.status === 'approved' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                {r.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
