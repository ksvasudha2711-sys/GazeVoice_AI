import React from 'react';
import { useEyeTracking } from '../context/EyeTrackingContext';

export default function GazeCursorOverlay() {
  const { trackingActive, faceDetected, gazePoint, dwellProgress, eyeMetrics } = useEyeTracking();

  if (!trackingActive || !faceDetected) return null;

  const left = `${Math.round(gazePoint.x * 1000) / 10}%`;
  const top = `${Math.round(gazePoint.y * 1000) / 10}%`;
  const radius = 18;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.max(dwellProgress, eyeMetrics.intentionalProgress);
  const strokeDashoffset = circumference * (1 - Math.min(1, progress));

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-[70] -translate-x-1/2 -translate-y-1/2 transition-transform duration-75"
      style={{ left, top }}
    >
      <div className="relative flex items-center justify-center w-12 h-12">
        <svg className="w-12 h-12 -rotate-90" viewBox="0 0 44 44">
          <circle
            cx="22"
            cy="22"
            r={radius}
            fill="rgba(11,18,32,0.22)"
            stroke="rgba(34,211,238,0.35)"
            strokeWidth="2.5"
          />
          {progress > 0.02 && (
            <circle
              cx="22"
              cy="22"
              r={radius}
              fill="none"
              stroke={eyeMetrics.isBlinking ? '#F59E0B' : '#20D6C2'}
              strokeWidth="3.5"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              strokeLinecap="round"
            />
          )}
        </svg>
        <span
          className={`absolute w-2.5 h-2.5 rounded-full ${
            eyeMetrics.isBlinking
              ? 'bg-amber-400 shadow-[0_0_12px_#F59E0B]'
              : 'bg-[#22D3EE] shadow-[0_0_12px_#22D3EE]'
          }`}
        />
      </div>
    </div>
  );
}
