import React, { useEffect, useState } from 'react';
import { Volume2, Square, RotateCcw, Gauge, Mic } from 'lucide-react';
import { speechEngine } from '../services/speechEngine';
import { useAccessibility } from '../context/AccessibilityContext';
import GazeTarget from './GazeTarget';

const WAVE_BARS = [16, 28, 42, 24, 48, 36, 52, 30, 44, 22, 38, 26, 46, 20, 34, 18];

export default function VoiceOutputPanel({ activeSentence }) {
  const { settings, updateSettings } = useAccessibility();
  const [voices, setVoices] = useState([]);
  const [speechState, setSpeechState] = useState({
    isSpeaking: speechEngine.isSpeaking,
    lastSentence: speechEngine.lastSentence,
  });

  useEffect(() => {
    const loadVoices = () => {
      const list = speechEngine.getVoices();
      setVoices(list);
    };
    loadVoices();
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    if (synth && synth.addEventListener) {
      synth.addEventListener('voiceschanged', loadVoices);
    }
    const unsub = speechEngine.subscribe(setSpeechState);
    return () => {
      if (synth && synth.removeEventListener) {
        synth.removeEventListener('voiceschanged', loadVoices);
      }
      unsub();
    };
  }, []);

  const currentDisplay = activeSentence || speechState.lastSentence || 'Select a phrase or compose a sentence to speak.';

  const handlePlay = () => {
    const target = activeSentence || speechState.lastSentence;
    if (!target) return;
    speechEngine.speak(target, {
      rate: settings.speech_rate,
      voiceName: settings.speech_voice,
      force: true,
    });
  };

  const handleStop = () => {
    speechEngine.stop();
  };

  const handleRepeat = () => {
    speechEngine.repeat({
      rate: settings.speech_rate,
      voiceName: settings.speech_voice,
    });
  };

  return (
    <section className="gv-card p-5 sm:p-6 flex flex-col justify-between gap-5" aria-label="AI Voice Output Panel">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-[#22D3EE]/15 border border-[#22D3EE]/35 flex items-center justify-center text-[#22D3EE]">
            <Volume2 className="w-4 h-4" />
          </span>
          <div>
            <h2 className="font-display text-lg font-bold text-white">AI Voice Output</h2>
            <p className="text-xs text-slate-400">Natural browser SpeechSynthesis engine</p>
          </div>
        </div>
        <span
          className={`gv-pill ${
            !speechEngine.isSupported()
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/40'
              : speechState.isSpeaking
              ? 'bg-[#20D6C2]/15 text-[#20D6C2] border-[#20D6C2]/40'
              : 'bg-white/5 text-slate-400 border-white/10'
          }`}
        >
          {!speechEngine.isSupported()
            ? 'Speech Unsupported'
            : speechState.isSpeaking
            ? 'Speaking'
            : 'Ready'}
        </span>
      </div>

      {/* Active Sentence Display + Animated Sound-Wave Visualizer */}
      <div className="p-5 rounded-2xl bg-[#070C16]/85 border border-white/10 space-y-4">
        <p className="font-display text-lg sm:text-xl font-semibold text-white leading-snug min-h-[3rem]">
          {currentDisplay}
        </p>

        <div
          className="h-14 flex items-center justify-center gap-1.5 px-3 rounded-xl bg-white/[0.03] border border-white/5"
          aria-hidden="true"
        >
          {WAVE_BARS.map((height, idx) => (
            <span
              key={idx}
              className={`w-1.5 rounded-full transition-all duration-150 ${
                speechState.isSpeaking
                  ? 'bg-gradient-to-t from-[#20D6C2] via-[#22D3EE] to-[#A78BFA] animate-pulse'
                  : 'bg-slate-700'
              }`}
              style={{
                height: speechState.isSpeaking ? `${height}px` : '8px',
                animationDelay: `${idx * 75}ms`,
              }}
            />
          ))}
        </div>
      </div>

      {/* Controls */}
      <div className="grid grid-cols-3 gap-2.5">
        <GazeTarget
          id="voice-play"
          onSelect={handlePlay}
          className="py-3 px-3 rounded-xl bg-gradient-to-r from-[#20D6C2] to-[#22D3EE] text-navy-950 font-bold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5"
        >
          <Volume2 className="w-4 h-4" />
          Play Voice
        </GazeTarget>

        <GazeTarget
          id="voice-stop"
          onSelect={handleStop}
          className="py-3 px-3 rounded-xl bg-white/5 border border-white/15 text-rose-300 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 hover:bg-rose-500/15"
        >
          <Square className="w-4 h-4" />
          Stop
        </GazeTarget>

        <GazeTarget
          id="voice-repeat"
          onSelect={handleRepeat}
          disabled={!speechState.lastSentence}
          className="py-3 px-3 rounded-xl bg-white/5 border border-white/15 text-slate-200 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 hover:bg-white/10 disabled:opacity-40"
        >
          <RotateCcw className="w-4 h-4" />
          Repeat
        </GazeTarget>
      </div>

      {/* Speed & Voice Settings */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
        <label className="block">
          <span className="flex items-center justify-between text-xs text-slate-300 mb-1.5">
            <span className="inline-flex items-center gap-1.5">
              <Gauge className="w-3.5 h-3.5 text-[#20D6C2]" />
              Voice Speed
            </span>
            <span className="font-mono text-[#20D6C2]">{Number(settings.speech_rate).toFixed(2)}x</span>
          </span>
          <input
            type="range"
            min="0.6"
            max="1.5"
            step="0.05"
            value={settings.speech_rate}
            onChange={(e) => updateSettings({ speech_rate: Number(e.target.value) })}
            className="w-full accent-[#20D6C2]"
          />
        </label>

        <label className="block">
          <span className="flex items-center gap-1.5 text-xs text-slate-300 mb-1.5">
            <Mic className="w-3.5 h-3.5 text-[#A78BFA]" />
            Voice Selection
          </span>
          <select
            value={settings.speech_voice || ''}
            onChange={(e) => updateSettings({ speech_voice: e.target.value })}
            className="w-full rounded-xl bg-[#070C16] border border-white/15 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-[#20D6C2]"
          >
            <option value="">System Default Natural Voice</option>
            {voices.slice(0, 25).map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </label>
      </div>
    </section>
  );
}
