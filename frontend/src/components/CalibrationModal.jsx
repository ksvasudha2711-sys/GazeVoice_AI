import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, CheckCircle2, X, Sparkles } from 'lucide-react';
import { useEyeTracking } from '../context/EyeTrackingContext';

const CALIBRATION_POINTS = [
  { id: 'center', label: 'Center', x: 0.5, y: 0.5 },
  { id: 'top-left', label: 'Top Left', x: 0.14, y: 0.18 },
  { id: 'top-right', label: 'Top Right', x: 0.86, y: 0.18 },
  { id: 'bottom-left', label: 'Bottom Left', x: 0.14, y: 0.82 },
  { id: 'bottom-right', label: 'Bottom Right', x: 0.86, y: 0.82 },
];

export default function CalibrationModal() {
  const {
    calibrationOpen,
    setCalibrationOpen,
    cameraStatus,
    trackingActive,
    faceDetected,
    enableCamera,
    startTracking,
    getLatestRawSample,
    applyCalibrationSamples,
  } = useEyeTracking();

  const [stepIdx, setStepIdx] = useState(0);
  const [capturing, setCapturing] = useState(false);
  const [autoProgress, setAutoProgress] = useState(0);
  const [samples, setSamples] = useState([]);
  const [fitResult, setFitResult] = useState(null);
  const [statusMessage, setStatusMessage] = useState(
    'Look directly at each glowing target dot — calibration auto-captures hands-free.'
  );
  const [done, setDone] = useState(false);

  const capturingRef = useRef(false);
  const samplesRef = useRef([]);

  useEffect(() => {
    if (!calibrationOpen) return;
    setStepIdx(0);
    setSamples([]);
    samplesRef.current = [];
    setDone(false);
    setFitResult(null);
    setCapturing(false);
    capturingRef.current = false;
    setAutoProgress(0);
    setStatusMessage(
      'Look steadily at the glowing cyan dot. Auto-capture starts as soon as your eyes are detected.'
    );

    let active = true;
    (async () => {
      if (!active) return;
      if (cameraStatus !== 'connected') {
        await enableCamera();
      }
      if (active) {
        await startTracking();
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calibrationOpen]);

  const currentPoint = CALIBRATION_POINTS[stepIdx];

  const handleCapturePoint = async () => {
    if (capturingRef.current || done) return;
    capturingRef.current = true;
    setCapturing(true);
    setStatusMessage(`Hold your gaze steady on ${currentPoint.label}...`);

    const collected = [];
    for (let i = 0; i < 16; i++) {
      await new Promise((r) => setTimeout(r, 55));
      setAutoProgress(Math.round(((i + 1) / 16) * 100));
      const frame = getLatestRawSample();
      if (frame && frame.faceDetected && !frame.isBlinking && typeof frame.rawX === 'number') {
        collected.push(frame);
      }
    }

    if (collected.length < 4) {
      capturingRef.current = false;
      setCapturing(false);
      setAutoProgress(0);
      setStatusMessage(
        'Open eyes not detected clearly. Keep eyes open and look at the dot.'
      );
      return;
    }

    // Trim outliers by taking median-centered mean
    const sortedX = [...collected].sort((a, b) => a.rawX - b.rawX);
    const sortedY = [...collected].sort((a, b) => a.rawY - b.rawY);
    const trimStart = Math.floor(collected.length * 0.2);
    const trimEnd = Math.ceil(collected.length * 0.8);
    const sliceX = sortedX.slice(trimStart, trimEnd);
    const sliceY = sortedY.slice(trimStart, trimEnd);

    const avgRawX = sliceX.reduce((acc, f) => acc + f.rawX, 0) / Math.max(1, sliceX.length);
    const avgRawY = sliceY.reduce((acc, f) => acc + f.rawY, 0) / Math.max(1, sliceY.length);

    const nextSamples = [
      ...samplesRef.current,
      {
        rawX: avgRawX,
        rawY: avgRawY,
        targetX: currentPoint.x,
        targetY: currentPoint.y,
      },
    ];
    samplesRef.current = nextSamples;
    setSamples(nextSamples);
    capturingRef.current = false;
    setCapturing(false);
    setAutoProgress(0);

    if (stepIdx + 1 < CALIBRATION_POINTS.length) {
      setStepIdx(stepIdx + 1);
      setStatusMessage(
        `Point ${stepIdx + 1}/5 captured! Now look at ${CALIBRATION_POINTS[stepIdx + 1].label}.`
      );
    } else {
      const model = applyCalibrationSamples(nextSamples);
      if (model) {
        setFitResult(model);
        setDone(true);
        setStatusMessage(
          `5-point calibration complete! Measured mapping fit: ${model.accuracyPct}% (avg error ${model.avgErrorPct}%).`
        );
      } else {
        setStatusMessage(
          'Calibration needs wider eye movement across targets. Retrying from Center...'
        );
        setStepIdx(0);
        samplesRef.current = [];
        setSamples([]);
      }
    }
  };

  // Hands-free automatic dwell countdown for each calibration point
  useEffect(() => {
    if (!calibrationOpen || done || !trackingActive || !faceDetected || capturing) return;

    let cancelled = false;
    const settleTimer = setTimeout(() => {
      if (!cancelled) {
        handleCapturePoint();
      }
    }, 1050);

    return () => {
      cancelled = true;
      clearTimeout(settleTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calibrationOpen, done, trackingActive, faceDetected, stepIdx]);

  if (!calibrationOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#070C16]/95 backdrop-blur-xl flex flex-col items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Eye-Gaze Calibration"
    >
      {/* Target Dots across viewport */}
      {!done && (
        <button
          type="button"
          onClick={handleCapturePoint}
          aria-label={`Calibration target ${currentPoint.label}`}
          className="fixed z-20 -translate-x-1/2 -translate-y-1/2 group focus:outline-none"
          style={{ left: `${currentPoint.x * 100}%`, top: `${currentPoint.y * 100}%` }}
        >
          <span className="absolute inset-0 rounded-full bg-[#20D6C2]/30 animate-pulse-ring" />
          <span className="relative flex items-center justify-center w-16 h-16 rounded-full bg-[#0B1220] border-2 border-[#22D3EE] shadow-cyan-glow group-hover:scale-110 transition-transform">
            <span className="w-4 h-4 rounded-full bg-[#20D6C2]" />
            {capturing && (
              <span className="absolute -bottom-6 text-[11px] font-mono font-bold text-[#20D6C2] whitespace-nowrap">
                {autoProgress}%
              </span>
            )}
          </span>
        </button>
      )}

      {/* Center Control Card */}
      <div className="gv-card max-w-lg w-full p-7 text-center relative z-10 border-[#20D6C2]/30">
        <button
          type="button"
          onClick={() => setCalibrationOpen(false)}
          aria-label="Close calibration"
          className="absolute top-4 right-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mx-auto w-12 h-12 rounded-2xl bg-[#20D6C2]/15 border border-[#20D6C2]/35 flex items-center justify-center mb-4">
          {done ? (
            <CheckCircle2 className="w-6 h-6 text-[#20D6C2]" />
          ) : (
            <Crosshair className="w-6 h-6 text-[#22D3EE]" />
          )}
        </div>

        <h2 className="font-display text-2xl font-bold text-white mb-2">
          {done ? 'Calibration Complete' : 'Hands-Free 5-Point Calibration'}
        </h2>
        <p className="text-sm text-slate-300 mb-5">{statusMessage}</p>

        {/* Progress Bar */}
        <div className="mb-5">
          <div className="flex justify-between text-xs text-slate-400 mb-2">
            <span>
              {done && fitResult
                ? `Fit Accuracy: ${fitResult.accuracyPct}%`
                : faceDetected
                ? `Target: ${currentPoint.label}`
                : 'Waiting for face detection...'}
            </span>
            <span>
              {done ? CALIBRATION_POINTS.length : samples.length} / {CALIBRATION_POINTS.length} points
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-[#20D6C2] to-[#A78BFA] transition-all duration-300"
              style={{
                width: `${((done ? CALIBRATION_POINTS.length : samples.length) / CALIBRATION_POINTS.length) * 100}%`,
              }}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {!done ? (
            <button
              type="button"
              onClick={handleCapturePoint}
              disabled={capturing}
              className="gv-btn-primary px-6 py-3"
            >
              <Sparkles className="w-4 h-4" />
              {capturing ? `Sampling (${autoProgress}%)...` : `Capture ${currentPoint.label} Now`}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setCalibrationOpen(false)}
              className="gv-btn-primary px-7 py-3"
            >
              Start Eye-Only Communication
            </button>
          )}
          <button
            type="button"
            onClick={() => setCalibrationOpen(false)}
            className="gv-btn-secondary"
          >
            {done ? 'Close' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
}
