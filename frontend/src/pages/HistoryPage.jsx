import React, { useEffect, useState } from 'react';
import { History, Search } from 'lucide-react';
import TopNav from '../components/TopNav';
import ActivityHistoryPanel from '../components/ActivityHistoryPanel';
import { apiRequest } from '../services/api';

export default function HistoryPage() {
  const [communications, setCommunications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      apiRequest('/api/patient/communication'),
      apiRequest('/api/alerts'),
      apiRequest('/api/patient/stats'),
    ])
      .then(([c, a, s]) => {
        setCommunications(c.logs || []);
        setAlerts(a.alerts || []);
        setStats(s);
        setError('');
      })
      .catch((err) => setError(err?.message || 'Failed loading history from server.'));
  }, []);

  const q = query.trim().toLowerCase();
  const filteredComms = q
    ? communications.filter(
        (c) =>
          c.message.toLowerCase().includes(q) ||
          (c.patient_name || '').toLowerCase().includes(q)
      )
    : communications;

  const filteredAlerts = q
    ? alerts.filter(
        (a) =>
          a.category.toLowerCase().includes(q) ||
          (a.patient_name || '').toLowerCase().includes(q)
      )
    : alerts;

  return (
    <div className="min-h-screen pb-14">
      <TopNav />
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="gv-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
              <History className="w-6 h-6 text-[#20D6C2]" />
              Communication &amp; Alert History
            </h1>
            <p className="text-xs sm:text-sm text-slate-400 mt-1">
              Complete log of spoken phrases, caregiver replies, and emergency SOS dispatches.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search messages or alerts..."
              className="w-full rounded-xl bg-[#070C16] border border-white/15 pl-10 pr-4 py-2.5 text-sm text-white focus:outline-none focus:border-[#20D6C2]"
            />
          </div>
        </div>

        {error && (
          <div className="gv-card p-3.5 border-rose-500/45 bg-rose-500/15 text-xs text-rose-100">
            {error}
          </div>
        )}

        <ActivityHistoryPanel
          communications={filteredComms}
          alerts={filteredAlerts}
          stats={stats}
        />
      </main>
    </div>
  );
}
