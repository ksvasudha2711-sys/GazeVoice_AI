import React, { useCallback, useEffect, useState } from 'react';
import { EyeOff, Eye, HeartCrack, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../services/api';
import { useSocket } from '../context/SocketContext';

export default function AIMonitoringEventsCard({ patientId = null }) {
  const { socket } = useSocket();
  const [events, setEvents] = useState({
    gestureEvents: [],
    cryingEvents: [],
    visibilityEvents: [],
  });
  const [feedback, setFeedback] = useState('');

  const loadEvents = useCallback(async () => {
    try {
      const q = patientId ? `?patientId=${patientId}` : '';
      const res = await apiRequest(`/api/ai/events${q}`);
      setEvents({
        gestureEvents: res.gestureEvents || [],
        cryingEvents: res.cryingEvents || [],
        visibilityEvents: res.visibilityEvents || [],
      });
    } catch {
      // Ignore
    }
  }, [patientId]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    if (!socket) return;
    socket.on('ai:crying', loadEvents);
    socket.on('ai:crying_updated', loadEvents);
    socket.on('ai:visibility', loadEvents);
    socket.on('ai:gesture', loadEvents);
    return () => {
      socket.off('ai:crying', loadEvents);
      socket.off('ai:crying_updated', loadEvents);
      socket.off('ai:visibility', loadEvents);
      socket.off('ai:gesture', loadEvents);
    };
  }, [socket, loadEvents]);

  const handleAckCrying = async (id, status) => {
    try {
      await apiRequest(`/api/ai/crying/${id}/respond`, {
        method: 'PATCH',
        body: { status },
      });
      setFeedback(`Comfort alert marked ${status}.`);
      loadEvents();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  return (
    <section className="gv-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <Eye className="w-5 h-5 text-[#22D3EE]" />
          AI Camera Monitoring (Crying Cues, Visibility, Silent Gestures)
        </h2>
        {feedback && <span className="text-xs text-[#20D6C2]">{feedback}</span>}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Possible Crying Events */}
        <div className="p-4 rounded-2xl bg-[#070C16]/75 border border-white/10 space-y-2.5">
          <div className="text-xs font-semibold text-amber-300 flex items-center gap-1.5">
            <HeartCrack className="w-4 h-4" />
            Possible Crying Cues ({events.cryingEvents.length})
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {events.cryingEvents.length === 0 ? (
              <p className="text-xs text-slate-500">No crying cue events recorded.</p>
            ) : (
              events.cryingEvents.map((c) => (
                <div
                  key={c.id}
                  className={`p-2.5 rounded-xl border text-xs space-y-1.5 ${
                    c.status === 'detected'
                      ? 'bg-amber-500/15 border-amber-400/45'
                      : 'bg-white/[0.03] border-white/10'
                  }`}
                >
                  <div className="font-semibold text-white">
                    {c.patient_name} — Possible Crying ({Math.round(c.confidence * 100)}%)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(c.created_at).toLocaleString()} • Status: {c.status}
                  </div>
                  {c.status === 'detected' ? (
                    <button
                      type="button"
                      onClick={() => handleAckCrying(c.id, 'acknowledged')}
                      className="px-2.5 py-1 rounded-lg bg-[#20D6C2] text-navy-950 text-[11px] font-bold"
                    >
                      Acknowledge
                    </button>
                  ) : (
                    <div className="text-[11px] text-[#20D6C2] flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" /> {c.acknowledged_by_name || 'Acknowledged'}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Visibility Events */}
        <div className="p-4 rounded-2xl bg-[#070C16]/75 border border-white/10 space-y-2.5">
          <div className="text-xs font-semibold text-[#22D3EE] flex items-center gap-1.5">
            <EyeOff className="w-4 h-4" />
            Camera Visibility Log ({events.visibilityEvents.length})
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {events.visibilityEvents.length === 0 ? (
              <p className="text-xs text-slate-500">No visibility disruptions logged.</p>
            ) : (
              events.visibilityEvents.map((v) => (
                <div
                  key={v.id}
                  className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 text-xs"
                >
                  <div className="font-semibold text-white capitalize">
                    {v.patient_name}: {v.event_type.replace(/_/g, ' ')}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(v.created_at).toLocaleString()}
                    {v.duration_sec ? ` • Away ${v.duration_sec}s` : ''}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Silent Emergency Gestures */}
        <div className="p-4 rounded-2xl bg-[#070C16]/75 border border-white/10 space-y-2.5">
          <div className="text-xs font-semibold text-rose-300 flex items-center gap-1.5">
            <ShieldAlert className="w-4 h-4" />
            Silent Gesture SOS ({events.gestureEvents.length})
          </div>
          <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
            {events.gestureEvents.length === 0 ? (
              <p className="text-xs text-slate-500">No silent gesture SOS events.</p>
            ) : (
              events.gestureEvents.map((g) => (
                <div
                  key={g.id}
                  className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs"
                >
                  <div className="font-semibold text-white">
                    {g.patient_name}: {g.blink_pattern}
                  </div>
                  <div className="text-[11px] text-rose-200">
                    {new Date(g.created_at).toLocaleString()} • {g.delivery_status}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
