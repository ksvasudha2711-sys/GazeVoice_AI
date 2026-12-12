import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { apiRequest } from '../services/api';
import { useAuth } from './AuthContext';

const DEFAULT_SETTINGS = {
  text_scale: 'large',
  high_contrast: 0,
  gaze_dwell_ms: 2000,
  blink_threshold_ms: 500,
  speech_rate: 1.0,
  speech_voice: '',
  sound_feedback: 1,
  privacy_local_only: 1,
  silent_gesture_enabled: 1,
  lip_movement_enabled: 1,
  behaviour_learning_enabled: 1,
  crying_detection_enabled: 1,
  visibility_monitoring_enabled: 1,
  visibility_grace_sec: 8,
  crying_cooldown_sec: 120,
  learned_baseline_ear: 0.29,
  learned_blink_samples: 0,
};

const AccessibilityContext = createContext(null);

export function AccessibilityProvider({ children }) {
  const { user, token } = useAuth();
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [saving, setSaving] = useState(false);

  const loadSettings = useCallback(async () => {
    if (!token || !user) {
      setSettings(DEFAULT_SETTINGS);
      return;
    }
    try {
      const data = await apiRequest('/api/patient/settings');
      if (data?.settings) {
        setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      }
    } catch {
      // Keep default settings if offline
    }
  }, [token, user]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('text-scale-normal', 'text-scale-large', 'text-scale-xl');
    html.classList.add(`text-scale-${settings.text_scale || 'large'}`);
    if (settings.high_contrast) {
      html.classList.add('high-contrast');
    } else {
      html.classList.remove('high-contrast');
    }
  }, [settings.text_scale, settings.high_contrast]);

  const updateSettings = async (patch) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    if (!token) return next;
    setSaving(true);
    try {
      const data = await apiRequest('/api/patient/settings', {
        method: 'PUT',
        body: next,
      });
      if (data?.settings) {
        setSettings(data.settings);
      }
    } finally {
      setSaving(false);
    }
    return next;
  };

  return (
    <AccessibilityContext.Provider value={{ settings, updateSettings, saving, reloadSettings: loadSettings }}>
      {children}
    </AccessibilityContext.Provider>
  );
}

export function useAccessibility() {
  const ctx = useContext(AccessibilityContext);
  if (!ctx) throw new Error('useAccessibility must be used inside AccessibilityProvider');
  return ctx;
}
