import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Camera,
  Play,
  Square,
  Crosshair,
  AlertTriangle,
  Eye,
} from 'lucide-react';
import CommunicationGrid from '../components/CommunicationGrid';
import VoiceOutputPanel from '../components/VoiceOutputPanel';
import EmergencySOSPanel from '../components/EmergencySOSPanel';
import { useEyeTracking } from '../context/EyeTrackingContext';
import { useAccessibility } from '../context/AccessibilityContext';
import { apiRequest } from '../services/api';
import { speechEngine } from '../services/speechEngine';
import GazeTarget from '../components/GazeTarget';

export default function EyeWorkspacePage() {
  const { settings } = useAccessibility();
  const {
    cameraStatus,
    trackingActive,
    faceDetected,
    eyesDetected,
    gazePoint,
    eyeMetrics,
    enableCamera,
    startTracking,
    stopTracking,
    setCalibrationOpen,
  } = useEyeTracking();

  const [sentence, setSentence] = useState('');
  const [activeSentence, setActiveSentence] = useState('');
  const [alerts, setAlerts] = useState([]);
  const [caregiverName, setCaregiverName] = useState('Assigned Caregiver');
  const [sosModalTick, setSosModalTick] = useState(0);
  const [syncError, setSyncError] = useState('');

  useEffect(() => {
    Promise.all([apiRequest('/api/patient/profile'), apiRequest('/api/alerts')])
      .then(([prof, al]) => {
        if (prof?.assignedCaregiver?.name) setCaregiverName(prof.assignedCaregiver.name);
        setAlerts(al?.alerts || []);
      })
      .catch((err) => {
        setSyncError(err?.message || 'Unable to sync profile or alerts with backend.');
      });
  }, []);

  const handleSpeakPhrase = async ({ text, category, method }) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    setActiveSentence(clean);
    speechEngine.speak(clean, {
      rate: settings.speech_rate,
      voiceName: settings.speech_voice,
    });
    try {
      await apiRequest('/api/patient/communication', {
        method: 'POST',
        body: {
          message: clean,
          category,
          input_method: method,
          spoken: true,
          notify_caregiver: category !== 'response' && category !== 'social',
        },
      });
      setSyncError('');
    } catch (err) {
      setSyncError(
        err?.message || 'Spoken locally, but failed to deliver request to backend server.'
      );
    }
  };

  return (
    <div className="min-h-screen bg-[#070C16] p-4 sm:p-6 space-y-5">
      {/* Distraction-Free Assistive Top Bar */}
      <header className="gv-card px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/patient/dashboard"
            className="gv-btn-secondary py-2.5 px-4 text-xs sm:text-sm"
          >
            <ArrowLeft className="w-4 h-4" />
            Exit Workspace
          </Link>
          <div>
            <h1 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Eye className="w-5 h-5 text-[#20D6C2]" />
              Eye-Gaze Communication Workspace
            </h1>
            <p className="text-xs text-slate-400">
              High-target hands-free mode • Dwell {settings.gaze_dwell_ms}ms • Blink{' '}
              {settings.blink_threshold_ms}ms
            </p>
          </div>
        </div>

        {/* Live Telemetry & Controls */}
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`gv-pill ${
              trackingActive && faceDetected
                ? 'bg-[#20D6C2]/15 border-[#20D6C2]/40 text-[#20D6C2]'
                : 'bg-white/5 border-white/10 text-slate-400'
            }`}
          >
            {trackingActive
              ? faceDetected
                ? `Gaze: ${gazePoint.direction} • ${eyesDetected ? 'Eyes OK' : 'Searching'}`
                : 'Looking for Face...'
              : 'Tracking Paused'}
          </span>

          {trackingActive && (
            <span className="gv-pill bg-[#A78BFA]/15 border-[#A78BFA]/35 text-[#A78BFA] font-mono">
              Blink {Math.round(eyeMetrics.intentionalProgress * 100)}%
            </span>
          )}

          {cameraStatus !== 'connected' && (
            <button type="button" onClick={enableCamera} className="gv-btn-secondary py-2 px-3.5 text-xs">
              <Camera className="w-4 h-4 text-[#20D6C2]" />
              Enable Camera
            </button>
          )}

          {trackingActive ? (
            <button type="button" onClick={stopTracking} className="gv-btn-secondary py-2 px-3.5 text-xs">
              <Square className="w-4 h-4 text-amber-300" />
              Pause Gaze
            </button>
          ) : (
            <button type="button" onClick={startTracking} className="gv-btn-primary py-2 px-4 text-xs">
              <Play className="w-4 h-4" />
              Start Gaze
            </button>
          )}

          <button
            type="button"
            onClick={() => setCalibrationOpen(true)}
            className="gv-btn-secondary py-2 px-3.5 text-xs"
          >
            <Crosshair className="w-4 h-4 text-[#A78BFA]" />
            Calibrate
          </button>

          <GazeTarget
            id="workspace-quick-sos"
            onSelect={() => setSosModalTick((c) => c + 1)}
            className="px-4 py-2.5 rounded-xl bg-rose-600 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sos-glow"
          >
            <AlertTriangle className="w-4 h-4" />
            SOS
          </GazeTarget>
        </div>
      </header>

      {syncError && (
        <div className="gv-card px-4 py-3 border-rose-500/45 bg-rose-500/15 text-xs text-rose-100 flex items-center justify-between">
          <span>{syncError}</span>
          <button type="button" onClick={() => setSyncError('')} className="underline">
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-8">
          <CommunicationGrid
            workspaceMode
            sentence={sentence}
            onSentenceChange={setSentence}
            onTriggerPhrase={handleSpeakPhrase}
            onSpeakCustom={(text, method) =>
              handleSpeakPhrase({ text, category: 'custom_sentence', method })
            }
          />
        </div>
        <div className="xl:col-span-4 space-y-5">
          <VoiceOutputPanel activeSentence={activeSentence || sentence} />
          <EmergencySOSPanel
            caregiverName={caregiverName}
            alerts={alerts}
            externalTriggerCount={sosModalTick}
            onAlertCreated={(al) => al && setAlerts((prev) => [al, ...prev])}
          />
        </div>
      </div>
    </div>
  );
}
