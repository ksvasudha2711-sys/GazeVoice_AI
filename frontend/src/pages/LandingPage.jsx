import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Eye,
  Volume2,
  ShieldAlert,
  Sparkles,
  Camera,
  Lock,
  HeartHandshake,
  Accessibility,
  ArrowRight,
  CheckCircle2,
  Cpu,
  Activity,
} from 'lucide-react';
import Logo from '../components/Logo';
import { speechEngine } from '../services/speechEngine';

const DEMO_CARDS = [
  { label: 'I NEED WATER', tag: 'Essential Need' },
  { label: 'I AM IN PAIN', tag: 'Medical Alert' },
  { label: 'CALL MY CAREGIVER', tag: 'Assistance' },
  { label: 'THANK YOU', tag: 'Response' },
];

export default function LandingPage() {
  const [activeDemo, setActiveDemo] = useState('I NEED WATER');
  const [demoSpeaking, setDemoSpeaking] = useState(false);

  const triggerDemoVoice = (phrase) => {
    setActiveDemo(phrase);
    setDemoSpeaking(true);
    speechEngine.speak(phrase, { rate: 1.0 });
    setTimeout(() => setDemoSpeaking(false), 1600);
  };

  return (
    <div className="min-h-screen text-slate-100">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B1220]/80 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4">
          <Logo size={40} subtitle="Assistive Neuro-Communication" />
          <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
            <a href="#how-it-works" className="hover:text-[#20D6C2] transition-colors">
              How It Works
            </a>
            <a href="#features" className="hover:text-[#20D6C2] transition-colors">
              Features
            </a>
            <a href="#privacy" className="hover:text-[#20D6C2] transition-colors">
              Privacy &amp; Safety
            </a>
          </nav>
          <div className="flex items-center gap-3">
            <Link to="/login" className="gv-btn-secondary py-2.5 px-4 text-sm">
              Sign In
            </Link>
            <Link to="/register" className="gv-btn-primary py-2.5 px-4 text-sm">
              Get Started
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-14 pb-20 lg:pt-20 lg:pb-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55 }}
          className="lg:col-span-7 space-y-6"
        >
          <span className="gv-pill bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]">
            <Sparkles className="w-3.5 h-3.5" />
            Browser-Based Assistive Eye-Gaze Prototype • No Special Hardware Needed
          </span>

          <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
            Your Eyes.{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-[#20D6C2] via-[#22D3EE] to-[#A78BFA]">
              Your Voice.
            </span>{' '}
            Your Freedom.
          </h1>

          <p className="text-lg sm:text-xl text-slate-300 leading-relaxed max-w-2xl">
            AI-powered communication for people who cannot speak or move. Accessible, affordable,
            and built for everyone.
          </p>

          <div className="flex flex-wrap items-center gap-4 pt-2">
            <Link to="/register" className="gv-btn-primary px-7 py-3.5 text-base">
              Get Started
              <ArrowRight className="w-4 h-4" />
            </Link>
            <a href="#features" className="gv-btn-secondary px-7 py-3.5 text-base">
              Explore Features
            </a>
            <Link
              to="/login"
              className="text-sm font-medium text-[#22D3EE] hover:underline px-2 py-2"
            >
              Try Demo Patient / Caregiver Login →
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-6 border-t border-white/10 max-w-xl">
            <div>
              <div className="font-display text-2xl font-bold text-[#20D6C2]">478-Pt</div>
              <div className="text-xs text-slate-400">MediaPipe Face &amp; Iris Landmarks</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold text-[#22D3EE]">100% Local</div>
              <div className="text-xs text-slate-400">Webcam Processed In-Browser</div>
            </div>
            <div>
              <div className="font-display text-2xl font-bold text-[#A78BFA]">Real-Time</div>
              <div className="text-xs text-slate-400">Caregiver SOS Dispatch</div>
            </div>
          </div>
        </motion.div>

        {/* Interactive Product Demonstration Card */}
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="lg:col-span-5"
        >
          <div className="gv-card p-6 border-[#20D6C2]/30 space-y-5 relative overflow-hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#20D6C2]">
                <Eye className="w-4 h-4" />
                Interactive Product Preview
              </div>
              <span className="gv-pill bg-[#22D3EE]/15 border-[#22D3EE]/35 text-[#22D3EE]">
                Click any tile to hear AI Voice
              </span>
            </div>

            {/* Simulated Reticle Preview Header */}
            <div className="p-4 rounded-2xl bg-[#070C16]/85 border border-white/10 flex items-center justify-between">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-slate-400">
                  Selected Output
                </div>
                <div className="font-display text-xl font-bold text-white mt-0.5">{activeDemo}</div>
              </div>
              <div className="flex items-center gap-1 h-8">
                {[14, 24, 30, 18, 28, 16].map((h, idx) => (
                  <span
                    key={idx}
                    className={`w-1 rounded-full transition-all ${
                      demoSpeaking ? 'bg-[#20D6C2] animate-pulse' : 'bg-slate-700'
                    }`}
                    style={{ height: demoSpeaking ? `${h}px` : '8px' }}
                  />
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {DEMO_CARDS.map((card) => {
                const isSelected = activeDemo === card.label;
                return (
                  <button
                    key={card.label}
                    type="button"
                    onClick={() => triggerDemoVoice(card.label)}
                    className={`p-4 rounded-2xl border text-left transition-all ${
                      isSelected
                        ? 'bg-[#20D6C2]/20 border-[#20D6C2] shadow-teal-glow'
                        : 'bg-white/[0.04] border-white/10 hover:border-[#22D3EE]/45'
                    }`}
                  >
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">
                      {card.tag}
                    </div>
                    <div className="font-display font-bold text-sm text-white mt-1.5">
                      {card.label}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-white/10">
              <span>Intentional blink threshold: 450ms</span>
              <span className="text-[#20D6C2] font-medium">SpeechSynthesis Ready</span>
            </div>
          </div>
        </motion.div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 border-t border-white/10">
        <div className="max-w-2xl mb-10">
          <h2 className="font-display text-3xl font-bold text-white">How GazeVoice AI Works</h2>
          <p className="text-slate-400 mt-2">
            Designed around standard laptop or smartphone cameras with zero expensive infrared rigs.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {[
            {
              step: '01',
              title: 'Local Webcam Capture',
              desc: 'Explicit browser permission activates your standard camera. Video frames stay strictly inside your browser.',
              icon: Camera,
            },
            {
              step: '02',
              title: '5-Point Calibration',
              desc: 'MediaPipe Face Landmarker maps iris landmarks and Eye Aspect Ratio (EAR) to your personal screen view.',
              icon: Cpu,
            },
            {
              step: '03',
              title: 'Gaze Dwell & Blink',
              desc: 'Hold your gaze or perform an intentional long blink to select phrases—normal involuntary blinks are filtered out.',
              icon: Eye,
            },
            {
              step: '04',
              title: 'Speech & Caregiver SOS',
              desc: 'Selected messages speak aloud naturally and critical alerts dispatch live to connected caregiver dashboards.',
              icon: Volume2,
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.step} className="gv-card p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="w-10 h-10 rounded-xl bg-[#20D6C2]/15 border border-[#20D6C2]/30 flex items-center justify-center text-[#20D6C2]">
                    <Icon className="w-5 h-5" />
                  </span>
                  <span className="font-mono text-xs text-[#A78BFA] font-semibold">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="font-display font-bold text-lg text-white">{item.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Key Features & Benefits */}
      <section id="features" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 border-t border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="gv-card p-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#20D6C2]">
              <Accessibility className="w-4 h-4" />
              For Patients (ALS, Stroke, Paralysis, ICU)
            </div>
            <h3 className="font-display text-2xl font-bold text-white">
              Hands-Free Autonomy Without Touching a Screen
            </h3>
            <ul className="space-y-3 text-sm text-slate-300">
              {[
                '10 oversized essential-need buttons (Water, Pain, Help, Breathing, Caregiver)',
                'Full gaze-navigable A–Z sentence builder, common words, and quick phrases',
                'Adjustable text scale, high-contrast mode, dwell speed, and blink duration',
                'Full manual, touch, and keyboard fallback at all times',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#20D6C2] shrink-0 mt-0.5" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="gv-card p-7 space-y-5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#A78BFA]">
              <HeartHandshake className="w-4 h-4" />
              For Caregivers &amp; Clinical Teams
            </div>
            <h3 className="font-display text-2xl font-bold text-white">
              Real-Time Triage &amp; Transparent Alert Verification
            </h3>
            <ul className="space-y-3 text-sm text-slate-300">
              {[
                'Severity-coded live feed: Red for emergencies, Amber for pending, Teal for resolved',
                'Instant Socket.IO emergency alerts with audio chime and room details',
                'Two-way caregiver response updates displayed directly on the patient dashboard',
                'Complete timestamped communication and alert audit history',
              ].map((line) => (
                <li key={line} className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-[#A78BFA] shrink-0 mt-0.5" />
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Privacy & Safety Section */}
      <section id="privacy" className="max-w-7xl mx-auto px-4 sm:px-6 py-16 border-t border-white/10">
        <div className="gv-card p-7 sm:p-9 border-[#22D3EE]/30 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#20D6C2]/15 border border-[#20D6C2]/30 flex items-center justify-center text-[#20D6C2]">
              <Lock className="w-5 h-5" />
            </div>
            <h4 className="font-display font-bold text-white">Zero Video Recording</h4>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Webcam streams are processed strictly inside your local browser memory using
              MediaPipe WebAssembly. Video is never saved or transmitted.
            </p>
          </div>

          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <h4 className="font-display font-bold text-white">Honest Delivery Status</h4>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              GazeVoice AI never fakes alert delivery. Emergency alerts distinguish live
              caregiver socket receipt from server-only storage.
            </p>
          </div>

          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-[#A78BFA]/15 border border-[#A78BFA]/30 flex items-center justify-center text-[#A78BFA]">
              <Activity className="w-5 h-5" />
            </div>
            <h4 className="font-display font-bold text-white">Assistive Prototype Notice</h4>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Built as an accessible assistive communication prototype—not a certified medical
              device. Never rely on it as the sole emergency call channel.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 py-8 px-4 text-center text-xs text-slate-500">
        GazeVoice AI • Assistive Eye-Gaze Communication &amp; Emergency Alert Platform • Built for
        Accessibility
      </footer>
    </div>
  );
}
