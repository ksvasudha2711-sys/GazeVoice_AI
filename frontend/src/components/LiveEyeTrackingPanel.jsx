import React, { useEffect, useRef } from 'react';
import {
  Camera,
  CameraOff,
  Play,
  Square,
  Crosshair,
  Eye,
  ScanFace,
  ShieldCheck,
  Activity,
} from 'lucide-react';
import { useEyeTracking } from '../context/EyeTrackingContext';
import { useAccessibility } from '../context/AccessibilityContext';

export default function LiveEyeTrackingPanel({ compact = false }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const { settings } = useAccessibility();
  const {
    cameraStatus,
    cameraError,
    aiStatus,
    trackingActive,
    faceDetected,
    eyesDetected,
    calibrated,
    calibrationInfo,
    gazePoint,
    hoveredTargetLabel,
    dwellProgress,
    eyeMetrics,
    blinkConfirmedFlash,
    gestureState,
    lipState,
    cryingState,
    visibilityState,
    enableCamera,
    disableCamera,
    startTracking,
    stopTracking,
    attachPreviewElements,
    setCalibrationOpen,
  } = useEyeTracking();

  useEffect(() => {
    attachPreviewElements(videoRef.current, canvasRef.current);
  }, [attachPreviewElements, cameraStatus]);

  const states = [
    { label: 'Camera Connected', active: cameraStatus === 'connected' },
    { label: 'Face Detected', active: trackingActive && faceDetected },
    { label: 'Eyes Detected', active: trackingActive && eyesDetected },
    { label: 'Calibration Complete', active: calibrated },
    { label: 'Tracking Active', active: trackingActive },
  ];

  return (
    <section className="gv-card p-5 sm:p-6 flex flex-col gap-5" aria-label="Live Eye Tracking Panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#20D6C2]/15 border border-[#20D6C2]/35 text-[#20D6C2]">
              <Eye className="w-4 h-4" />
            </span>
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">
              Live Eye Tracking Engine
            </h2>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            Real-time browser MediaPipe Face Landmarker &amp; iris-gaze estimation (assistive prototype).
          </p>
        </div>

        <span className="gv-pill bg-[#20D6C2]/10 text-[#20D6C2] border-[#20D6C2]/30">
          <ShieldCheck className="w-3.5 h-3.5" />
          100% Local Processing — Video Never Saved
        </span>
      </div>

      {/* 5 Required State Indicators */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        {states.map((st) => (
          <div
            key={st.label}
            className={`px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 transition-all ${
              st.active
                ? 'bg-[#20D6C2]/15 border-[#20D6C2]/40 text-[#2EE5D0]'
                : 'bg-white/[0.03] border-white/10 text-slate-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                st.active ? 'bg-[#20D6C2] shadow-[0_0_8px_#20D6C2]' : 'bg-slate-600'
              }`}
            />
            <span className="truncate">{st.label}</span>
          </div>
        ))}
      </div>

      {/* Live AI Monitoring Pills (Visibility, Silent SOS Gesture, Lip Experimental, Crying Cue) */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span
          className={`gv-pill ${
            visibilityState.status === 'visible'
              ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
              : visibilityState.status === 'not_visible' ||
                visibilityState.status === 'camera_disconnected' ||
                visibilityState.status === 'permission_denied'
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-200'
              : visibilityState.status === 'grace_countdown' ||
                visibilityState.status === 'partially_obstructed'
              ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
              : 'bg-white/5 border-white/10 text-slate-400'
          }`}
        >
          {visibilityState.status === 'visible'
            ? 'Patient Visible'
            : visibilityState.status === 'grace_countdown'
            ? `Face Not Detected (${visibilityState.graceRemainingSec}s grace)`
            : visibilityState.status === 'partially_obstructed'
            ? `Partially Obstructed (${visibilityState.graceRemainingSec}s)`
            : visibilityState.status === 'not_visible'
            ? 'Patient Not Visible'
            : visibilityState.status === 'camera_disconnected'
            ? 'Camera Disconnected'
            : visibilityState.status === 'permission_denied'
            ? 'Camera Permission Denied'
            : 'Visibility Standby'}
        </span>

        {Boolean(settings.silent_gesture_enabled) && (
          <span className="gv-pill bg-rose-500/10 border-rose-500/30 text-rose-200">
            Silent SOS Gesture: 3x Blink ({gestureState.recentCount}/3)
          </span>
        )}

        {Boolean(settings.lip_movement_enabled) && (
          <span
            className={`gv-pill ${
              lipState.status === 'recognized'
                ? 'bg-[#20D6C2]/20 border-[#20D6C2]/45 text-[#20D6C2]'
                : lipState.status === 'unclear'
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-200'
                : 'bg-[#A78BFA]/10 border-[#A78BFA]/30 text-[#A78BFA]'
            }`}
          >
            Lip AI (Experimental):{' '}
            {lipState.status === 'recognized'
              ? `${lipState.command} (${Math.round(lipState.confidence * 100)}%) — Confirm below`
              : lipState.status === 'unclear'
              ? lipState.feedback || 'Unclear movement (not guessed)'
              : 'Listening for clear gesture'}
          </span>
        )}

        {Boolean(settings.crying_detection_enabled) && cryingState.possibleCrying && (
          <span className="gv-pill bg-amber-500/20 border-amber-400/50 text-amber-100">
            Possible Crying Detected ({Math.round(cryingState.confidence * 100)}% visual cues)
          </span>
        )}
      </div>

      {/* Main Webcam + Telemetry Grid */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'xl:grid-cols-12'} gap-5 items-stretch`}>
        {/* Webcam Preview */}
        <div
          className={`${
            compact ? '' : 'xl:col-span-7'
          } relative rounded-2xl overflow-hidden bg-[#070C16] border border-white/10 min-h-[250px] sm:min-h-[300px] flex items-center justify-center`}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover scale-x-[-1] ${
              cameraStatus === 'connected' ? 'opacity-100' : 'opacity-0 absolute inset-0'
            }`}
          />
          <canvas
            ref={canvasRef}
            className="pointer-events-none absolute inset-0 w-full h-full object-cover"
          />

          {cameraStatus !== 'connected' && (
            <div className="relative z-10 max-w-sm text-center p-6">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-white/5 border border-white/15 flex items-center justify-center mb-3 text-[#22D3EE]">
                <ScanFace className="w-7 h-7" />
              </div>
              <h3 className="font-display font-semibold text-white text-base mb-1.5">
                {cameraStatus === 'requesting'
                  ? 'Requesting Webcam Access...'
                  : cameraStatus === 'denied'
                  ? 'Camera Permission Required'
                  : 'Webcam Ready to Connect'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed mb-4">
                {cameraError ||
                  'Click Enable Camera to stream your webcam locally and activate MediaPipe eye & blink tracking. Keyboard and touch fallback remain active anytime.'}
              </p>
              <button
                type="button"
                onClick={enableCamera}
                disabled={cameraStatus === 'requesting'}
                className="gv-btn-primary text-sm px-5 py-2.5"
              >
                <Camera className="w-4 h-4" />
                {cameraStatus === 'requesting' ? 'Connecting...' : 'Enable Camera'}
              </button>
            </div>
          )}

          {/* HUD Overlay Badges on active camera */}
          {cameraStatus === 'connected' && (
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
              <span className="px-2.5 py-1 rounded-lg bg-[#0B1220]/80 backdrop-blur border border-white/15 text-[11px] font-mono text-[#22D3EE]">
                Gaze: {gazePoint.direction} ({Math.round(gazePoint.x * 100)}%, {Math.round(gazePoint.y * 100)}%)
              </span>
              <span
                className={`px-2.5 py-1 rounded-lg backdrop-blur border text-[11px] font-medium ${
                  eyeMetrics.isBlinking
                    ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                    : 'bg-[#0B1220]/80 border-white/15 text-slate-200'
                }`}
              >
                {eyeMetrics.isBlinking
                  ? `Blink ${eyeMetrics.blinkDurationMs}ms`
                  : 'Eyes Open'}
              </span>
            </div>
          )}
        </div>

        {/* Telemetry & Controls */}
        <div className={`${compact ? '' : 'xl:col-span-5'} flex flex-col justify-between gap-4`}>
          <div className="space-y-3">
            {/* Eye Detection Indicators */}
            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Left Eye</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      trackingActive && eyesDetected ? 'bg-[#20D6C2]' : 'bg-slate-600'
                    }`}
                  />
                </div>
                <div className="font-mono text-lg font-semibold text-white">
                  {trackingActive && faceDetected ? `EAR ${eyeMetrics.leftEAR}` : 'Standby'}
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10">
                <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                  <span>Right Eye</span>
                  <span
                    className={`w-2 h-2 rounded-full ${
                      trackingActive && eyesDetected ? 'bg-[#22D3EE]' : 'bg-slate-600'
                    }`}
                  />
                </div>
                <div className="font-mono text-lg font-semibold text-white">
                  {trackingActive && faceDetected ? `EAR ${eyeMetrics.rightEAR}` : 'Standby'}
                </div>
              </div>
            </div>

            {/* Blink Detection & Intentional Threshold */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-300 font-medium flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-[#A78BFA]" />
                  Intentional Blink Confirmation ({settings.blink_threshold_ms}ms)
                </span>
                <span className="font-mono text-[#20D6C2]">
                  {Math.round(eyeMetrics.intentionalProgress * 100)}%
                </span>
              </div>
              <div className="h-2 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#20D6C2] via-[#22D3EE] to-amber-400 transition-all duration-75"
                  style={{ width: `${Math.round(eyeMetrics.intentionalProgress * 100)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Normal blinks ignored: {eyeMetrics.normalBlinksCount}</span>
                <span>Intentional selects: {eyeMetrics.intentionalBlinksCount}</span>
              </div>
              {blinkConfirmedFlash && (
                <div className="px-3 py-1.5 rounded-lg bg-[#20D6C2]/20 border border-[#20D6C2]/50 text-xs font-semibold text-[#2EE5D0]">
                  Intentional Blink Recognized!
                </div>
              )}
            </div>

            {/* Live Gaze Target & Dwell Debugging */}
            <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between gap-2 text-xs">
              <span className="text-slate-300 truncate">
                Target:{' '}
                <strong className="text-[#22D3EE]">
                  {trackingActive
                    ? hoveredTargetLabel || 'Scanning...'
                    : 'Tracking Paused'}
                </strong>
              </span>
              <span className="font-mono text-[#20D6C2] shrink-0">
                Dwell {Math.round(dwellProgress * 100)}% ({settings.gaze_dwell_ms}ms)
              </span>
            </div>

            {/* Calibration Progress */}
            <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center justify-between">
              <div>
                <div className="text-xs font-medium text-slate-300">Gaze Calibration</div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {calibrated && calibrationInfo
                    ? `5-Point Fit Active (Avg error ${calibrationInfo.avgErrorPct}%)`
                    : 'Default center mapping (recalibrate for best accuracy)'}
                </div>
              </div>
              <span
                className={`gv-pill ${
                  calibrated
                    ? 'bg-[#20D6C2]/15 text-[#20D6C2] border-[#20D6C2]/40'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                }`}
              >
                {calibrated && calibrationInfo ? `${calibrationInfo.accuracyPct}%` : 'Pending'}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {cameraStatus === 'connected' ? (
              <button
                type="button"
                onClick={disableCamera}
                className="gv-btn-secondary py-3 text-xs sm:text-sm"
              >
                <CameraOff className="w-4 h-4 text-rose-400" />
                Disable Cam
              </button>
            ) : (
              <button
                type="button"
                onClick={enableCamera}
                className="gv-btn-secondary py-3 text-xs sm:text-sm"
              >
                <Camera className="w-4 h-4 text-[#20D6C2]" />
                Enable Cam
              </button>
            )}

            {trackingActive ? (
              <button
                type="button"
                onClick={stopTracking}
                className="gv-btn-secondary py-3 text-xs sm:text-sm border-amber-400/40 text-amber-200"
              >
                <Square className="w-4 h-4" />
                Pause AI
              </button>
            ) : (
              <button
                type="button"
                onClick={startTracking}
                disabled={aiStatus === 'loading'}
                className="gv-btn-primary py-3 text-xs sm:text-sm"
              >
                <Play className="w-4 h-4" />
                {aiStatus === 'loading' ? 'Loading AI...' : 'Start Tracking'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCalibrationOpen(true)}
              className="gv-btn-secondary py-3 text-xs sm:text-sm border-[#A78BFA]/35 hover:border-[#A78BFA]"
            >
              <Crosshair className="w-4 h-4 text-[#A78BFA]" />
              Recalibrate
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
