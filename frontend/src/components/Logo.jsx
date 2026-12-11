import React from 'react';

export default function Logo({ size = 38, showText = true, subtitle = '' }) {
  return (
    <div className="inline-flex items-center gap-3 select-none">
      <div
        className="relative flex items-center justify-center rounded-2xl bg-gradient-to-br from-[#20D6C2]/20 via-[#22D3EE]/10 to-[#A78BFA]/20 border border-[#20D6C2]/35 shadow-teal-glow"
        style={{ width: size, height: size }}
      >
        <svg
          width={size * 0.68}
          height={size * 0.68}
          viewBox="0 0 36 36"
          fill="none"
          aria-hidden="true"
        >
          <path
            d="M3 18C6.8 10.5 12 7 18 7C24 7 29.2 10.5 33 18C29.2 25.5 24 29 18 29C12 29 6.8 25.5 3 18Z"
            stroke="#20D6C2"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="18" r="6" stroke="#22D3EE" strokeWidth="2" />
          <circle cx="18" cy="18" r="2.6" fill="#A78BFA" />
          <path
            d="M27.5 13.5C29 15 29.8 16.5 30.2 18C29.8 19.5 29 21 27.5 22.5"
            stroke="#22D3EE"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.75"
          />
        </svg>
      </div>
      {showText && (
        <div className="leading-tight">
          <div className="font-display font-bold tracking-tight text-lg text-white flex items-center gap-1.5">
            <span>GazeVoice</span>
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#20D6C2] to-[#A78BFA]">
              AI
            </span>
          </div>
          {subtitle && <div className="text-[11px] text-slate-400 tracking-wide">{subtitle}</div>}
        </div>
      )}
    </div>
  );
}
