import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { EyeTrackingEngine, drawEyeOverlay, fitCalibrationModel } from '../services/eyeTrackingEngine';
import { useAccessibility } from './AccessibilityContext';
import { useAuth } from './AuthContext';
import { apiRequest } from '../services/api';

const EyeTrackingContext = createContext(null);
const CALIBRATION_STORAGE_KEY = 'gv_gaze_calibration_v2';

export function EyeTrackingProvider({ children }) {
  const { settings, updateSettings } = useAccessibility();
  const { user } = useAuth();
  const engineRef = useRef(new EyeTrackingEngine());
  const streamRef = useRef(null);
  const videoElRef = useRef(null);
  const canvasElRef = useRef(null);
  const rafRef = useRef(null);
  const hiddenVideoRef = useRef(null);
  const updateSettingsRef = useRef(updateSettings);

  useEffect(() => {
    updateSettingsRef.current = updateSettings;
  }, [updateSettings]);

  // Target registry for gaze hit-testing across active page
  const targetsRef = useRef(new Map());
  const activeTargetRef = useRef({
    id: null,
    enteredAt: 0,
    triggered: false,
    missedSince: 0,
  });

  // Blink & gesture tracking refs
  const blinkStartRef = useRef(null);
  const blinkOpenGraceRef = useRef(null);
  const lastIntentionalBlinkRef = useRef(0);
  const lastFrameRef = useRef(null);
  const gestureBlinkTimestampsRef = useRef([]); // timestamps of deliberate blinks >= 260ms
  const gestureLongBlinksRef = useRef([]); // timestamps of long blinks >= 900ms
  const lastGestureSosAtRef = useRef(0);

  // Visibility monitoring & learned baseline persistence refs
  const missingSinceRef = useRef(null);
  const notifiedNotVisibleRef = useRef(false);
  const lastCryingSentAtRef = useRef(0);
  const lastSyncedBaselineSamplesRef = useRef(0);
  const lastBaselineSyncAtRef = useRef(0);

  const [cameraStatus, setCameraStatus] = useState('idle');
  const [cameraError, setCameraError] = useState('');
  const [aiStatus, setAiStatus] = useState('idle');
  const [trackingActive, setTrackingActive] = useState(false);
  const [faceDetected, setFaceDetected] = useState(false);
  const [eyesDetected, setEyesDetected] = useState(false);

  const [calibrationInfo, setCalibrationInfo] = useState(() => {
    try {
      const saved = localStorage.getItem(CALIBRATION_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.wx && parsed?.wy) return parsed;
      }
    } catch {
      // Ignore
    }
    return null;
  });

  const calibrated = Boolean(calibrationInfo);
  const [calibrationOpen, setCalibrationOpen] = useState(false);

  useEffect(() => {
    if (calibrationInfo) {
      engineRef.current.setCalibrationModel(calibrationInfo);
    }
  }, [calibrationInfo]);

  useEffect(() => {
    const serverSamples = Number(settings.learned_blink_samples || 0);
    const serverEar = Number(settings.learned_baseline_ear || 0.29);
    if (
      lastSyncedBaselineSamplesRef.current === 0 ||
      serverSamples >= lastSyncedBaselineSamplesRef.current
    ) {
      engineRef.current.setBaselineEAR(serverEar, serverSamples);
      lastSyncedBaselineSamplesRef.current = serverSamples;
    }
  }, [settings.learned_baseline_ear, settings.learned_blink_samples]);

  const [gazePoint, setGazePoint] = useState({ x: 0.5, y: 0.5, direction: 'Center' });
  const [hoveredTargetId, setHoveredTargetId] = useState(null);
  const [hoveredTargetLabel, setHoveredTargetLabel] = useState('');
  const [dwellProgress, setDwellProgress] = useState(0);
  const [eyeMetrics, setEyeMetrics] = useState({
    leftEAR: 0,
    rightEAR: 0,
    baselineEAR: 0.29,
    blinkScore: 0,
    isBlinking: false,
    blinkDurationMs: 0,
    intentionalProgress: 0,
    normalBlinksCount: 0,
    intentionalBlinksCount: 0,
  });
  const [lastIntentionalBlink, setLastIntentionalBlink] = useState(null);
  const [blinkConfirmedFlash, setBlinkConfirmedFlash] = useState(false);

  // Advanced AI module states
  const [gestureState, setGestureState] = useState({
    recentCount: 0,
    detectedLabel: '',
    lastAlert: null,
    lastDelivery: null,
    error: '',
  });
  const [lipState, setLipState] = useState({
    status: 'idle',
    command: null,
    confidence: 0,
    mar: 0,
    isMoving: false,
    feedback: '',
  });
  const [lastLipCommand, setLastLipCommand] = useState(null);
  const clearLastLipCommand = useCallback(() => setLastLipCommand(null), []);
  const [cryingState, setCryingState] = useState({
    possibleCrying: false,
    confidence: 0,
    cues: [],
    lastEvent: null,
  });
  const [visibilityState, setVisibilityState] = useState({
    status: 'standby', // standby | visible | grace_countdown | not_visible | partially_obstructed | camera_disconnected | permission_denied
    graceRemainingSec: 0,
    lastChangedAt: null,
  });

  const blinkListenersRef = useRef(new Set());

  const subscribeIntentionalBlink = useCallback((fn) => {
    blinkListenersRef.current.add(fn);
    return () => blinkListenersRef.current.delete(fn);
  }, []);

  const attachPreviewElements = useCallback((videoEl, canvasEl) => {
    videoElRef.current = videoEl;
    canvasElRef.current = canvasEl;
    if (videoEl && streamRef.current) {
      videoEl.srcObject = streamRef.current;
      videoEl.play().catch(() => {});
    }
  }, []);

  const registerTarget = useCallback((id, el, onActivate, label = '') => {
    if (!el) return;
    targetsRef.current.set(id, { el, onActivate, label: label || id });
  }, []);

  const unregisterTarget = useCallback((id) => {
    targetsRef.current.delete(id);
    if (activeTargetRef.current.id === id) {
      activeTargetRef.current = { id: null, enteredAt: 0, triggered: false, missedSince: 0 };
      setHoveredTargetId(null);
      setHoveredTargetLabel('');
      setDwellProgress(0);
    }
  }, []);

  const ensureHiddenVideo = useCallback(() => {
    if (!hiddenVideoRef.current) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.autoplay = true;
      hiddenVideoRef.current = v;
    }
    return hiddenVideoRef.current;
  }, []);

  const reportVisibilityToBackend = useCallback(
    async (event_type, grace_sec) => {
      if (!user || user.role !== 'patient') return null;
      try {
        return await apiRequest('/api/ai/visibility', {
          method: 'POST',
          body: { event_type, grace_sec },
        });
      } catch {
        return null;
      }
    },
    [user]
  );

  const enableCamera = useCallback(async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraStatus('error');
      setCameraError('Browser MediaDevices webcam API is unavailable in this environment.');
      setVisibilityState({ status: 'camera_disconnected', graceRemainingSec: 0, lastChangedAt: Date.now() });
      reportVisibilityToBackend('camera_disconnected', settings.visibility_grace_sec || 8);
      return false;
    }

    setCameraStatus('requesting');
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });

      streamRef.current = stream;
      // Listen for physical camera unplug / track ended
      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          setCameraStatus('error');
          setCameraError('Webcam was disconnected.');
          setTrackingActive(false);
          setVisibilityState({
            status: 'camera_disconnected',
            graceRemainingSec: 0,
            lastChangedAt: Date.now(),
          });
          reportVisibilityToBackend('camera_disconnected', settings.visibility_grace_sec || 8);
        };
      }

      const hiddenV = ensureHiddenVideo();
      hiddenV.srcObject = stream;
      await hiddenV.play().catch(() => {});

      if (videoElRef.current) {
        videoElRef.current.srcObject = stream;
        await videoElRef.current.play().catch(() => {});
      }

      setCameraStatus('connected');

      setAiStatus('loading');
      try {
        await engineRef.current.initialize();
        setAiStatus('ready');
      } catch (err) {
        console.error('MediaPipe init error:', err);
        setAiStatus('error');
        setCameraError('Camera connected, but FaceLandmarker AI failed to load.');
      }

      return true;
    } catch (err) {
      console.error('Webcam permission error:', err);
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setCameraStatus('denied');
        setCameraError('Webcam permission was denied. Enable camera access or use manual/keyboard controls.');
        setVisibilityState({ status: 'permission_denied', graceRemainingSec: 0, lastChangedAt: Date.now() });
        reportVisibilityToBackend('permission_denied', settings.visibility_grace_sec || 8);
      } else {
        setCameraStatus('error');
        setCameraError(err?.message || 'No accessible webcam device was detected.');
        setVisibilityState({ status: 'camera_disconnected', graceRemainingSec: 0, lastChangedAt: Date.now() });
        reportVisibilityToBackend('camera_disconnected', settings.visibility_grace_sec || 8);
      }
      return false;
    }
  }, [ensureHiddenVideo, reportVisibilityToBackend, settings.visibility_grace_sec]);

  const disableCamera = useCallback(() => {
    setTrackingActive(false);
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.srcObject = null;
    }
    if (hiddenVideoRef.current) {
      hiddenVideoRef.current.srcObject = null;
    }
    if (canvasElRef.current) {
      const ctx = canvasElRef.current.getContext('2d');
      ctx?.clearRect(0, 0, canvasElRef.current.width, canvasElRef.current.height);
    }
    missingSinceRef.current = null;
    notifiedNotVisibleRef.current = false;
    setCameraStatus('idle');
    setFaceDetected(false);
    setEyesDetected(false);
    setHoveredTargetId(null);
    setHoveredTargetLabel('');
    setDwellProgress(0);
    setVisibilityState({ status: 'standby', graceRemainingSec: 0, lastChangedAt: Date.now() });
  }, []);

  const startTracking = useCallback(async () => {
    if (cameraStatus !== 'connected') {
      const ok = await enableCamera();
      if (!ok) return false;
    }
    if (aiStatus !== 'ready') {
      setAiStatus('loading');
      try {
        await engineRef.current.initialize();
        setAiStatus('ready');
      } catch {
        setAiStatus('error');
        return false;
      }
    }
    missingSinceRef.current = null;
    notifiedNotVisibleRef.current = false;
    setTrackingActive(true);
    return true;
  }, [cameraStatus, aiStatus, enableCamera]);

  const stopTracking = useCallback(() => {
    setTrackingActive(false);
    activeTargetRef.current = { id: null, enteredAt: 0, triggered: false, missedSince: 0 };
    missingSinceRef.current = null;
    setHoveredTargetId(null);
    setHoveredTargetLabel('');
    setDwellProgress(0);
    setVisibilityState({ status: 'standby', graceRemainingSec: 0, lastChangedAt: Date.now() });
  }, []);

  const applyCalibrationSamples = useCallback((samples) => {
    const model = fitCalibrationModel(samples);
    if (model) {
      engineRef.current.setCalibrationModel(model);
      setCalibrationInfo(model);
      try {
        localStorage.setItem(CALIBRATION_STORAGE_KEY, JSON.stringify(model));
      } catch {
        // Ignore
      }
      return model;
    }
    return null;
  }, []);

  const resetCalibration = useCallback(() => {
    engineRef.current.resetCalibration();
    setCalibrationInfo(null);
    try {
      localStorage.removeItem(CALIBRATION_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }, []);

  const getLatestRawSample = useCallback(() => lastFrameRef.current, []);

  useEffect(() => {
    if (!lastIntentionalBlink) return;
    setBlinkConfirmedFlash(true);
    const t = setTimeout(() => setBlinkConfirmedFlash(false), 2200);
    return () => clearTimeout(t);
  }, [lastIntentionalBlink]);

  const dispatchSilentGestureSOS = useCallback(
    async (gestureType, patternLabel, confidence) => {
      if (!user || user.role !== 'patient') return;
      const nowMs = Date.now();
      if (nowMs - lastGestureSosAtRef.current < 15000) return;
      lastGestureSosAtRef.current = nowMs;

      try {
        const res = await apiRequest('/api/ai/emergency-gesture', {
          method: 'POST',
          body: {
            gesture_type: gestureType,
            blink_pattern: patternLabel,
            confidence,
            category: 'Immediate Assistance',
          },
        });
        setGestureState({
          recentCount: 0,
          detectedLabel: patternLabel,
          lastAlert: res.alert,
          lastDelivery: res.delivery,
          error: '',
        });
      } catch (err) {
        setGestureState((prev) => ({
          ...prev,
          error: err?.message || 'Gesture SOS failed to reach backend.',
        }));
      }
    },
    [user]
  );

  // Main real-time computer vision loop
  useEffect(() => {
    if (!trackingActive || cameraStatus !== 'connected' || aiStatus !== 'ready') {
      return;
    }

    let cancelled = false;
    const blinkThresholdMs = Number(settings.blink_threshold_ms || 500);
    const dwellDurationMs = Number(settings.gaze_dwell_ms || 2000);
    const graceSec = Number(settings.visibility_grace_sec || 8);
    const cryingCooldownMs = Number(settings.crying_cooldown_sec || 120) * 1000;
    const lipEnabled = Boolean(settings.lip_movement_enabled);
    const cryingEnabled = Boolean(settings.crying_detection_enabled);
    const silentGestureEnabled = Boolean(settings.silent_gesture_enabled);

    const loop = () => {
      if (cancelled) return;
      const hasMountedPreview =
        videoElRef.current &&
        document.body.contains(videoElRef.current) &&
        videoElRef.current.readyState >= 2;
      const sourceVideo = hasMountedPreview ? videoElRef.current : hiddenVideoRef.current;

      if (sourceVideo && sourceVideo.readyState >= 2) {
        const now = performance.now();
        const frame = engineRef.current.processFrame(sourceVideo, now, {
          lipEnabled,
          cryingEnabled,
        });

        if (frame) {
          lastFrameRef.current = frame;
          setFaceDetected(frame.faceDetected);
          setEyesDetected(frame.eyesDetected);

          if (canvasElRef.current && document.body.contains(canvasElRef.current)) {
            if (
              canvasElRef.current.width !== sourceVideo.videoWidth &&
              sourceVideo.videoWidth > 0
            ) {
              canvasElRef.current.width = sourceVideo.videoWidth;
              canvasElRef.current.height = sourceVideo.videoHeight;
            }
            drawEyeOverlay(canvasElRef.current, frame.landmarks, frame);
          }

          // --- 1. VISIBILITY MONITORING ---
          if (!frame.faceDetected || frame.outsideFrame) {
            const nowEpoch = Date.now();
            if (!missingSinceRef.current) {
              missingSinceRef.current = nowEpoch;
            }
            const missingSec = (nowEpoch - missingSinceRef.current) / 1000;
            const remaining = Math.max(0, Math.ceil(graceSec - missingSec));

            if (missingSec >= graceSec) {
              setVisibilityState((prev) =>
                prev.status === 'not_visible'
                  ? prev
                  : { status: 'not_visible', graceRemainingSec: 0, lastChangedAt: nowEpoch }
              );
              if (!notifiedNotVisibleRef.current) {
                notifiedNotVisibleRef.current = true;
                reportVisibilityToBackend('not_visible', graceSec);
              }
            } else {
              setVisibilityState({
                status: frame.outsideFrame ? 'partially_obstructed' : 'grace_countdown',
                graceRemainingSec: remaining,
                lastChangedAt: nowEpoch,
              });
            }
          } else {
            // Face is clearly visible
            if (missingSinceRef.current !== null || notifiedNotVisibleRef.current) {
              const wasNotified = notifiedNotVisibleRef.current;
              missingSinceRef.current = null;
              notifiedNotVisibleRef.current = false;
              setVisibilityState({
                status: 'visible',
                graceRemainingSec: 0,
                lastChangedAt: Date.now(),
              });
              if (wasNotified) {
                reportVisibilityToBackend('visible_restored', graceSec);
              }
            } else {
              setVisibilityState((prev) =>
                prev.status === 'visible'
                  ? prev
                  : { status: 'visible', graceRemainingSec: 0, lastChangedAt: Date.now() }
              );
            }
          }

          if (frame.faceDetected) {
            setGazePoint({
              x: frame.gazeX,
              y: frame.gazeY,
              direction: frame.direction,
            });

            // --- 2. BLINK & SILENT EMERGENCY GESTURE RECOGNITION ---
            let blinkDurationMs = 0;
            let intentionalProgress = 0;
            let triggeredIntentionalBlink = false;

            if (frame.isBlinking) {
              blinkOpenGraceRef.current = null;
              if (!blinkStartRef.current) {
                blinkStartRef.current = now;
              }
              blinkDurationMs = Math.round(now - blinkStartRef.current);
              intentionalProgress = Math.min(1, blinkDurationMs / blinkThresholdMs);

              if (
                blinkDurationMs >= blinkThresholdMs &&
                now - lastIntentionalBlinkRef.current > 1200
              ) {
                triggeredIntentionalBlink = true;
                lastIntentionalBlinkRef.current = now;
                setLastIntentionalBlink({ at: Date.now(), durationMs: blinkDurationMs });
                setEyeMetrics((prev) => ({
                  ...prev,
                  intentionalBlinksCount: prev.intentionalBlinksCount + 1,
                }));
                blinkListenersRef.current.forEach((cb) => cb(blinkDurationMs));
              }
            } else if (blinkStartRef.current) {
              if (!blinkOpenGraceRef.current) {
                blinkOpenGraceRef.current = now;
              }
              const openGap = now - blinkOpenGraceRef.current;
              if (openGap < 90) {
                blinkDurationMs = Math.round(now - blinkStartRef.current);
                intentionalProgress = Math.min(1, blinkDurationMs / blinkThresholdMs);
              } else {
                const closedFor = blinkOpenGraceRef.current - blinkStartRef.current;
                if (closedFor >= 65 && closedFor < 260) {
                  setEyeMetrics((prev) => ({
                    ...prev,
                    normalBlinksCount: prev.normalBlinksCount + 1,
                  }));
                }

                // Silent Emergency Gesture: track intentional blinks with duration + inter-blink gap validation
                const minGestureBlinkMs = Math.max(300, Math.round(blinkThresholdMs * 0.65));
                if (silentGestureEnabled && closedFor >= minGestureBlinkMs && closedFor < 2200) {
                  const epochNow = Date.now();
                  const prevBlinks = gestureBlinkTimestampsRef.current.filter(
                    (t) => epochNow - t <= 4500
                  );
                  if (prevBlinks.length === 0 || epochNow - prevBlinks[prevBlinks.length - 1] >= 150) {
                    gestureBlinkTimestampsRef.current = [...prevBlinks, epochNow];
                  }
                  if (closedFor >= 900) {
                    const prevLongs = gestureLongBlinksRef.current.filter(
                      (t) => epochNow - t <= 3800
                    );
                    if (
                      prevLongs.length === 0 ||
                      epochNow - prevLongs[prevLongs.length - 1] >= 200
                    ) {
                      gestureLongBlinksRef.current = [...prevLongs, epochNow];
                    }
                  }

                  const recent3 = gestureBlinkTimestampsRef.current.length;
                  const recent2Long = gestureLongBlinksRef.current.length;

                  setGestureState((prev) => ({ ...prev, recentCount: recent3 }));

                  if (recent3 >= 3) {
                    gestureBlinkTimestampsRef.current = [];
                    gestureLongBlinksRef.current = [];
                    dispatchSilentGestureSOS(
                      'triple_intentional_blink',
                      '3x Intentional Blink Pattern',
                      0.92
                    );
                  } else if (recent2Long >= 2) {
                    gestureBlinkTimestampsRef.current = [];
                    gestureLongBlinksRef.current = [];
                    dispatchSilentGestureSOS(
                      'double_long_blink',
                      '2x Extended Hold Blink (>900ms)',
                      0.88
                    );
                  }
                }

                blinkStartRef.current = null;
                blinkOpenGraceRef.current = null;
              }
            }

            setEyeMetrics((prev) => ({
              ...prev,
              leftEAR: frame.leftEAR,
              rightEAR: frame.rightEAR,
              baselineEAR: frame.baselineEAR,
              blinkScore: frame.blinkScore,
              isBlinking: frame.isBlinking,
              blinkDurationMs,
              intentionalProgress,
            }));

            // Persist gradual individual blink baseline in Neon PostgreSQL when consented
            if (
              settings.behaviour_learning_enabled &&
              user?.role === 'patient' &&
              Number.isFinite(frame.validBaselineSamples)
            ) {
              const epochNow = Date.now();
              if (
                frame.validBaselineSamples - lastSyncedBaselineSamplesRef.current >= 150 &&
                epochNow - lastBaselineSyncAtRef.current >= 20000
              ) {
                lastSyncedBaselineSamplesRef.current = frame.validBaselineSamples;
                lastBaselineSyncAtRef.current = epochNow;
                updateSettingsRef
                  .current?.({
                    learned_baseline_ear: frame.baselineEAR,
                    learned_blink_samples: frame.validBaselineSamples,
                  })
                  .catch(() => {});
              }
            }

            // --- 3. EXPERIMENTAL LIP MOVEMENT COMMUNICATION ---
            if (frame.lipAnalysis) {
              setLipState(frame.lipAnalysis);
              if (frame.lipAnalysis.status === 'recognized' && frame.lipAnalysis.command) {
                setLastLipCommand({
                  command: frame.lipAnalysis.command,
                  confidence: frame.lipAnalysis.confidence,
                  at: Date.now(),
                });
              }
            }

            // --- 4. AI CRYING GESTURE DETECTION (NON-DIAGNOSTIC) ---
            if (frame.cryingAnalysis) {
              setCryingState((prev) => ({
                ...prev,
                possibleCrying: frame.cryingAnalysis.possibleCrying,
                confidence: frame.cryingAnalysis.confidence,
                cues: frame.cryingAnalysis.cues,
              }));
              const epochNow = Date.now();
              if (
                frame.cryingAnalysis.possibleCrying &&
                user?.role === 'patient' &&
                epochNow - lastCryingSentAtRef.current >= cryingCooldownMs
              ) {
                lastCryingSentAtRef.current = epochNow;
                apiRequest('/api/ai/crying', {
                  method: 'POST',
                  body: {
                    confidence: frame.cryingAnalysis.confidence,
                    cues: frame.cryingAnalysis.cues,
                  },
                })
                  .then((res) => {
                    if (res?.event) {
                      setCryingState((prev) => ({ ...prev, lastEvent: res.event }));
                    }
                  })
                  .catch(() => {});
              }
            }

            // --- 5. GAZE HIT-TESTING & DWELL SELECTION ---
            const activeDialog = document.querySelector('[role="dialog"]');
            const px = frame.gazeX * window.innerWidth;
            const py = frame.gazeY * window.innerHeight;
            let matchedId = null;
            let matchedEntry = null;

            if (!calibrationOpen) {
              if (!activeDialog && !frame.isBlinking) {
                if (frame.gazeY > 0.91) {
                  window.scrollBy({ top: 6, behavior: 'auto' });
                } else if (frame.gazeY < 0.09) {
                  window.scrollBy({ top: -6, behavior: 'auto' });
                }
              }

              for (const [id, entry] of targetsRef.current.entries()) {
                if (!entry.el || !document.body.contains(entry.el)) continue;
                if (activeDialog && !activeDialog.contains(entry.el)) continue;
                const rect = entry.el.getBoundingClientRect();
                if (rect.width === 0 || rect.height === 0) continue;
                if (
                  px >= rect.left - 12 &&
                  px <= rect.right + 12 &&
                  py >= rect.top - 12 &&
                  py <= rect.bottom + 12
                ) {
                  matchedId = id;
                  matchedEntry = entry;
                  break;
                }
              }
            }

            if (matchedId) {
              activeTargetRef.current.missedSince = 0;

              if (activeTargetRef.current.id !== matchedId) {
                activeTargetRef.current = {
                  id: matchedId,
                  enteredAt: now,
                  triggered: false,
                  missedSince: 0,
                };
                setHoveredTargetId(matchedId);
                setHoveredTargetLabel(matchedEntry.label || matchedId);
                setDwellProgress(0);
              } else {
                const elapsed = now - activeTargetRef.current.enteredAt;
                const progress = activeTargetRef.current.triggered
                  ? 1
                  : Math.min(1, elapsed / dwellDurationMs);
                setDwellProgress(progress);

                if (
                  (progress >= 1 || triggeredIntentionalBlink) &&
                  !activeTargetRef.current.triggered
                ) {
                  activeTargetRef.current.triggered = true;
                  setDwellProgress(1);
                  matchedEntry?.onActivate?.(
                    triggeredIntentionalBlink ? 'eye_gaze_blink' : 'eye_gaze_dwell'
                  );
                }
              }
            } else if (activeTargetRef.current.id !== null) {
              if (!activeTargetRef.current.missedSince) {
                activeTargetRef.current.missedSince = now;
              } else if (now - activeTargetRef.current.missedSince >= 130) {
                activeTargetRef.current = {
                  id: null,
                  enteredAt: 0,
                  triggered: false,
                  missedSince: 0,
                };
                setHoveredTargetId(null);
                setHoveredTargetLabel('');
                setDwellProgress(0);
              }
            }
          }
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      cancelled = true;
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [
    trackingActive,
    cameraStatus,
    aiStatus,
    calibrationOpen,
    settings.blink_threshold_ms,
    settings.gaze_dwell_ms,
    settings.visibility_grace_sec,
    settings.crying_cooldown_sec,
    settings.lip_movement_enabled,
    settings.crying_detection_enabled,
    settings.silent_gesture_enabled,
    settings.behaviour_learning_enabled,
    user,
    dispatchSilentGestureSOS,
    reportVisibilityToBackend,
  ]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  return (
    <EyeTrackingContext.Provider
      value={{
        cameraStatus,
        cameraError,
        aiStatus,
        trackingActive,
        faceDetected,
        eyesDetected,
        calibrated,
        calibrationInfo,
        calibrationOpen,
        setCalibrationOpen,
        gazePoint,
        hoveredTargetId,
        hoveredTargetLabel,
        dwellProgress,
        eyeMetrics,
        lastIntentionalBlink,
        blinkConfirmedFlash,
        gestureState,
        lipState,
        lastLipCommand,
        clearLastLipCommand,
        cryingState,
        visibilityState,
        enableCamera,
        disableCamera,
        startTracking,
        stopTracking,
        attachPreviewElements,
        registerTarget,
        unregisterTarget,
        applyCalibrationSamples,
        resetCalibration,
        getLatestRawSample,
        subscribeIntentionalBlink,
      }}
    >
      {children}
    </EyeTrackingContext.Provider>
  );
}

export function useEyeTracking() {
  const ctx = useContext(EyeTrackingContext);
  if (!ctx) throw new Error('useEyeTracking must be used inside EyeTrackingProvider');
  return ctx;
}
