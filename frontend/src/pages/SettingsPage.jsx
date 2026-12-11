import React, { useState } from 'react';
import {
  Settings,
  Eye,
  Type,
  Contrast,
  ShieldCheck,
  Volume2,
  Crosshair,
  CheckCircle2,
} from 'lucide-react';
import TopNav from '../components/TopNav';
import { useAccessibility } from '../context/AccessibilityContext';
import { useEyeTracking } from '../context/EyeTrackingContext';

export default function SettingsPage() {
  const { settings, updateSettings, saving } = useAccessibility();
  const { setCalibrationOpen, resetCalibration, calibrated } = useEyeTracking();
  const [savedBanner, setSavedBanner] = useState(false);
  const [errorBanner, setErrorBanner] = useState('');

  const applyPatch = async (patch) => {
    try {
      setErrorBanner('');
      await updateSettings(patch);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2000);
    } catch (err) {
      setErrorBanner(err?.message || 'Applied locally, but failed syncing settings to server.');
    }
  };

  return (
    <div className="min-h-screen pb-14">
      <TopNav />
      <main className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        <div className="gv-card p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-white flex items-center gap-2.5">
                <Settings className="w-6 h-6 text-[#20D6C2]" />
                Settings &amp; Accessibility
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                Customize eye-gaze dwell timing, intentional blink thresholds, text scale, and speech.
              </p>
            </div>
            {(saving || savedBanner) && (
              <span className="gv-pill bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {saving ? 'Syncing...' : 'Saved'}
              </span>
            )}
          </div>

          {errorBanner && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200">
              {errorBanner}
            </div>
          )}

          {/* Visual Accessibility */}
          <div className="space-y-4 pt-2 border-t border-white/10">
            <h2 className="font-display font-semibold text-base text-white flex items-center gap-2">
              <Type className="w-4 h-4 text-[#20D6C2]" />
              Display &amp; High Contrast
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2.5">
                <div className="text-xs font-medium text-slate-300">Adjustable Text Size</div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'normal', label: 'Normal' },
                    { id: 'large', label: 'Large' },
                    { id: 'xl', label: 'Extra Large' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => applyPatch({ text_scale: opt.id })}
                      className={`py-2.5 rounded-xl text-xs font-semibold border ${
                        settings.text_scale === opt.id
                          ? 'bg-[#20D6C2] text-navy-950 border-[#20D6C2]'
                          : 'bg-[#070C16] border-white/15 text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-white flex items-center gap-1.5">
                    <Contrast className="w-4 h-4 text-[#22D3EE]" />
                    High Contrast Mode
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Increases card borders and visual contrast for low-vision users.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => applyPatch({ high_contrast: settings.high_contrast ? 0 : 1 })}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                    settings.high_contrast
                      ? 'bg-[#20D6C2] text-navy-950 border-[#20D6C2]'
                      : 'bg-white/5 text-slate-300 border-white/15'
                  }`}
                >
                  {settings.high_contrast ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>
          </div>

          {/* Eye-Tracking Timing */}
          <div className="space-y-4 pt-4 border-t border-white/10">
            <h2 className="font-display font-semibold text-base text-white flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#22D3EE]" />
              Eye-Gaze &amp; Blink Thresholds
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Gaze Dwell Selection Time</span>
                  <span className="font-mono text-[#20D6C2]">{settings.gaze_dwell_ms} ms</span>
                </div>
                <input
                  type="range"
                  min="600"
                  max="3500"
                  step="100"
                  value={settings.gaze_dwell_ms}
                  onChange={(e) => applyPatch({ gaze_dwell_ms: Number(e.target.value) })}
                  className="w-full accent-[#20D6C2]"
                />
                <p className="text-[11px] text-slate-400">
                  Longer dwell prevents accidental triggers while scanning buttons.
                </p>
              </div>

              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Intentional Blink Duration</span>
                  <span className="font-mono text-[#A78BFA]">{settings.blink_threshold_ms} ms</span>
                </div>
                <input
                  type="range"
                  min="300"
                  max="1200"
                  step="50"
                  value={settings.blink_threshold_ms}
                  onChange={(e) => applyPatch({ blink_threshold_ms: Number(e.target.value) })}
                  className="w-full accent-[#A78BFA]"
                />
                <p className="text-[11px] text-slate-400">
                  Normal blinks (~150ms) are ignored; hold eyes closed past this threshold to select.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setCalibrationOpen(true)}
                className="gv-btn-primary py-2.5 px-5 text-xs sm:text-sm"
              >
                <Crosshair className="w-4 h-4" />
                Launch 5-Point Calibration
              </button>
              {calibrated && (
                <button
                  type="button"
                  onClick={resetCalibration}
                  className="gv-btn-secondary py-2.5 px-4 text-xs"
                >
                  Reset Calibration
                </button>
              )}
            </div>
          </div>

          {/* Advanced AI & Monitoring Controls */}
          <div className="space-y-4 pt-4 border-t border-white/10">
            <h2 className="font-display font-semibold text-base text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#20D6C2]" />
              AI Detection &amp; Privacy Toggles
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  key: 'silent_gesture_enabled',
                  title: 'Silent Emergency Gesture SOS',
                  desc: '3x intentional blink or 2x long-hold blink triggers SOS.',
                },
                {
                  key: 'lip_movement_enabled',
                  title: 'AI Lip Movement (Experimental)',
                  desc: 'Predefined lip cues (WATER, HELP, YES, PAIN); unclear input never guessed.',
                },
                {
                  key: 'behaviour_learning_enabled',
                  title: 'Personalized Behaviour Learning',
                  desc: 'Consented activity summary for communication trends.',
                },
                {
                  key: 'crying_detection_enabled',
                  title: 'AI Crying Cue Detection',
                  desc: 'Reports "Possible Crying Detected" from multi-cue facial tracking.',
                },
                {
                  key: 'visibility_monitoring_enabled',
                  title: 'Face Visibility Monitoring',
                  desc: 'Notifies care team if face stays absent past grace period (never auto-SOS).',
                },
              ].map((item) => {
                const enabled = Boolean(settings[item.key]);
                return (
                  <div
                    key={item.key}
                    className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-xs font-semibold text-white">{item.title}</div>
                      <p className="text-[11px] text-slate-400 mt-0.5">{item.desc}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => applyPatch({ [item.key]: enabled ? 0 : 1 })}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border shrink-0 ${
                        enabled
                          ? 'bg-[#20D6C2] text-navy-950 border-[#20D6C2]'
                          : 'bg-white/5 text-slate-300 border-white/15'
                      }`}
                    >
                      {enabled ? 'ON' : 'OFF'}
                    </button>
                  </div>
                );
              })}

              <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-medium">Visibility Grace Period</span>
                  <span className="font-mono text-[#20D6C2]">
                    {settings.visibility_grace_sec || 8} sec
                  </span>
                </div>
                <input
                  type="range"
                  min="3"
                  max="30"
                  step="1"
                  value={settings.visibility_grace_sec || 8}
                  onChange={(e) =>
                    applyPatch({ visibility_grace_sec: Number(e.target.value) })
                  }
                  className="w-full accent-[#20D6C2]"
                />
              </div>
            </div>
          </div>

          {/* Speech Settings */}
          <div className="space-y-4 pt-4 border-t border-white/10">
            <h2 className="font-display font-semibold text-base text-white flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[#A78BFA]" />
              Speech Synthesis Speed
            </h2>
            <div className="p-4 rounded-2xl bg-white/[0.03] border border-white/10 space-y-2 max-w-md">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Speaking Rate</span>
                <span className="font-mono text-[#20D6C2]">
                  {Number(settings.speech_rate).toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min="0.6"
                max="1.5"
                step="0.05"
                value={settings.speech_rate}
                onChange={(e) => applyPatch({ speech_rate: Number(e.target.value) })}
                className="w-full accent-[#20D6C2]"
              />
            </div>
          </div>

          {/* Privacy & Safety */}
          <div className="p-5 rounded-2xl bg-[#070C16]/85 border border-[#20D6C2]/30 space-y-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#20D6C2]">
              <ShieldCheck className="w-4 h-4" />
              Privacy &amp; Clinical Safety Guarantee
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Webcam frames are processed strictly inside your browser using local MediaPipe
              WebAssembly models and are never recorded or uploaded. GazeVoice AI is an assistive
              communication prototype and not a certified medical device; always keep a physical
              emergency call bell or backup phone accessible.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
