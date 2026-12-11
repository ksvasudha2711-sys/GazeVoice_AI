import React from 'react';
import { Clock, MessageSquare, ShieldAlert, BarChart3, CheckCircle2 } from 'lucide-react';

export default function ActivityHistoryPanel({ communications = [], alerts = [], stats = null }) {
  const daily = stats?.daily || [];
  const maxVal = Math.max(1, ...daily.map((d) => d.communications + d.alerts));

  // Combine timeline items sorted newest first
  const timeline = [
    ...communications.map((c) => ({
      id: `c-${c.id}`,
      kind: 'communication',
      title: c.message,
      subtitle: `Input: ${String(c.input_method).replace(/_/g, ' ')}`,
      status: c.status,
      response: c.caregiver_response,
      created_at: c.created_at,
    })),
    ...alerts.map((a) => ({
      id: `a-${a.id}`,
      kind: 'alert',
      title: `SOS: ${a.category}`,
      subtitle: a.notes || `Method: ${String(a.confirmation_method).replace(/_/g, ' ')}`,
      status: a.delivery_status,
      response: a.caregiver_response,
      created_at: a.created_at,
    })),
  ]
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, 10);

  return (
    <section className="gv-card p-5 sm:p-6 space-y-6" aria-label="Patient Activity and Communication History">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white">
            Activity &amp; Communication Analytics
          </h2>
          <p className="text-xs text-slate-400">
            Spoken sentences, caregiver responses, emergency alerts, and 7-day volume.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-center">
            <div className="text-[11px] text-slate-400">Total Messages</div>
            <div className="font-display font-bold text-base text-[#20D6C2]">
              {stats?.totals?.communications ?? communications.length}
            </div>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-center">
            <div className="text-[11px] text-slate-400">Eye-Gaze Actions</div>
            <div className="font-display font-bold text-base text-[#22D3EE]">
              {stats?.totals?.eyeGazeSelections ?? 0}
            </div>
          </div>
        </div>
      </div>

      {/* 7-Day Graphical Analytics */}
      <div className="p-4 rounded-2xl bg-[#070C16]/75 border border-white/10">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-semibold text-slate-300 inline-flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-[#A78BFA]" />
            7-Day Communication &amp; Alert Frequency
          </span>
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#20D6C2]" /> Spoken / Requests
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" /> Emergency Alerts
            </span>
          </div>
        </div>

        <div className="grid grid-cols-7 gap-2 items-end h-32 pt-2">
          {daily.map((day) => {
            const commH = Math.round((day.communications / maxVal) * 100);
            const alertH = Math.round((day.alerts / maxVal) * 100);
            return (
              <div key={day.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <div className="w-full max-w-[34px] flex items-end justify-center gap-1 h-24">
                  <div
                    title={`${day.communications} messages`}
                    className="w-3 rounded-t-md bg-gradient-to-t from-[#20D6C2] to-[#22D3EE] transition-all duration-300"
                    style={{ height: `${Math.max(day.communications > 0 ? 14 : 4, commH)}%` }}
                  />
                  {day.alerts > 0 && (
                    <div
                      title={`${day.alerts} alerts`}
                      className="w-2.5 rounded-t-md bg-rose-500 transition-all duration-300"
                      style={{ height: `${Math.max(14, alertH)}%` }}
                    />
                  )}
                </div>
                <span className="text-[11px] text-slate-400 font-mono">{day.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Timeline */}
      <div className="space-y-2.5">
        {timeline.length === 0 ? (
          <p className="text-sm text-slate-400 py-4 text-center">
            No communication history yet. Select a button above to start speaking.
          </p>
        ) : (
          timeline.map((item) => (
            <div
              key={item.id}
              className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <div className="flex items-start gap-3">
                <span
                  className={`mt-0.5 w-8 h-8 rounded-xl flex items-center justify-center shrink-0 border ${
                    item.kind === 'alert'
                      ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                      : 'bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]'
                  }`}
                >
                  {item.kind === 'alert' ? (
                    <ShieldAlert className="w-4 h-4" />
                  ) : (
                    <MessageSquare className="w-4 h-4" />
                  )}
                </span>
                <div>
                  <div className="font-semibold text-sm text-white">{item.title}</div>
                  <div className="text-xs text-slate-400 capitalize">{item.subtitle}</div>
                  {item.response && (
                    <div className="mt-1.5 text-xs text-[#20D6C2] inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      Caregiver: {item.response}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                <span
                  className={`gv-pill ${
                    item.status === 'resolved'
                      ? 'bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]'
                      : item.status === 'pending' || item.status === 'delivered_realtime'
                      ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      : 'bg-white/5 border-white/15 text-slate-300'
                  }`}
                >
                  {String(item.status).replace(/_/g, ' ')}
                </span>
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {new Date(item.created_at).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
