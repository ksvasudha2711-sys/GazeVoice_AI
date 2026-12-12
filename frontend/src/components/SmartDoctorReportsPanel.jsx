import React, { useCallback, useEffect, useState } from 'react';
import { FileBarChart2, Download, CalendarRange, Sparkles } from 'lucide-react';
import { apiRequest, getApiBase } from '../services/api';

export default function SmartDoctorReportsPanel({ patients = [], selectedPatientId = '' }) {
  const [targetPatient, setTargetPatient] = useState(selectedPatientId);
  const [dateFrom, setDateFrom] = useState(() =>
    new Date(Date.now() - 7 * 86400 * 1000).toISOString().slice(0, 10)
  );
  const [dateTo, setDateTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [reports, setReports] = useState([]);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (selectedPatientId) {
      setTargetPatient(selectedPatientId);
    } else if (!targetPatient && patients[0]?.id) {
      setTargetPatient(String(patients[0].id));
    }
  }, [selectedPatientId, patients, targetPatient]);

  const loadReports = useCallback(async () => {
    try {
      const q = targetPatient ? `?patientId=${targetPatient}` : '';
      const res = await apiRequest(`/api/reports${q}`);
      setReports(res.reports || []);
    } catch {
      // Ignore
    }
  }, [targetPatient]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if (!targetPatient) return;
    setGenerating(true);
    setError('');
    try {
      const res = await apiRequest('/api/reports/generate', {
        method: 'POST',
        body: {
          patientId: Number(targetPatient),
          dateFrom,
          dateTo,
        },
      });
      if (res?.report) {
        setReports((prev) => [res.report, ...prev]);
      }
    } catch (err) {
      setError(err.message || 'Failed to generate doctor report.');
    } finally {
      setGenerating(false);
    }
  };

  const handleExportPdf = async (reportId) => {
    try {
      const token = localStorage.getItem('gv_token');
      const res = await fetch(`${getApiBase()}/api/reports/${reportId}/pdf`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Unable to export PDF report.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `GazeVoice_Doctor_Report_${reportId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'PDF export failed.');
    }
  };

  return (
    <section className="gv-card p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <FileBarChart2 className="w-5 h-5 text-[#20D6C2]" />
            Smart Doctor Reports &amp; PDF Export
          </h2>
          <p className="text-xs text-slate-400">
            Summarizes actual stored communication activity, emergency alerts, medications, and appointments for assigned patients.
          </p>
        </div>
      </div>

      <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
        <div>
          <label className="block text-[11px] text-slate-400 mb-1">Assigned Patient</label>
          <select
            value={targetPatient}
            onChange={(e) => setTargetPatient(e.target.value)}
            disabled={patients.length === 0}
            className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
          >
            {patients.length === 0 && <option value="">No assigned patients</option>}
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">From Date</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
          />
        </div>

        <div>
          <label className="block text-[11px] text-slate-400 mb-1">To Date</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-white"
          />
        </div>

        <button
          type="submit"
          disabled={generating || !targetPatient}
          className="gv-btn-primary py-2.5 px-4 text-xs disabled:opacity-40"
        >
          <Sparkles className="w-3.5 h-3.5" />
          {generating ? 'Generating...' : 'Generate Report'}
        </button>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
        {reports.length === 0 ? (
          <p className="text-xs text-slate-400 py-3">
            No reports generated yet. Select a date range and click Generate Report.
          </p>
        ) : (
          reports.map((rep) => (
            <div
              key={rep.id}
              className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-display font-bold text-sm text-white">
                    {rep.patient_name || rep.summary?.patient?.name} — Clinical Activity Report
                  </div>
                  <div className="text-xs text-slate-400 inline-flex items-center gap-1.5">
                    <CalendarRange className="w-3.5 h-3.5 text-[#22D3EE]" />
                    {rep.date_from} to {rep.date_to} • Generated{' '}
                    {new Date(rep.created_at).toLocaleString()}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleExportPdf(rep.id)}
                  className="gv-btn-secondary py-2 px-3.5 text-xs border-[#20D6C2]/40 text-[#20D6C2]"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export PDF
                </button>
              </div>

              {rep.summary?.totals && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="p-2 rounded-xl bg-[#070C16]/80 border border-white/5">
                    <span className="text-slate-400 block text-[10px]">Messages</span>
                    <strong className="text-white">{rep.summary.totals.communications}</strong>
                  </div>
                  <div className="p-2 rounded-xl bg-[#070C16]/80 border border-white/5">
                    <span className="text-slate-400 block text-[10px]">Eye-Gaze / Lip</span>
                    <strong className="text-[#20D6C2]">
                      {rep.summary.totals.eyeGazeSelections} / {rep.summary.totals.lipGestureSelections || 0}
                    </strong>
                  </div>
                  <div className="p-2 rounded-xl bg-[#070C16]/80 border border-white/5">
                    <span className="text-slate-400 block text-[10px]">SOS / Gestures</span>
                    <strong className="text-rose-300">
                      {rep.summary.totals.emergencyAlerts} / {rep.summary.totals.silentEmergencyGestures || 0}
                    </strong>
                  </div>
                  <div className="p-2 rounded-xl bg-[#070C16]/80 border border-white/5">
                    <span className="text-slate-400 block text-[10px]">EAR Baseline</span>
                    <strong className="text-[#A78BFA]">
                      {Number(rep.summary?.eyeTrackingObservations?.learnedBaselineEAR ?? 0.29).toFixed(3)}
                    </strong>
                  </div>
                </div>
              )}

              {(rep.summary?.recordedObservations?.length > 0 || rep.summary?.aiSuggestions?.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 text-[11px]">
                  {rep.summary?.recordedObservations?.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-[#070C16]/70 border border-white/10 space-y-1">
                      <div className="font-semibold text-[#20D6C2] uppercase tracking-wider text-[10px]">
                        Recorded Observations
                      </div>
                      {rep.summary.recordedObservations.slice(0, 3).map((obs, i) => (
                        <p key={i} className="text-slate-300 leading-snug">• {obs}</p>
                      ))}
                    </div>
                  )}
                  {rep.summary?.aiSuggestions?.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-[#A78BFA]/10 border border-[#A78BFA]/30 space-y-1">
                      <div className="font-semibold text-[#C4B5FD] uppercase tracking-wider text-[10px]">
                        AI Suggestions (Non-Diagnostic)
                      </div>
                      {rep.summary.aiSuggestions.slice(0, 2).map((sug, i) => (
                        <p key={i} className="text-purple-100 leading-snug">• {sug}</p>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </section>
  );
}
