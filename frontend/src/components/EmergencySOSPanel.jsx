import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ShieldAlert,
  Eye,
  CheckCircle2,
  Clock,
  PhoneCall,
  X,
  Send,
} from 'lucide-react';
import GazeTarget from './GazeTarget';
import { useEyeTracking } from '../context/EyeTrackingContext';
import { apiRequest } from '../services/api';

const EMERGENCY_CATEGORIES = [
  'Severe Pain',
  'Breathing Difficulty',
  'Medical Emergency',
  'Immediate Assistance',
  'Other',
];

function getDeliveryBadge(status) {
  switch (status) {
    case 'resolved':
      return { label: 'Resolved', cls: 'bg-[#20D6C2]/15 text-[#20D6C2] border-[#20D6C2]/40' };
    case 'acknowledged':
      return { label: 'Caregiver Acknowledged', cls: 'bg-[#22D3EE]/15 text-[#22D3EE] border-[#22D3EE]/40' };
    case 'delivered_realtime':
      return { label: 'Delivered Live to Caregiver', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40' };
    case 'delivered_server':
      return { label: 'Saved on Server (Caregiver Offline)', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/40' };
    default:
      return { label: status || 'Pending', cls: 'bg-rose-500/15 text-rose-300 border-rose-500/40' };
  }
}

export default function EmergencySOSPanel({
  caregiverName = 'Assigned Caregiver',
  alerts = [],
  onAlertCreated,
  externalTriggerCount = 0,
}) {
  const { trackingActive, eyeMetrics, hoveredTargetId, gestureState, subscribeIntentionalBlink } =
    useEyeTracking();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState('Immediate Assistance');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [dispatchResult, setDispatchResult] = useState(null);
  const [dispatchError, setDispatchError] = useState('');

  useEffect(() => {
    if (externalTriggerCount > 0) {
      setConfirmOpen(true);
      setDispatchError('');
    }
  }, [externalTriggerCount]);

  useEffect(() => {
    if (gestureState?.lastAlert && gestureState?.lastDelivery) {
      setDispatchResult({
        alert: gestureState.lastAlert,
        delivery: gestureState.lastDelivery,
      });
      onAlertCreated?.(gestureState.lastAlert);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gestureState?.lastAlert?.id]);

  const sendEmergencyAlert = async (confirmationMethod = 'manual_sos') => {
    if (submitting) return;
    setSubmitting(true);
    setDispatchError('');
    try {
      const data = await apiRequest('/api/alerts', {
        method: 'POST',
        body: {
          category: selectedCategory,
          notes: notes.trim() || `Confirmed via ${confirmationMethod.replace('_', ' ')}`,
          confirmation_method: confirmationMethod,
        },
      });
      setDispatchResult(data);
      setConfirmOpen(false);
      setNotes('');
      onAlertCreated?.(data.alert);
    } catch (err) {
      setDispatchError(
        err?.message || 'Alert could NOT be delivered to backend. Use physical emergency call bell.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Allow intentional eye-blink confirmation while modal is open (skip if selecting a category tile)
  useEffect(() => {
    if (!confirmOpen || !trackingActive) return;
    const unsub = subscribeIntentionalBlink(() => {
      if (hoveredTargetId && hoveredTargetId.startsWith('sos-cat-')) {
        return;
      }
      sendEmergencyAlert('intentional_blink');
    });
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmOpen, trackingActive, hoveredTargetId, selectedCategory, notes]);

  const latestAlert = alerts[0];

  return (
    <section
      className="gv-card p-5 sm:p-6 border-rose-500/35 bg-gradient-to-br from-rose-950/35 via-[#111B2E]/90 to-[#0B1220]"
      aria-label="Emergency SOS Panel"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <div className="flex items-center gap-3">
          <div className="relative w-11 h-11 rounded-2xl bg-rose-500/20 border border-rose-500/45 flex items-center justify-center text-rose-400">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              Emergency SOS Dispatch
            </h2>
            <p className="text-xs text-slate-300">
              Assigned Caregiver: <span className="text-[#20D6C2] font-semibold">{caregiverName}</span>
            </p>
          </div>
        </div>
        <span className="gv-pill bg-rose-500/15 border-rose-500/40 text-rose-200">
          Priority Alert Channel
        </span>
      </div>

      {/* Giant Accessible SOS Button */}
      <GazeTarget
        id="emergency-sos-trigger"
        ariaLabel="Activate Emergency SOS Alert"
        onSelect={() => {
          setDispatchError('');
          setConfirmOpen(true);
        }}
        className="w-full py-5 px-6 rounded-2xl bg-gradient-to-r from-rose-600 via-rose-500 to-red-500 text-white shadow-sos-glow hover:brightness-110 flex items-center justify-between gap-4 border border-rose-300/35"
      >
        <div className="flex items-center gap-4 text-left">
          <span className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-7 h-7 text-white" />
          </span>
          <div>
            <div className="font-display text-xl sm:text-2xl font-bold tracking-wide">
              EMERGENCY SOS
            </div>
            <div className="text-xs sm:text-sm text-rose-100/90">
              Gaze, intentional blink, or tap to open instant confirmation
            </div>
          </div>
        </div>
        <PhoneCall className="w-6 h-6 shrink-0 opacity-90" />
      </GazeTarget>

      {/* Latest Backend Delivery Status */}
      {dispatchResult && (
        <div
          className={`mt-4 p-3.5 rounded-xl border text-xs ${
            dispatchResult.delivery?.realtimeDelivered
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
          }`}
        >
          <div className="font-semibold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {dispatchResult.delivery?.realtimeDelivered
              ? 'Confirmed Real-Time Delivery'
              : 'Recorded on Server — Caregiver Not Currently Online'}
          </div>
          <p className="mt-1 opacity-90">{dispatchResult.delivery?.message}</p>
        </div>
      )}

      {/* Recent Alert History Summary */}
      <div className="mt-4 pt-4 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="font-medium text-slate-300">Recent Emergency Status</span>
          <span>{alerts.length} recorded</span>
        </div>

        {latestAlert ? (
          <div className="p-3.5 rounded-xl bg-[#070C16]/80 border border-white/10 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-sm text-white">{latestAlert.category}</span>
              <span className={`gv-pill ${getDeliveryBadge(latestAlert.delivery_status).cls}`}>
                {getDeliveryBadge(latestAlert.delivery_status).label}
              </span>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {new Date(latestAlert.created_at).toLocaleString()}
              </span>
              <span>Method: {String(latestAlert.confirmation_method).replace('_', ' ')}</span>
            </div>
            {latestAlert.caregiver_response && (
              <div className="text-xs text-[#20D6C2] bg-[#20D6C2]/10 border border-[#20D6C2]/25 rounded-lg px-3 py-2">
                Caregiver Response: {latestAlert.caregiver_response}
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs text-slate-400">No emergency alerts dispatched yet.</p>
        )}

        <p className="text-[11px] text-slate-400 leading-relaxed">
          Safety Notice: GazeVoice AI is an assistive prototype, not a certified medical device. Always keep a physical call bell or telephone backup available.
        </p>
      </div>

      {/* Confirmation Modal */}
      {confirmOpen && (
        <div
          className="fixed inset-0 z-[90] bg-[#070C16]/90 backdrop-blur-xl flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Emergency SOS Alert"
        >
          <div className="gv-card max-w-xl w-full p-6 sm:p-7 border-rose-500/45 space-y-5 relative">
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              aria-label="Cancel SOS"
              className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-500/45 flex items-center justify-center text-rose-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-xl font-bold text-white">
                  Confirm Emergency Alert
                </h3>
                <p className="text-xs text-slate-300">
                  Select emergency type, then hold an intentional blink or tap Send SOS.
                </p>
              </div>
            </div>

            {/* Category Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {EMERGENCY_CATEGORIES.map((cat) => (
                <GazeTarget
                  key={cat}
                  id={`sos-cat-${cat}`}
                  onSelect={() => setSelectedCategory(cat)}
                  className={`p-3.5 rounded-xl border text-left text-sm font-semibold transition-all ${
                    selectedCategory === cat
                      ? 'bg-rose-500/25 border-rose-400 text-white'
                      : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                  }`}
                >
                  {cat}
                </GazeTarget>
              ))}
            </div>

            {/* Optional Note */}
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note for caregiver (e.g., pain location)..."
              className="w-full rounded-xl bg-[#070C16] border border-white/15 px-4 py-3 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-rose-400"
            />

            {/* Intentional Blink Confirmation Status */}
            <div className="p-4 rounded-xl bg-[#070C16]/90 border border-[#20D6C2]/30 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 text-[#20D6C2] font-semibold">
                  <Eye className="w-4 h-4" />
                  {trackingActive
                    ? 'Eye-Blink Confirmation Active: Hold eyes closed to send SOS'
                    : 'Eye Tracking paused — use Manual SOS button below'}
                </span>
                {trackingActive && (
                  <span className="font-mono text-amber-300">
                    {Math.round(eyeMetrics.intentionalProgress * 100)}%
                  </span>
                )}
              </div>
              {trackingActive && (
                <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-[#20D6C2] to-rose-500 transition-all duration-75"
                    style={{ width: `${Math.round(eyeMetrics.intentionalProgress * 100)}%` }}
                  />
                </div>
              )}
            </div>

            {dispatchError && (
              <div className="p-3 rounded-xl bg-rose-500/20 border border-rose-500/45 text-xs text-rose-100">
                {dispatchError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="gv-btn-secondary"
              >
                Cancel
              </button>
              <GazeTarget
                id="confirm-manual-sos-btn"
                disabled={submitting}
                onSelect={() => sendEmergencyAlert('manual_sos')}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-500 text-white font-bold text-sm inline-flex items-center gap-2 shadow-sos-glow disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Dispatching SOS...' : 'Send SOS Now (Manual Fallback)'}
              </GazeTarget>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
