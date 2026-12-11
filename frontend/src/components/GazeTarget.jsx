import React, { useEffect, useId, useRef } from 'react';
import { useEyeTracking } from '../context/EyeTrackingContext';

export default function GazeTarget({
  id,
  label,
  onSelect,
  className = '',
  activeClassName = '',
  disabled = false,
  children,
  ariaLabel,
  type = 'button',
}) {
  const autoId = useId();
  const targetId = id || autoId;
  const ref = useRef(null);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  const { registerTarget, unregisterTarget, hoveredTargetId, dwellProgress, trackingActive } =
    useEyeTracking();

  const isGazeHovered = trackingActive && hoveredTargetId === targetId && !disabled;
  const resolvedLabel = label || ariaLabel || targetId;

  useEffect(() => {
    if (disabled) {
      unregisterTarget(targetId);
      return;
    }
    registerTarget(
      targetId,
      ref.current,
      (method) => {
        onSelectRef.current?.(method || 'eye_gaze');
      },
      resolvedLabel
    );
    return () => unregisterTarget(targetId);
  }, [targetId, resolvedLabel, disabled, registerTarget, unregisterTarget]);

  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled}
      aria-label={ariaLabel}
      onClick={() => !disabled && onSelectRef.current?.('manual_fallback')}
      className={`relative overflow-hidden transition-all duration-150 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#22D3EE]/60 ${
        isGazeHovered
          ? `ring-2 ring-[#20D6C2] shadow-teal-glow scale-[1.015] ${activeClassName}`
          : ''
      } ${className}`}
    >
      {children}
      {isGazeHovered && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-2 bg-navy-950/75"
        >
          <span
            className="block h-full bg-gradient-to-r from-[#20D6C2] via-[#22D3EE] to-[#A78BFA] transition-all duration-75"
            style={{ width: `${Math.round(dwellProgress * 100)}%` }}
          />
        </span>
      )}
    </button>
  );
}
