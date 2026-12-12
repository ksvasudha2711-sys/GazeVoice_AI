import React, { useState } from 'react';
import {
  Check,
  X,
  Droplets,
  HeartPulse,
  HandHelping,
  PhoneCall,
  AlertCircle,
  Utensils,
  Stethoscope,
  Smile,
  Delete,
  Trash2,
  Volume2,
  Space,
  Keyboard,
  MessageSquarePlus,
} from 'lucide-react';
import GazeTarget from './GazeTarget';
import { useEyeTracking } from '../context/EyeTrackingContext';

const PRIMARY_NEEDS = [
  { text: 'YES', category: 'response', icon: Check, accent: 'from-emerald-500/20 to-[#20D6C2]/15 border-emerald-400/35 text-emerald-200' },
  { text: 'NO', category: 'response', icon: X, accent: 'from-slate-500/20 to-slate-700/20 border-slate-400/35 text-slate-200' },
  { text: 'I NEED WATER', category: 'essential_need', icon: Droplets, accent: 'from-[#22D3EE]/20 to-[#20D6C2]/15 border-[#22D3EE]/40 text-cyan-100' },
  { text: 'I AM IN PAIN', category: 'medical', icon: HeartPulse, accent: 'from-rose-500/20 to-amber-500/15 border-rose-400/40 text-rose-100' },
  { text: 'I NEED HELP', category: 'assistance', icon: HandHelping, accent: 'from-amber-500/20 to-orange-500/15 border-amber-400/40 text-amber-100' },
  { text: 'CALL CAREGIVER', category: 'assistance', icon: PhoneCall, accent: 'from-[#A78BFA]/20 to-[#22D3EE]/15 border-[#A78BFA]/40 text-purple-100' },
  { text: 'I AM UNCOMFORTABLE', category: 'comfort', icon: AlertCircle, accent: 'from-amber-500/15 to-slate-700/20 border-amber-300/35 text-amber-100' },
  { text: 'I NEED FOOD', category: 'essential_need', icon: Utensils, accent: 'from-[#20D6C2]/20 to-emerald-500/15 border-[#20D6C2]/35 text-teal-100' },
  { text: 'I NEED MEDICAL ATTENTION', category: 'medical', icon: Stethoscope, accent: 'from-rose-600/25 to-rose-900/20 border-rose-500/45 text-rose-100' },
  { text: 'I AM OKAY', category: 'social', icon: Check, accent: 'from-emerald-500/15 to-[#20D6C2]/15 border-emerald-400/35 text-emerald-100' },
  { text: 'THANK YOU', category: 'social', icon: Smile, accent: 'from-[#20D6C2]/15 to-[#A78BFA]/15 border-[#20D6C2]/35 text-teal-100' },
];

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

const COMMON_WORDS = [
  'I',
  'NEED',
  'PLEASE',
  'HELP',
  'PAIN',
  'COLD',
  'HOT',
  'TIRED',
  'PILLOW',
  'BREATHE',
  'FAMILY',
  'NURSE',
  'DOCTOR',
  'NOW',
  'STOP',
  'MORE',
];

const FREQUENT_PHRASES = [
  'Please adjust my pillow.',
  'I feel short of breath.',
  'Can you lower the lights?',
  'Please call my family.',
  'I need suctioning please.',
  'I am feeling better now.',
];

