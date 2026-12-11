import React, { useEffect, useState } from 'react';
import { ShieldAlert, CheckCircle2, Clock, Filter, AlertTriangle } from 'lucide-react';
import TopNav from '../components/TopNav';
import { apiRequest } from '../services/api';
import { useSocket } from '../context/SocketContext';

export default function EmergencyManagementPage() {
  const { socket } = useSocket();
  const [alerts, setAlerts] = useState([]);
  const [filter, setFilter] = useState('all'); // all | active | resolved
  const [notesMap, setNotesMap] = useState({});
  const [error, setError] = useState('');

  const loadAlerts = () => {
    apiRequest('/api/alerts')
      .then((res) => {
        setAlerts(res.alerts || []);
        setError('');
      })
      .catch((err) => setError(err?.message || 'Failed to load emergency alerts.'));
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  useEffect(() => {
    if (!socket) return;
    socket.on('emergency:new', loadAlerts);
    socket.on('emergency:updated', loadAlerts);
    return () => {
      socket.off('emergency:new', loadAlerts);
      socket.off('emergency:updated', loadAlerts);
    };
  }, [socket]);

  const updateAlert = async (id, status) => {
    try {
      setError('');
      const res = await apiRequest(`/api/alerts/${id}/respond`, {
        method: 'PATCH',
        body: {
          status,
          response_message: notesMap[id] || `Marked ${status} in Emergency Console.`,
        },
      });
      if (res?.alert) {
        setAlerts((prev) => prev.map((a) => (a.id === id ? res.alert : a)));
      }
    } catch (err) {
      setError(err?.message || 'Failed updating emergency alert status.');
    }
  };

  const filtered = alerts.filter((a) => {
    if (filter === 'active') return a.delivery_status !== 'resolved';
    if (filter === 'resolved') return a.delivery_status === 'resolved';
    return true;
  });

  return (
    <div className="min-h-screen pb-14">
      <TopNav />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="gv-card p-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
              <ShieldAlert className="w-6 h-6 text-rose-400" />
              Emergency Alert Management
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Triage critical patient SOS dispatches, verify delivery state, and log resolution notes.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            {['all', 'active', 'resolved'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold capitalize border ${
                  filter === f
                    ? 'bg-[#20D6C2]/20 border-[#20D6C2] text-[#20D6C2]'
                    : 'bg-white/5 border-white/10 text-slate-300'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <div className="gv-card p-3.5 border-rose-500/45 bg-rose-500/15 text-xs text-rose-100">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {filtered.length === 0 ? (
            <div className="gv-card p-10 text-center text-slate-400 text-sm">
              No emergency alerts matching this filter.
            </div>
          ) : (
            filtered.map((a) => {
              const resolved = a.delivery_status === 'resolved';
              return (
                <div
                  key={a.id}
                  className={`gv-card p-5 border ${
                    resolved
                      ? 'border-[#20D6C2]/35'
                      : 'border-rose-500/50 bg-rose-950/25'
                  } space-y-4`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center border ${
                          resolved
                            ? 'bg-[#20D6C2]/15 border-[#20D6C2]/40 text-[#20D6C2]'
                            : 'bg-rose-500/20 border-rose-500/45 text-rose-400'
                        }`}
                      >
                        <AlertTriangle className="w-5 h-5" />
                      </span>
                      <div>
                        <div className="font-display font-bold text-lg text-white">
                          {a.category} — {a.patient_name}
                        </div>
                        <div className="text-xs text-slate-300">
                          {a.room_number || 'Care Unit'} • Severity: {a.severity} • Method:{' '}
                          {String(a.confirmation_method).replace(/_/g, ' ')}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`gv-pill ${
                          resolved
                            ? 'bg-[#20D6C2]/15 border-[#20D6C2]/40 text-[#20D6C2]'
                            : 'bg-rose-500/20 border-rose-500/45 text-rose-200'
                        }`}
                      >
                        {a.delivery_status}
                      </span>
                      <span className="text-xs text-slate-400 inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" />
                        {new Date(a.created_at).toLocaleString()}
                      </span>
                    </div>
                  </div>

                  {a.notes && <p className="text-sm text-slate-300">Patient Note: {a.notes}</p>}

                  {!resolved ? (
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={notesMap[a.id] || ''}
                        onChange={(e) =>
                          setNotesMap((prev) => ({ ...prev, [a.id]: e.target.value }))
                        }
                        placeholder="Enter clinical response or action taken..."
                        className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-4 py-2.5 text-sm text-white"
                      />
                      <button
                        type="button"
                        onClick={() => updateAlert(a.id, 'acknowledged')}
                        className="gv-btn-secondary py-2.5 px-4 text-xs"
                      >
                        Acknowledge
                      </button>
                      <button
                        type="button"
                        onClick={() => updateAlert(a.id, 'resolved')}
                        className="gv-btn-primary py-2.5 px-5 text-xs"
                      >
                        Mark Resolved
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-[#20D6C2] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      Resolution Note: {a.caregiver_response || 'Resolved'}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </main>
    </div>
  );
}
