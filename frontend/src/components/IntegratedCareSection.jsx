import React, { useCallback, useEffect, useState } from 'react';
import {
  Brain,
  Pill,
  Calendar,
  FileText,
  CheckCircle2,
  Plus,
  Sparkles,
} from 'lucide-react';
import { apiRequest } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';

export default function IntegratedCareSection({ patientId = null }) {
  const { user } = useAuth();
  const { socket } = useSocket();

  const [behaviour, setBehaviour] = useState(null);
  const [medications, setMedications] = useState([]);
  const [appointments, setAppointments] = useState([]);
  const [records, setRecords] = useState([]);

  const [medName, setMedName] = useState('');
  const [medDosage, setMedDosage] = useState('');
  const [medTime, setMedTime] = useState('');
  const [apptTitle, setApptTitle] = useState('');
  const [apptTime, setApptTime] = useState('');
  const [recTitle, setRecTitle] = useState('');
  const [recSummary, setRecSummary] = useState('');
  const [feedback, setFeedback] = useState('');

  const canManageClinically = ['doctor', 'caregiver', 'patient'].includes(user?.role);
  const canAddMedicalRecord = ['doctor', 'caregiver'].includes(user?.role);

  const loadAll = useCallback(async () => {
    const q = patientId ? `?patientId=${patientId}` : '';
    try {
      const [b, m, a, r] = await Promise.all([
        apiRequest(`/api/ai/behaviour${q}`),
        apiRequest(`/api/care/medications${q}`),
        apiRequest(`/api/care/appointments${q}`),
        apiRequest(`/api/care/records${q}`),
      ]);
      setBehaviour(b);
      setMedications(m.medications || []);
      setAppointments(a.appointments || []);
      setRecords(r.records || []);
    } catch {
      // Keep clean empty state if no linked patient yet
    }
  }, [patientId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!socket) return;
    socket.on('care:updated', loadAll);
    socket.on('communication:new', loadAll);
    return () => {
      socket.off('care:updated', loadAll);
      socket.off('communication:new', loadAll);
    };
  }, [socket, loadAll]);

  const effectivePatientId = patientId || (user?.role === 'patient' ? user.id : null);

  const handleMarkMed = async (id, status) => {
    try {
      await apiRequest(`/api/care/medications/${id}`, {
        method: 'PATCH',
        body: { status },
      });
      loadAll();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleAddMed = async (e) => {
    e.preventDefault();
    if (!effectivePatientId || !medName.trim() || !medDosage.trim() || !medTime) return;
    try {
      await apiRequest('/api/care/medications', {
        method: 'POST',
        body: {
          patient_id: Number(effectivePatientId),
          medication_name: medName.trim(),
          dosage: medDosage.trim(),
          schedule_time: new Date(medTime).toISOString(),
        },
      });
      setMedName('');
      setMedDosage('');
      setMedTime('');
      setFeedback('Medication reminder scheduled.');
      loadAll();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleAddAppt = async (e) => {
    e.preventDefault();
    if (!effectivePatientId || !apptTitle.trim() || !apptTime) return;
    try {
      await apiRequest('/api/care/appointments', {
        method: 'POST',
        body: {
          patient_id: Number(effectivePatientId),
          title: apptTitle.trim(),
          appointment_time: new Date(apptTime).toISOString(),
        },
      });
      setApptTitle('');
      setApptTime('');
      setFeedback('Appointment scheduled.');
      loadAll();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  const handleAddRecord = async (e) => {
    e.preventDefault();
    if (!effectivePatientId || !recTitle.trim() || !recSummary.trim()) return;
    try {
      await apiRequest('/api/care/records', {
        method: 'POST',
        body: {
          patient_id: Number(effectivePatientId),
          title: recTitle.trim(),
          summary: recSummary.trim(),
        },
      });
      setRecTitle('');
      setRecSummary('');
      setFeedback('Clinical record saved.');
      loadAll();
    } catch (err) {
      setFeedback(err.message);
    }
  };

  return (
    <section className="space-y-6" aria-label="Integrated Care and Behaviour Insights">
      {feedback && (
        <div className="gv-card px-4 py-2.5 border-[#20D6C2]/40 text-xs text-[#20D6C2] flex items-center justify-between">
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback('')} className="text-slate-400 hover:text-white">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Personalized Behaviour Learning */}
        <div className="gv-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Brain className="w-5 h-5 text-[#A78BFA]" />
              Personalized Behaviour Learning
            </h3>
            <span
              className={`gv-pill ${
                behaviour?.enabled
                  ? 'bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]'
                  : 'bg-white/5 border-white/15 text-slate-400'
              }`}
            >
              {behaviour?.enabled ? 'Consented Active' : 'Paused'}
            </span>
          </div>

          {behaviour?.observations?.length > 0 && (
            <div className="space-y-2">
              {behaviour.observations.map((obs, idx) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-xs ${
                    obs.kind === 'ai_suggestion'
                      ? 'bg-[#A78BFA]/10 border-[#A78BFA]/35 text-purple-100'
                      : 'bg-white/[0.03] border-white/10 text-slate-200'
                  }`}
                >
                  <span className="font-semibold uppercase tracking-wider text-[10px] mr-2 text-[#20D6C2]">
                    {obs.kind === 'ai_suggestion' ? 'AI Observation:' : 'Observed Pattern:'}
                  </span>
                  {obs.text}
                </div>
              ))}
            </div>
          )}

          {behaviour?.topMessages?.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {behaviour.topMessages.map((m) => (
                <span
                  key={m.label}
                  className="px-3 py-1.5 rounded-xl bg-[#070C16] border border-white/10 text-xs text-slate-200"
                >
                  {m.label} <strong className="text-[#22D3EE]">({m.count})</strong>
                </span>
              ))}
            </div>
          )}

          {(behaviour?.peakHours?.length > 0 || Number(behaviour?.learnedBlinkSamples) > 0) && (
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-300">
              {behaviour?.peakHours?.length > 0 && (
                <span className="gv-pill bg-[#22D3EE]/10 border-[#22D3EE]/30 text-[#22D3EE]">
                  Peak Hours: {behaviour.peakHours.map((p) => `${p.label} (${p.count})`).join(', ')}
                </span>
              )}
              {Number(behaviour?.learnedBlinkSamples) > 0 && (
                <span className="gv-pill bg-[#A78BFA]/10 border-[#A78BFA]/30 text-[#C4B5FD]">
                  Blink EAR Baseline: {Number(behaviour.learnedBaselineEAR || 0.29).toFixed(3)} ({behaviour.learnedBlinkSamples} samples)
                </span>
              )}
            </div>
          )}

          <p className="text-[11px] text-slate-400">
            Learns only from consented communication activity. Does not make medical diagnoses.
          </p>
        </div>

        {/* Medication Reminders */}
        <div className="gv-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Pill className="w-5 h-5 text-[#20D6C2]" />
              Medication Reminders
            </h3>
            <span className="text-xs text-slate-400">{medications.length} scheduled</span>
          </div>

          <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
            {medications.length === 0 ? (
              <p className="text-xs text-slate-400">No medication reminders scheduled.</p>
            ) : (
              medications.map((m) => (
                <div
                  key={m.id}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-white">
                      {m.medication_name} <span className="text-xs text-slate-400">({m.dosage})</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {new Date(m.schedule_time).toLocaleString()} • {m.patient_name}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`gv-pill ${
                        m.status === 'taken'
                          ? 'bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      }`}
                    >
                      {m.status}
                    </span>
                    {m.status !== 'taken' && (
                      <button
                        type="button"
                        onClick={() => handleMarkMed(m.id, 'taken')}
                        className="px-2.5 py-1 rounded-lg bg-[#20D6C2] text-navy-950 text-xs font-bold inline-flex items-center gap-1"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Taken
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {canManageClinically && effectivePatientId && (
            <form onSubmit={handleAddMed} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10">
              <input
                type="text"
                value={medName}
                onChange={(e) => setMedName(e.target.value)}
                placeholder="Medication"
                className="rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={medDosage}
                onChange={(e) => setMedDosage(e.target.value)}
                placeholder="Dosage"
                className="rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
              />
              <div className="flex gap-1.5">
                <input
                  type="datetime-local"
                  value={medTime}
                  onChange={(e) => setMedTime(e.target.value)}
                  className="flex-1 min-w-0 rounded-xl bg-[#070C16] border border-white/15 px-2 py-2 text-xs text-white"
                />
                <button type="submit" className="px-3 py-2 rounded-xl bg-[#20D6C2] text-navy-950 text-xs font-bold">
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Appointments */}
        <div className="gv-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Calendar className="w-5 h-5 text-[#22D3EE]" />
              Appointments
            </h3>
            <span className="text-xs text-slate-400">{appointments.length} total</span>
          </div>

          <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
            {appointments.length === 0 ? (
              <p className="text-xs text-slate-400">No appointments scheduled.</p>
            ) : (
              appointments.map((ap) => (
                <div
                  key={ap.id}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2"
                >
                  <div>
                    <div className="text-sm font-semibold text-white">{ap.title}</div>
                    <div className="text-[11px] text-slate-400">
                      {new Date(ap.appointment_time).toLocaleString()} • {ap.location}
                    </div>
                  </div>
                  <span className="gv-pill bg-[#22D3EE]/15 border-[#22D3EE]/35 text-[#22D3EE]">
                    {ap.status}
                  </span>
                </div>
              ))
            )}
          </div>

          {canManageClinically && effectivePatientId && (
            <form onSubmit={handleAddAppt} className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-white/10">
              <input
                type="text"
                value={apptTitle}
                onChange={(e) => setApptTitle(e.target.value)}
                placeholder="Appointment title..."
                className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="datetime-local"
                value={apptTime}
                onChange={(e) => setApptTime(e.target.value)}
                className="rounded-xl bg-[#070C16] border border-white/15 px-2.5 py-2 text-xs text-white"
              />
              <button type="submit" className="gv-btn-secondary py-2 px-3 text-xs">
                <Plus className="w-3.5 h-3.5" /> Add
              </button>
            </form>
          )}
        </div>

        {/* Medical Records */}
        <div className="gv-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <FileText className="w-5 h-5 text-[#A78BFA]" />
              Medical Records &amp; Care Notes
            </h3>
            <span className="text-xs text-slate-400">{records.length} stored</span>
          </div>

          <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
            {records.length === 0 ? (
              <p className="text-xs text-slate-400">No medical records stored yet.</p>
            ) : (
              records.map((rec) => (
                <div
                  key={rec.id}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-white">{rec.title}</span>
                    <span className="text-slate-400">
                      {new Date(rec.recorded_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300">{rec.summary}</p>
                </div>
              ))
            )}
          </div>

          {canAddMedicalRecord && effectivePatientId && (
            <form onSubmit={handleAddRecord} className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={recTitle}
                  onChange={(e) => setRecTitle(e.target.value)}
                  placeholder="Record title..."
                  className="flex-1 rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
                />
                <button type="submit" className="gv-btn-secondary py-2 px-3 text-xs">
                  <Sparkles className="w-3.5 h-3.5" /> Save Note
                </button>
              </div>
              <input
                type="text"
                value={recSummary}
                onChange={(e) => setRecSummary(e.target.value)}
                placeholder="Clinical summary..."
                className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
              />
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
