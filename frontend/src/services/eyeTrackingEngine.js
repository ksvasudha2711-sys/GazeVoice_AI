import { FilesetResolver, FaceLandmarker } from '@mediapipe/tasks-vision';

// MediaPipe FaceMesh / FaceLandmarker key landmark indices
export const LEFT_EYE_INDICES = [362, 385, 386, 387, 263, 373, 374, 380];
export const RIGHT_EYE_INDICES = [33, 160, 159, 158, 133, 153, 145, 144];
export const LEFT_IRIS_INDICES = [473, 474, 475, 476, 477];
export const RIGHT_IRIS_INDICES = [468, 469, 470, 471, 472];
export const LIPS_OUTER_INDICES = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

function dist(a, b, aspect = 1) {
  const dx = (a.x - b.x) * aspect;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function solveLinear3x3(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let i = 0; i < 3; i++) {
    let maxRow = i;
    for (let r = i + 1; r < 3; r++) {
      if (Math.abs(M[r][i]) > Math.abs(M[maxRow][i])) maxRow = r;
    }
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    const pivot = M[i][i];
    if (Math.abs(pivot) < 1e-8) return null;
    for (let j = i; j < 4; j++) M[i][j] /= pivot;
    for (let r = 0; r < 3; r++) {
      if (r === i) continue;
      const factor = M[r][i];
      for (let j = i; j < 4; j++) M[r][j] -= factor * M[i][j];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

export function fitCalibrationModel(samples) {
  if (!samples || samples.length < 4) return null;
  const A = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const bx = [0, 0, 0];
  const by = [0, 0, 0];

  for (const s of samples) {
    const f = [1, s.rawX, s.rawY];
    for (let i = 0; i < 3; i++) {
      bx[i] += f[i] * s.targetX;
      by[i] += f[i] * s.targetY;
      for (let j = 0; j < 3; j++) {
        A[i][j] += f[i] * f[j];
      }
    }
  }

  A[0][0] += 1e-4;
  A[1][1] += 1e-4;
  A[2][2] += 1e-4;

  const wx = solveLinear3x3(A, bx);
  const wy = solveLinear3x3(A, by);
  if (!wx || !wy) return null;

  let totalErr = 0;
  for (const s of samples) {
    const px = clamp(wx[0] + wx[1] * s.rawX + wx[2] * s.rawY, 0, 1);
    const py = clamp(wy[0] + wy[1] * s.rawX + wy[2] * s.rawY, 0, 1);
    totalErr += Math.hypot(px - s.targetX, py - s.targetY);
  }
  const avgErrorPct = Math.round((totalErr / samples.length) * 1000) / 10;
  const accuracyPct = Math.max(0, Math.min(99.5, Math.round((100 - avgErrorPct) * 10) / 10));

  return {
    wx,
    wy,
    avgErrorPct,
    accuracyPct,
    pointCount: samples.length,
  };
}

export class EyeTrackingEngine {
  constructor() {
    this.landmarker = null;
    this.loadingPromise = null;
    this.calibrationModel = null;
    this.lastTimestampMs = -1;
    this.smoothedX = 0.5;
    this.smoothedY = 0.5;
    this.baselineEAR = 0.29;
    this.validBaselineSamples = 0;
    this.baselineMAR = 0.08;
    this.wasBlinking = false;
    this.gazeHistory = [];

    // Lip movement tracking window (rolling ~1.6s)
    this.lipSamples = [];
    this.lipStreak = { command: null, count: 0 };
    this.lastLipCommandAt = -Infinity;

    // Crying multi-cue confirmation window (rolling 4.0s)
    this.cryingWindow = [];
    this.lastCryingEmitAt = -Infinity;
  }
async initialize() {
  if (this.landmarker) return this.landmarker;
  if (this.loadingPromise) return this.loadingPromise;

  this.loadingPromise = (async () => {
    try {
      const base = import.meta.env.BASE_URL;

      const vision = await FilesetResolver.forVisionTasks(
        `${base}mediapipe/wasm`
      );

      const options = {
        baseOptions: {
          modelAssetPath: `${base}mediapipe/face_landmarker.task`,
          delegate: 'GPU',
        },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      };

      try {
        this.landmarker = await FaceLandmarker.createFromOptions(
          vision,
          options
        );
      } catch (gpuError) {
        console.warn('GPU initialization failed. Trying CPU.', gpuError);

        this.landmarker = await FaceLandmarker.createFromOptions(
          vision,
          {
            ...options,
            baseOptions: {
              ...options.baseOptions,
              delegate: 'CPU',
            },
          }
        );
      }

      console.log('MediaPipe FaceLandmarker initialized successfully.');
      return this.landmarker;
    } catch (error) {
      this.loadingPromise = null;
      console.error('MediaPipe initialization failed:', error);
      throw error;
    }
  })();

  return this.loadingPromise;
}

  setCalibrationModel(model) {
    this.calibrationModel = model;
  }

  setBaselineEAR(ear, samples = 0) {
    const num = Number(ear);
    if (Number.isFinite(num) && num >= 0.21 && num <= 0.39) {
      this.baselineEAR = num;
    }
    const s = Number(samples);
    if (Number.isFinite(s) && s >= 0) {
      this.validBaselineSamples = Math.floor(s);
    }
  }

  resetCalibration() {
    this.calibrationModel = null;
  }

  analyzeLips(landmarks, blendMap, aspect, nowMs) {
    const upperInner = landmarks[13];
    const lowerInner = landmarks[14];
    const leftCorner = landmarks[61];
    const rightCorner = landmarks[291];
    const leftCheek = landmarks[234];
    const rightCheek = landmarks[454];

    const mouthWidth = Math.max(1e-4, dist(leftCorner, rightCorner, aspect));
    const faceWidth = Math.max(1e-4, dist(leftCheek, rightCheek, aspect));
    const mouthGap = dist(upperInner, lowerInner, aspect);

    const mar = mouthGap / mouthWidth; // Mouth Aspect Ratio
    const widthRatio = mouthWidth / faceWidth;
    const jawOpen = blendMap.jawOpen || 0;
    const mouthPucker = blendMap.mouthPucker || 0;
    const mouthSmile = ((blendMap.mouthSmileLeft || 0) + (blendMap.mouthSmileRight || 0)) / 2;

    this.lipSamples.push({
      t: nowMs,
      mar,
      widthRatio,
      jawOpen,
      mouthPucker,
      mouthSmile,
    });
    this.lipSamples = this.lipSamples.filter((s) => nowMs - s.t <= 1600);

    const netMar = Math.max(0, mar - this.baselineMAR);
    const isMoving =
      netMar > 0.06 || mar > 0.14 || jawOpen > 0.18 || mouthPucker > 0.35 || mouthSmile > 0.38;

    if (!isMoving && mar >= 0.02 && mar <= 0.16 && jawOpen < 0.10) {
      this.baselineMAR = clamp(this.baselineMAR * 0.96 + mar * 0.04, 0.03, 0.14);
    }

    if (this.lipSamples.length < 10) {
      return {
        isMoving,
        status: 'idle',
        command: null,
        confidence: 0,
        mar: Number(mar.toFixed(2)),
        feedback: '',
      };
    }

    const recent = this.lipSamples.filter((s) => nowMs - s.t <= 850);
    const avgMar = recent.reduce((a, s) => a + s.mar, 0) / Math.max(1, recent.length);
    const avgNetMar =
      recent.reduce((a, s) => a + Math.max(0, s.mar - this.baselineMAR), 0) /
      Math.max(1, recent.length);
    const avgJaw = recent.reduce((a, s) => a + s.jawOpen, 0) / Math.max(1, recent.length);
    const avgPucker = recent.reduce((a, s) => a + s.mouthPucker, 0) / Math.max(1, recent.length);
    const avgSmile = recent.reduce((a, s) => a + s.mouthSmile, 0) / Math.max(1, recent.length);

    let command = null;
    let confidence = 0;

    // Distinct predefined lip gestures relative to resting baselineMAR (never guess speech)
    if (avgJaw > 0.48 || avgNetMar > 0.34) {
      command = 'HELP';
      confidence = Math.min(0.95, 0.55 + Math.max(avgJaw, avgNetMar) * 0.55);
    } else if (avgPucker > 0.52 && avgMar >= 0.09 && avgMar <= 0.36) {
      command = 'WATER';
      confidence = Math.min(0.92, 0.48 + avgPucker * 0.55);
    } else if (avgSmile > 0.50 && avgJaw < 0.25) {
      command = 'YES';
      confidence = Math.min(0.90, 0.45 + avgSmile * 0.55);
    } else {
      // Check repeated rapid mouth open/close cycles for PAIN
      let transitions = 0;
      let prevOpen = this.lipSamples[0].mar - this.baselineMAR > 0.14;
      for (const s of this.lipSamples) {
        const curOpen = s.mar - this.baselineMAR > 0.14;
        if (curOpen !== prevOpen) {
          transitions += 1;
          prevOpen = curOpen;
        }
      }
      if (transitions >= 4) {
        command = 'PAIN';
        confidence = Math.min(0.86, 0.58 + transitions * 0.05);
      }
    }

    if (command && confidence >= 0.70) {
      if (this.lipStreak.command === command) {
        this.lipStreak.count += 1;
      } else {
        this.lipStreak = { command, count: 1 };
      }
    } else {
      this.lipStreak = { command: null, count: 0 };
    }

    const canTrigger = nowMs - this.lastLipCommandAt > 4500;
    if (command && confidence >= 0.70 && this.lipStreak.count >= 7 && canTrigger) {
      this.lastLipCommandAt = nowMs;
      this.lipStreak = { command: null, count: 0 };
      return {
        isMoving,
        status: 'recognized',
        command,
        confidence: Number(confidence.toFixed(2)),
        mar: Number(mar.toFixed(2)),
        feedback: `Gesture matched ${command}. Please confirm or cancel.`,
      };
    }

    return {
      isMoving,
      status: isMoving ? 'unclear' : 'idle',
      command: null,
      confidence: Number(confidence.toFixed(2)),
      mar: Number(mar.toFixed(2)),
      feedback: isMoving
        ? this.lipStreak.count > 0
          ? `Hold ${this.lipStreak.command} gesture steady...`
          : 'Mouth movement unclear — hold WATER, HELP, YES, or PAIN clearly, or use Eye Gaze.'
        : '',
    };
  }

  analyzeCryingCues(landmarks, blendMap, avgEAR, isBlinking, nowMs) {
    const squintScore =
      ((blendMap.eyeSquintLeft || 0) + (blendMap.eyeSquintRight || 0)) / 2;
    const browDownScore =
      ((blendMap.browDownLeft || 0) + (blendMap.browDownRight || 0)) / 2;
    const browInnerUp = blendMap.browInnerUp || 0;
    const frownScore =
      ((blendMap.mouthFrownLeft || 0) + (blendMap.mouthFrownRight || 0)) / 2;

    // Landmark geometry backup for brow & mouth corners
    const leftBrow = landmarks[107];
    const rightBrow = landmarks[336];
    const noseBridge = landmarks[168];
    const browSpacing = dist(leftBrow, rightBrow);
    const faceWidth = Math.max(1e-4, dist(landmarks[234], landmarks[454]));
    const browPinchRatio = browSpacing / faceWidth;

    const mouthCenterY = landmarks[14].y;
    const cornersDrop =
      ((landmarks[61].y - mouthCenterY) + (landmarks[291].y - mouthCenterY)) / 2;

    const eyeCue = isBlinking || avgEAR < this.baselineEAR * 0.78 || squintScore > 0.42;
    const browCue = browDownScore > 0.36 || browInnerUp > 0.42 || browPinchRatio < 0.16;
    const mouthDistressCue = frownScore > 0.30 || cornersDrop > 0.014;

    const activeCueCount = [eyeCue, browCue, mouthDistressCue].filter(Boolean).length;
    this.cryingWindow.push({
      t: nowMs,
      eyeCue,
      browCue,
      mouthDistressCue,
      activeCueCount,
    });
    // 4.0 second confirmation window
    this.cryingWindow = this.cryingWindow.filter((s) => nowMs - s.t <= 4000);

    if (this.cryingWindow.length < 18) {
      return { possibleCrying: false, confidence: 0, cues: [] };
    }

    const multiCueFrames = this.cryingWindow.filter((s) => s.activeCueCount >= 2).length;
    const ratio = multiCueFrames / this.cryingWindow.length;

    const eyeFreq = this.cryingWindow.filter((s) => s.eyeCue).length / this.cryingWindow.length;
    const browFreq = this.cryingWindow.filter((s) => s.browCue).length / this.cryingWindow.length;
    const mouthFreq =
      this.cryingWindow.filter((s) => s.mouthDistressCue).length / this.cryingWindow.length;

    const cues = [];
    if (eyeFreq >= 0.45) cues.push('Repeated eye closure / squinting');
    if (browFreq >= 0.45) cues.push('Brow furrow / distress contraction');
    if (mouthFreq >= 0.45) cues.push('Downward mouth / lip tension');

    const confidence = clamp(ratio * 0.7 + cues.length * 0.1, 0, 0.94);
    const possibleCrying = ratio >= 0.60 && cues.length >= 2 && confidence >= 0.62;

    return {
      possibleCrying,
      confidence: Number(confidence.toFixed(2)),
      cues,
    };
  }

  processFrame(videoEl, timestampMs, options = {}) {
    if (!this.landmarker || !videoEl || videoEl.readyState < 2) {
      return null;
    }

    const rawTs = Number.isFinite(timestampMs) ? Math.round(timestampMs) : Math.round(performance.now());
    const safeTs = Math.max(rawTs, this.lastTimestampMs + 1);
    this.lastTimestampMs = safeTs;

    let result;
    try {
      result = this.landmarker.detectForVideo(videoEl, safeTs);
    } catch (err) {
      console.warn('MediaPipe frame detection warning:', err?.message || err);
      return null;
    }
    const landmarks = result?.faceLandmarks?.[0];
    if (!landmarks || landmarks.length < 468) {
      return {
        faceDetected: false,
        eyesDetected: false,
        partialOcclusion: false,
        outsideFrame: false,
        landmarks: null,
      };
    }

    // Check if face landmarks are clipped near frame edge or partially outside frame
    const keyPts = [landmarks[1], landmarks[33], landmarks[263], landmarks[13], landmarks[14]];
    const outsideFrame = keyPts.some(
      (p) => p.x < 0.03 || p.x > 0.97 || p.y < 0.03 || p.y > 0.97
    );

    const aspect =
      videoEl.videoWidth && videoEl.videoHeight
        ? videoEl.videoWidth / videoEl.videoHeight
        : 4 / 3;

    const leftEAR =
      (dist(landmarks[386], landmarks[374], aspect) +
        dist(landmarks[385], landmarks[380], aspect)) /
      (2 * Math.max(1e-5, dist(landmarks[362], landmarks[263], aspect)));
    const rightEAR =
      (dist(landmarks[159], landmarks[145], aspect) +
        dist(landmarks[160], landmarks[144], aspect)) /
      (2 * Math.max(1e-5, dist(landmarks[33], landmarks[133], aspect)));

    const blendMap = {};
    const categories = result?.faceBlendshapes?.[0]?.categories;
    if (categories) {
      for (const c of categories) {
        blendMap[c.categoryName] = c.score;
      }
    }

    const avgEAR = (leftEAR + rightEAR) / 2;
    const avgBlendBlink = ((blendMap.eyeBlinkLeft || 0) + (blendMap.eyeBlinkRight || 0)) / 2;
    const hasIris = landmarks.length >= 478;

    // Learn individual resting EAR baseline using valid, unobstructed, open-eye symmetric samples only
    if (
      !outsideFrame &&
      hasIris &&
      avgBlendBlink < 0.18 &&
      avgEAR >= 0.18 &&
      avgEAR <= 0.45 &&
      Math.abs(leftEAR - rightEAR) <= 0.10
    ) {
      this.baselineEAR = clamp(this.baselineEAR * 0.98 + avgEAR * 0.02, 0.22, 0.38);
      this.validBaselineSamples += 1;
    }

    const enterBlinkThresholdEAR = Math.max(0.195, this.baselineEAR * 0.72);
    const exitBlinkThresholdEAR = Math.max(0.22, this.baselineEAR * 0.79);

    let isBlinking;
    if (!this.wasBlinking) {
      isBlinking = avgEAR < enterBlinkThresholdEAR || avgBlendBlink > 0.46;
    } else {
      isBlinking = avgEAR < exitBlinkThresholdEAR || avgBlendBlink > 0.34;
    }

    const isClosingOrBlinking =
      isBlinking || avgEAR < this.baselineEAR * 0.82 || avgBlendBlink > 0.32;

    let rawX = 0.5;
    let rawY = 0.5;

    if (hasIris) {
      const rIris = landmarks[468];
      const lIris = landmarks[473];

      const rMinX = Math.min(landmarks[33].x, landmarks[133].x);
      const rMaxX = Math.max(landmarks[33].x, landmarks[133].x);
      const lMinX = Math.min(landmarks[362].x, landmarks[263].x);
      const lMaxX = Math.max(landmarks[362].x, landmarks[263].x);

      const rRatioX = (rIris.x - rMinX) / Math.max(1e-4, rMaxX - rMinX);
      const lRatioX = (lIris.x - lMinX) / Math.max(1e-4, lMaxX - lMinX);

      const rCornerMidY = (landmarks[33].y + landmarks[133].y) / 2;
      const lCornerMidY = (landmarks[362].y + landmarks[263].y) / 2;
      const rEyeWidth = Math.max(1e-4, dist(landmarks[33], landmarks[133], aspect));
      const lEyeWidth = Math.max(1e-4, dist(landmarks[362], landmarks[263], aspect));
      const rVertOffset = (rIris.y - rCornerMidY) / rEyeWidth;
      const lVertOffset = (lIris.y - lCornerMidY) / lEyeWidth;
      const irisVert = (rVertOffset + lVertOffset) / 2;

      const noseTip = landmarks[1];
      const leftCheek = landmarks[234];
      const rightCheek = landmarks[454];
      const forehead = landmarks[10];
      const chin = landmarks[152];
      const faceWidth = Math.max(1e-4, Math.abs(rightCheek.x - leftCheek.x));
      const faceHeight = Math.max(1e-4, Math.abs(chin.y - forehead.y));
      const headYaw = (noseTip.x - (leftCheek.x + rightCheek.x) / 2) / faceWidth;
      const headPitch = (noseTip.y - (forehead.y + chin.y) / 2) / faceHeight;

      const irisMirroredX = 1 - (rRatioX + lRatioX) / 2;
      rawX = clamp(irisMirroredX - headYaw * 0.75, 0, 1);
      rawY = clamp(0.5 + irisVert * 2.4 + (headPitch - 0.04) * 1.4, 0, 1);
    }

    let gazeX;
    let gazeY;
    if (this.calibrationModel) {
      const { wx, wy } = this.calibrationModel;
      gazeX = clamp(wx[0] + wx[1] * rawX + wx[2] * rawY, 0.02, 0.98);
      gazeY = clamp(wy[0] + wy[1] * rawX + wy[2] * rawY, 0.02, 0.98);
    } else {
      gazeX = clamp(0.5 + (rawX - 0.5) * 2.4, 0.03, 0.97);
      gazeY = clamp(0.5 + (rawY - 0.5) * 2.4, 0.03, 0.97);
    }

    if (!isClosingOrBlinking) {
      const alpha = 0.30;
      this.smoothedX = this.smoothedX + alpha * (gazeX - this.smoothedX);
      this.smoothedY = this.smoothedY + alpha * (gazeY - this.smoothedY);
      this.gazeHistory.push({ x: this.smoothedX, y: this.smoothedY });
      if (this.gazeHistory.length > 5) {
        this.gazeHistory.shift();
      }
    } else if (!this.wasBlinking && this.gazeHistory.length > 0) {
      const stable = this.gazeHistory[0];
      this.smoothedX = stable.x;
      this.smoothedY = stable.y;
    }

    this.wasBlinking = isBlinking;

    const dx = this.smoothedX - 0.5;
    const dy = this.smoothedY - 0.5;
    let direction = 'Center';
    if (Math.abs(dx) > 0.12 || Math.abs(dy) > 0.12) {
      const v = dy < -0.12 ? 'Up' : dy > 0.12 ? 'Down' : '';
      const h = dx < -0.12 ? 'Left' : dx > 0.12 ? 'Right' : '';
      direction = [v, h].filter(Boolean).join('-') || 'Center';
    }

    // Optional experimental Lip Movement & Crying cues
    const lipAnalysis = options.lipEnabled
      ? this.analyzeLips(landmarks, blendMap, aspect, safeTs)
      : null;

    const cryingAnalysis = options.cryingEnabled
      ? this.analyzeCryingCues(landmarks, blendMap, avgEAR, isBlinking, safeTs)
      : null;

    return {
      faceDetected: true,
      eyesDetected: hasIris,
      outsideFrame,
      partialOcclusion: outsideFrame,
      landmarks,
      leftEAR: Number(leftEAR.toFixed(3)),
      rightEAR: Number(rightEAR.toFixed(3)),
      baselineEAR: Number(this.baselineEAR.toFixed(3)),
      validBaselineSamples: this.validBaselineSamples,
      blinkScore: Number(avgBlendBlink.toFixed(2)),
      isBlinking,
      rawX,
      rawY,
      gazeX: this.smoothedX,
      gazeY: this.smoothedY,
      direction,
      lipAnalysis,
      cryingAnalysis,
    };
  }
}

export function drawEyeOverlay(canvas, landmarks, gazeResult) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!landmarks) return;

  const w = canvas.width;
  const h = canvas.height;

  const drawLoop = (indices, strokeStyle, lineWidth = 1.75) => {
    ctx.beginPath();
    indices.forEach((idx, i) => {
      const pt = landmarks[idx];
      if (!pt) return;
      const x = (1 - pt.x) * w;
      const y = pt.y * h;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  };

  drawLoop(LEFT_EYE_INDICES, gazeResult?.isBlinking ? '#F59E0B' : '#20D6C2');
  drawLoop(RIGHT_EYE_INDICES, gazeResult?.isBlinking ? '#F59E0B' : '#20D6C2');

  // Subtle lip landmark contour when experimental lip tracking is enabled
  if (gazeResult?.lipAnalysis) {
    drawLoop(
      LIPS_OUTER_INDICES,
      gazeResult.lipAnalysis.status === 'recognized'
        ? '#20D6C2'
        : gazeResult.lipAnalysis.isMoving
        ? '#A78BFA'
        : 'rgba(167, 139, 250, 0.45)',
      1.2
    );
  }

  if (landmarks.length >= 478) {
    [468, 473].forEach((idx) => {
      const pt = landmarks[idx];
      const x = (1 - pt.x) * w;
      const y = pt.y * h;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#22D3EE';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.stroke();
    });
  }
}