export default function CommunicationGrid({
  sentence,
  onSentenceChange,
  onTriggerPhrase,
  onSpeakCustom,
  workspaceMode = false,
  deliveryState = null,
  pendingLipPhrase = null,
  onConfirmLipPhrase,
  onCancelLipPhrase,
}) {
  const {
    trackingActive,
    hoveredTargetLabel,
    dwellProgress,
    blinkConfirmedFlash,
    lipState,
  } = useEyeTracking();
  const [builderTab, setBuilderTab] = useState('phrases'); // phrases | words | keyboard
  const [lastSelected, setLastSelected] = useState('');
  const [lastMethod, setLastMethod] = useState('');

  const handlePrimaryClick = (item, method) => {
    setLastSelected(item.text);
    setLastMethod(method || 'eye_gaze');
    onTriggerPhrase?.({
      text: item.text,
      category: item.category,
      method,
    });
  };

  const appendChar = (char) => {
    onSentenceChange((prev) => `${prev}${char}`);
  };

  const appendWord = (word) => {
    onSentenceChange((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${word} ` : `${word} `;
    });
  };

  const handleBackspace = () => {
    onSentenceChange((prev) => prev.slice(0, -1));
  };

  const handleClear = () => {
    onSentenceChange('');
  };

  return (
    <section className="gv-card p-5 sm:p-6 space-y-6" aria-label="Eye-Gaze Communication Panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-white">
            Eye-Gaze Communication Board
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Look at any button to dwell-select, confirm with an intentional blink, or tap/use keyboard.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {blinkConfirmedFlash && (
            <span className="gv-pill bg-amber-500/20 border-amber-400/50 text-amber-200">
              Blink Recognized!
            </span>
          )}
          {trackingActive && (
            <span className="gv-pill bg-[#22D3EE]/15 border-[#22D3EE]/35 text-[#22D3EE] font-mono">
              {hoveredTargetLabel
                ? `Gaze: ${hoveredTargetLabel} (${Math.round(dwellProgress * 100)}%)`
                : 'Gaze: Scanning'}
            </span>
          )}
          {lastSelected && (
            <span className="gv-pill bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]">
              Last Selected: {lastSelected}
              {lastMethod ? ` (${lastMethod.replace(/_/g, ' ')})` : ''}
            </span>
          )}
          {deliveryState?.status && deliveryState.status !== 'idle' && (
            <span
              className={`gv-pill ${
                deliveryState.status === 'sent'
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : deliveryState.status === 'failed'
                  ? 'bg-rose-500/20 border-rose-400/45 text-rose-200'
                  : 'bg-[#22D3EE]/15 border-[#22D3EE]/35 text-[#22D3EE]'
              }`}
              title={deliveryState.detail || ''}
            >
              {deliveryState.status === 'sending'
                ? 'Sending...'
                : deliveryState.status === 'sent'
                ? deliveryState.detail || 'Saved & Sent'
                : deliveryState.detail || 'Delivery Failed'}
            </span>
          )}
        </div>
      </div>

      {/* Experimental Lip Gesture Confirmation / Feedback Banner */}
      {pendingLipPhrase && (
        <div className="p-4 rounded-2xl border border-[#A78BFA]/45 bg-[#A78BFA]/12 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold text-[#C4B5FD]">
              Experimental Lip Gesture Recognized ({Math.round((pendingLipPhrase.confidence || 0) * 100)}% confidence)
            </div>
            <div className="text-sm font-bold text-white mt-0.5">
              Confirm phrase: &ldquo;{pendingLipPhrase.phrase}&rdquo;
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <GazeTarget
              id="lip-confirm-send"
              label={`Confirm: ${pendingLipPhrase.phrase}`}
              onSelect={() => onConfirmLipPhrase?.(pendingLipPhrase)}
              className="gv-btn-primary py-2.5 px-4 text-xs"
            >
              <Check className="w-4 h-4" />
              Confirm &amp; Speak
            </GazeTarget>
            <GazeTarget
              id="lip-cancel-send"
              label="Cancel Lip Phrase"
              onSelect={() => onCancelLipPhrase?.()}
              className="gv-btn-secondary py-2.5 px-4 text-xs"
            >
              <X className="w-4 h-4" />
              Cancel
            </GazeTarget>
          </div>
        </div>
      )}

      {!pendingLipPhrase && lipState?.status === 'unclear' && lipState?.feedback && (
        <div className="px-4 py-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 text-xs text-amber-200">
          Lip AI (Experimental): {lipState.feedback}
        </div>
      )}

      {/* 10 Large Selectable Need Buttons */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 ${
          workspaceMode ? 'lg:grid-cols-5' : 'lg:grid-cols-2 xl:grid-cols-5'
        } gap-3.5`}
      >
        {PRIMARY_NEEDS.map((item) => {
          const Icon = item.icon;
          return (
            <GazeTarget
              key={item.text}
              id={`need-${item.text}`}
              label={item.text}
              ariaLabel={`Select and speak: ${item.text}`}
              onSelect={(method) => handlePrimaryClick(item, method)}
              className={`group rounded-2xl p-4 sm:p-5 min-h-[104px] bg-gradient-to-br ${item.accent} border text-left flex flex-col justify-between gap-3 hover:brightness-110`}
            >
              <div className="flex items-center justify-between">
                <span className="w-9 h-9 rounded-xl bg-navy-950/50 border border-white/10 flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[10px] uppercase tracking-wider opacity-65 font-mono">
                  Gaze / Tap
                </span>
              </div>
              <span className="font-display font-bold text-sm sm:text-base tracking-wide leading-snug text-white">
                {item.text}
              </span>
            </GazeTarget>
          );
        })}
      </div>

      {/* Custom Sentence Builder */}
      <div className="pt-4 border-t border-white/10 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <MessageSquarePlus className="w-4 h-4 text-[#22D3EE]" />
            <h3 className="font-display font-semibold text-base text-white">
              Custom Sentence Builder
            </h3>
          </div>

          <div className="flex items-center gap-2">
            {[
              { id: 'phrases', label: 'Frequent Phrases' },
              { id: 'words', label: 'Common Words' },
              { id: 'keyboard', label: 'A–Z Keyboard', icon: Keyboard },
            ].map((tab) => (
              <GazeTarget
                key={tab.id}
                id={`tab-${tab.id}`}
                onSelect={() => setBuilderTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border ${
                  builderTab === tab.id
                    ? 'bg-[#20D6C2]/20 border-[#20D6C2]/50 text-[#20D6C2]'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                }`}
              >
                {tab.label}
              </GazeTarget>
            ))}
          </div>
        </div>

        {/* Active Sentence Draft Bar */}
        <div className="p-4 rounded-2xl bg-[#070C16]/80 border border-white/15 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex-1 min-h-[2.5rem] flex items-center">
            {sentence ? (
              <p className="font-display text-lg sm:text-xl text-white tracking-wide break-words">
                {sentence}
              </p>
            ) : (
              <p className="text-sm text-slate-500 italic">
                Build a custom message using alphabet keys, common words, or quick phrases...
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <GazeTarget
              id="builder-backspace"
              label="Delete"
              ariaLabel="Delete last character"
              onSelect={handleBackspace}
              className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-slate-200 hover:bg-white/10 inline-flex items-center gap-1.5"
            >
              <Delete className="w-4 h-4" />
              Delete
            </GazeTarget>

            <GazeTarget
              id="builder-clear"
              label="Clear"
              ariaLabel="Clear sentence text"
              onSelect={handleClear}
              className="px-3.5 py-2.5 rounded-xl bg-white/5 border border-white/15 text-xs font-semibold text-rose-300 hover:bg-rose-500/15 inline-flex items-center gap-1.5"
            >
              <Trash2 className="w-4 h-4" />
              Clear
            </GazeTarget>

            <GazeTarget
              id="builder-speak"
              label="Speak Sentence"
              ariaLabel="Speak custom sentence"
              disabled={!sentence.trim()}
              onSelect={(method) => {
                const clean = sentence.trim();
                if (!clean) return;
                setLastSelected(clean);
                setLastMethod(method || 'eye_gaze');
                onSpeakCustom?.(clean, method);
              }}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#20D6C2] to-[#22D3EE] text-navy-950 text-xs sm:text-sm font-bold inline-flex items-center gap-2 disabled:opacity-40"
            >
              <Volume2 className="w-4 h-4" />
              Speak Sentence
            </GazeTarget>
          </div>
        </div>

        {/* Builder Tab Content */}
        {builderTab === 'phrases' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {FREQUENT_PHRASES.map((phrase) => (
              <GazeTarget
                key={phrase}
                id={`phrase-${phrase}`}
                label={phrase}
                onSelect={(method) => {
                  setLastSelected(phrase);
                  setLastMethod(method || 'eye_gaze');
                  onSentenceChange(phrase);
                  onTriggerPhrase?.({ text: phrase, category: 'custom_phrase', method });
                }}
                className="p-3.5 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#22D3EE]/45 text-left text-sm font-medium text-slate-200"
              >
                {phrase}
              </GazeTarget>
            ))}
          </div>
        )}

        {builderTab === 'words' && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {COMMON_WORDS.map((word) => (
              <GazeTarget
                key={word}
                id={`word-${word}`}
                label={word}
                onSelect={() => appendWord(word)}
                className="py-3 px-3 rounded-xl bg-white/[0.04] border border-white/10 hover:border-[#20D6C2]/45 text-center text-sm font-semibold text-slate-100"
              >
                {word}
              </GazeTarget>
            ))}
          </div>
        )}

        {builderTab === 'keyboard' && (
          <div className="space-y-2.5">
            <div className="grid grid-cols-6 sm:grid-cols-9 lg:grid-cols-[repeat(13,minmax(0,1fr))] gap-2">
              {ALPHABET.map((letter) => (
                <GazeTarget
                  key={letter}
                  id={`key-${letter}`}
                  label={letter}
                  ariaLabel={`Letter ${letter}`}
                  onSelect={() => appendChar(letter)}
                  className="py-3.5 rounded-xl bg-white/[0.05] border border-white/15 hover:border-[#22D3EE]/50 text-center font-display font-bold text-base text-white"
                >
                  {letter}
                </GazeTarget>
              ))}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <GazeTarget
                id="key-space"
                onSelect={() => appendChar(' ')}
                className="sm:col-span-2 py-3 rounded-xl bg-white/[0.05] border border-white/15 text-sm font-semibold text-slate-200 inline-flex items-center justify-center gap-2"
              >
                <Space className="w-4 h-4" />
                SPACE
              </GazeTarget>
              <GazeTarget
                id="key-period"
                onSelect={() => appendChar('. ')}
                className="py-3 rounded-xl bg-white/[0.05] border border-white/15 text-sm font-bold text-slate-200"
              >
                . (PERIOD)
              </GazeTarget>
              <GazeTarget
                id="key-question"
                onSelect={() => appendChar('? ')}
                className="py-3 rounded-xl bg-white/[0.05] border border-white/15 text-sm font-bold text-slate-200"
              >
                ? (QUESTION)
              </GazeTarget>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
