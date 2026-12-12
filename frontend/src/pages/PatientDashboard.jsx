import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  HeartHandshake,
  Eye,
  Sliders,
  Contrast,
  Type,
  Maximize2,
  MessageCircle,
} from 'lucide-react';
import TopNav from '../components/TopNav';
import LiveEyeTrackingPanel from '../components/LiveEyeTrackingPanel';
import CommunicationGrid from '../components/CommunicationGrid';
import VoiceOutputPanel from '../components/VoiceOutputPanel';
import EmergencySOSPanel from '../components/EmergencySOSPanel';
import ActivityHistoryPanel from '../components/ActivityHistoryPanel';
import IntegratedCareSection from '../components/IntegratedCareSection';
import { useAuth } from '../context/AuthContext';
import { useAccessibility } from '../context/AccessibilityContext';
import { useEyeTracking } from '../context/EyeTrackingContext';
import { useSocket } from '../context/SocketContext';
import { apiRequest } from '../services/api';
import { speechEngine } from '../services/speechEngine';

export default function PatientDashboard() {
  const { user } = useAuth();
  const { settings, updateSettings } = useAccessibility();
  const { cameraStatus, trackingActive, lastLipCommand, clearLastLipCommand, gestureState } =
    useEyeTracking();
  const { socket, presence } = useSocket();

  const [now, setNow] = useState(() => new Date());
  const [sentence, setSentence] = useState('');
  const [activeSentence, setActiveSentence] = useState('');
  const [profileData, setProfileData] = useState(null);
  const [communications, setCommunications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState(null);
  const [liveCaregiverBanner, setLiveCaregiverBanner] = useState(null);
  const [syncError, setSyncError] = useState('');
  const [deliveryState, setDeliveryState] = useState({ status: 'idle', message: '', detail: '' });
  const [pendingLipPhrase, setPendingLipPhrase] = useState(null);
  const lastSentMessageRef = useRef({ text: '', at: 0 });

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);

  const loadDashboardData = useCallback(async () => {
    try {
      const [prof, comm, al, st] = await Promise.all([
        apiRequest('/api/patient/profile'),
        apiRequest('/api/patient/communication'),
        apiRequest('/api/alerts'),
        apiRequest('/api/patient/stats'),
      ]);
      setProfileData(prof);
      setCommunications(comm.logs || []);
      setAlerts(al.alerts || []);
      setStats(st);
      setSyncError('');
    } catch (err) {
      setSyncError(err?.message || 'Unable to sync dashboard data with backend server.');
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  // Listen to live caregiver updates via Socket.IO
  useEffect(() => {
    if (!socket) return;

    const onCommUpdated = (updated) => {
      setCommunications((prev) =>
        prev.map((c) => (c.id === updated.id ? updated : c))
      );
      const senderLabel = updated.caregiver_name
        ? `${updated.caregiver_name} (${String(updated.responder_role || 'care team').replace('_', ' ')})`
        : 'Care Team';
      setLiveCaregiverBanner({
        title: `${senderLabel} Responded (${updated.status})`,
        message: updated.caregiver_response || updated.message,
      });
      if (updated.caregiver_response && settings.sound_feedback !== 0) {
        speechEngine.speak(updated.caregiver_response, {
          rate: settings.speech_rate,
          voiceName: settings.speech_voice,
        });
      }
    };

    const onEmergencyUpdated = (updated) => {
      setAlerts((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
      setLiveCaregiverBanner({
        title: `Emergency Alert ${updated.delivery_status}`,
        message: updated.caregiver_response || 'Your emergency alert was acknowledged.',
      });
    };

    const onCaregiverMessage = (msg) => {
      const roleLabel = msg.senderRole ? ` (${String(msg.senderRole).replace('_', ' ')})` : '';
      setLiveCaregiverBanner({
        title: `Message from ${msg.caregiverName}${roleLabel}`,
        message: msg.message,
      });
      if (settings.sound_feedback !== 0) {
        speechEngine.speak(`Message from ${msg.caregiverName}: ${msg.message}`, {
          rate: settings.speech_rate,
          voiceName: settings.speech_voice,
        });
      }
    };

    const onLinkRequested = (notif) => {
      setLiveCaregiverBanner({
        title: notif.title || 'New Link Approval Request',
        message: `${notif.body} Go to Profile & Links to approve or decline.`,
      });
    };

    const onCryingAck = (ev) => {
      setLiveCaregiverBanner({
        title: `Comfort Check Acknowledged`,
        message: ev.notes || 'Care team acknowledged your comfort indicator.',
      });
    };

    socket.on('communication:updated', onCommUpdated);
    socket.on('emergency:updated', onEmergencyUpdated);
    socket.on('caregiver:message', onCaregiverMessage);
    socket.on('link:requested', onLinkRequested);
    socket.on('ai:crying_updated', onCryingAck);

    return () => {
      socket.off('communication:updated', onCommUpdated);
      socket.off('emergency:updated', onEmergencyUpdated);
      socket.off('caregiver:message', onCaregiverMessage);
      socket.off('link:requested', onLinkRequested);
      socket.off('ai:crying_updated', onCryingAck);
    };
  }, [socket, settings.speech_rate, settings.speech_voice, settings.sound_feedback]);

  // Queue experimental lip movement commands for explicit patient confirmation (Confirm or Cancel)
  useEffect(() => {
    if (!lastLipCommand?.command) return;
    const phraseMap = {
      WATER: 'I NEED WATER',
      HELP: 'I NEED HELP',
      YES: 'YES',
      PAIN: 'I AM IN PAIN',
    };
    const spokenText = phraseMap[lastLipCommand.command] || lastLipCommand.command;
    setPendingLipPhrase({
      command: lastLipCommand.command,
      phrase: spokenText,
      confidence: lastLipCommand.confidence || 0,
      at: lastLipCommand.at || Date.now(),
    });
  }, [lastLipCommand]);

  // Visual confirmation when Silent Emergency Gesture triggers SOS
  useEffect(() => {
    if (!gestureState?.lastAlert) return;
    setLiveCaregiverBanner({
      title: `Silent Emergency Gesture SOS (${gestureState.detectedLabel})`,
      message: gestureState.lastDelivery?.message || 'Emergency alert dispatched to care team.',
    });
  }, [gestureState?.lastAlert, gestureState?.detectedLabel, gestureState?.lastDelivery]);

  const speakAndSaveMessage = async ({ text, category = 'phrase', method = 'manual_fallback' }) => {
    const clean = String(text || '').trim();
    if (!clean) return;

    const nowMs = Date.now();
    if (
      lastSentMessageRef.current.text === clean &&
      nowMs - lastSentMessageRef.current.at < 2000
    ) {
      return;
    }
    lastSentMessageRef.current = { text: clean, at: nowMs };

    setActiveSentence(clean);
    setDeliveryState({ status: 'sending', message: clean, detail: 'Sending...' });

    speechEngine.speak(clean, {
      rate: settings.speech_rate,
      voiceName: settings.speech_voice,
    });

    try {
      const res = await apiRequest('/api/patient/communication', {
        method: 'POST',
        body: {
          message: clean,
          category,
          input_method: method,
          spoken: true,
          notify_caregiver: category !== 'response' && category !== 'social',
        },
      });
      setSyncError('');
      setDeliveryState({
        status: 'sent',
        message: clean,
        detail: res?.deduplicated ? 'Already Saved' : 'Saved & Sent',
      });
      if (res?.log && !res?.deduplicated) {
        setCommunications((prev) => [res.log, ...prev]);
        apiRequest('/api/patient/stats').then(setStats).catch(() => {});
      }
    } catch (err) {
      const msg =
        err?.message || 'Message was spoken locally, but could not be saved or sent to caregiver.';
      setSyncError(msg);
      setDeliveryState({ status: 'failed', message: clean, detail: 'Delivery Failed' });
    }
  };

  const caregiverOnline =
    (profileData?.assignedCaregiver?.id &&
      presence.onlineCaregiverIds.includes(profileData.assignedCaregiver.id)) ||
    profileData?.anyCaregiverOnline ||
    presence.contactsOnlineCount > 0;

  const webcamSupported = Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  const cycleTextScale = () => {
    const order = ['normal', 'large', 'xl'];
    const idx = order.indexOf(settings.text_scale || 'large');
    const next = order[(idx + 1) % order.length];
    updateSettings({ text_scale: next });
  };

  return (
    <div className="min-h-screen pb-14">
      <TopNav />

      <main className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {syncError && (
          <div className="gv-card p-3.5 border-rose-500/45 bg-rose-500/15 flex items-center justify-between gap-4 text-xs text-rose-100">
            <span>{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError('')}
              className="text-rose-200 hover:text-white px-2.5 py-1 rounded-lg bg-white/10"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Live Caregiver Banner */}
        {liveCaregiverBanner && (
          <div className="gv-card p-4 border-[#20D6C2]/50 bg-[#20D6C2]/10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="w-9 h-9 rounded-xl bg-[#20D6C2]/20 flex items-center justify-center text-[#20D6C2]">
                <MessageCircle className="w-5 h-5" />
              </span>
              <div>
                <div className="font-semibold text-sm text-white">{liveCaregiverBanner.title}</div>
                <div className="text-xs text-[#2EE5D0]">{liveCaregiverBanner.message}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setLiveCaregiverBanner(null)}
              className="text-xs text-slate-300 hover:text-white px-3 py-1.5 rounded-lg bg-white/5"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* B. Patient Welcome Section */}
        <section
          className="gv-card p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center justify-between gap-6"
          aria-label="Patient Welcome Section"
        >
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="gv-pill bg-[#20D6C2]/15 border-[#20D6C2]/35 text-[#20D6C2]">
                Welcome Back, Patient
              </span>
              <span className="gv-pill bg-white/5 border-white/10 text-slate-300 font-mono">
                <Clock className="w-3.5 h-3.5 text-[#22D3EE]" />
                {now.toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}{' '}
                • {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Hello, {user?.name || 'Patient'}
            </h1>
            <p className="text-sm sm:text-base text-slate-300">
              Your eyes are your voice. Communicate freely.
            </p>
          </div>

          {/* Caregiver & Eye-tracking status + Quick Accessibility Controls */}
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
            <div className="px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-3">
              <HeartHandshake
                className={`w-5 h-5 ${caregiverOnline ? 'text-[#20D6C2]' : 'text-amber-400'}`}
              />
              <div>
                <div className="text-[11px] text-slate-400">Caregiver Connection</div>
                <div className="text-xs font-semibold text-white">
                  {profileData?.assignedCaregiver?.name || 'Care Team'} •{' '}
                  <span className={caregiverOnline ? 'text-[#20D6C2]' : 'text-amber-300'}>
                    {caregiverOnline ? 'Online Now' : 'Offline (Server Ready)'}
                  </span>
                </div>
              </div>
            </div>

            <div className="px-4 py-3 rounded-2xl bg-white/[0.04] border border-white/10 flex items-center gap-3">
              <Eye
                className={`w-5 h-5 ${
                  trackingActive
                    ? 'text-[#20D6C2]'
                    : webcamSupported
                    ? 'text-[#22D3EE]'
                    : 'text-slate-400'
                }`}
              />
              <div>
                <div className="text-[11px] text-slate-400">Eye-Tracking Availability</div>
                <div className="text-xs font-semibold text-white">
                  {trackingActive
                    ? 'Active (MediaPipe)'
                    : cameraStatus === 'connected'
                    ? 'Camera Ready'
                    : webcamSupported
                    ? 'Supported (Webcam)'
                    : 'Manual Fallback'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cycleTextScale}
                title="Cycle text size"
                className="p-3 rounded-xl bg-white/5 border border-white/15 text-slate-200 hover:border-[#20D6C2]/45 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Type className="w-4 h-4 text-[#20D6C2]" />
                {String(settings.text_scale).toUpperCase()}
              </button>

              <button
                type="button"
                onClick={() => updateSettings({ high_contrast: settings.high_contrast ? 0 : 1 })}
                title="Toggle high contrast"
                className={`p-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                  settings.high_contrast
                    ? 'bg-[#20D6C2]/20 border-[#20D6C2] text-[#20D6C2]'
                    : 'bg-white/5 border-white/15 text-slate-200'
                }`}
              >
                <Contrast className="w-4 h-4" />
                Contrast
              </button>

              <Link
                to="/settings"
                title="Accessibility Settings"
                className="p-3 rounded-xl bg-white/5 border border-white/15 text-slate-200 hover:border-[#A78BFA]/45"
              >
                <Sliders className="w-4 h-4 text-[#A78BFA]" />
              </Link>

              <Link to="/patient/workspace" className="gv-btn-primary py-3 px-4 text-xs sm:text-sm">
                <Maximize2 className="w-4 h-4" />
                Eye Workspace
              </Link>
            </div>
          </div>
        </section>

        {/* Central Row: Live Eye Tracking + Emergency SOS & Voice */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-7">
            <LiveEyeTrackingPanel />
          </div>
          <div className="xl:col-span-5 space-y-6">
            <EmergencySOSPanel
              caregiverName={profileData?.assignedCaregiver?.name || 'On-duty Caregiver Team'}
              alerts={alerts}
              onAlertCreated={(newAlert) => {
                if (newAlert) setAlerts((prev) => [newAlert, ...prev]);
                apiRequest('/api/patient/stats').then(setStats).catch(() => {});
              }}
            />
            <VoiceOutputPanel activeSentence={activeSentence || sentence} />
          </div>
        </div>

        {/* Communication Board */}
        <CommunicationGrid
          sentence={sentence}
          onSentenceChange={setSentence}
          deliveryState={deliveryState}
          pendingLipPhrase={pendingLipPhrase}
          onConfirmLipPhrase={(item) => {
            setPendingLipPhrase(null);
            clearLastLipCommand();
            speakAndSaveMessage({
              text: item.phrase,
              category: 'experimental_lip',
              method: 'lip_movement_experimental',
            });
          }}
          onCancelLipPhrase={() => {
            setPendingLipPhrase(null);
            clearLastLipCommand();
          }}
          onTriggerPhrase={({ text, category, method }) =>
            speakAndSaveMessage({ text, category, method })
          }
          onSpeakCustom={(text, method) => {
            speakAndSaveMessage({ text, category: 'custom_sentence', method });
          }}
        />

        {/* Activity & Communication History */}
        <ActivityHistoryPanel communications={communications} alerts={alerts} stats={stats} />

        {/* Behaviour Insights, Medications, Appointments & Medical Records */}
        <IntegratedCareSection />
      </main>
    </div>
  );
}
