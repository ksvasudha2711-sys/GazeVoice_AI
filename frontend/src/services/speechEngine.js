class SpeechEngine {
  constructor() {
    this.synth =
      typeof window !== 'undefined' && 'speechSynthesis' in window
        ? window.speechSynthesis
        : null;
    this.lastSentence = '';
    this.lastSpokenAt = 0;
    this.isSpeaking = false;
    this.currentUtterance = null;
    this.pollTimer = null;
    this.listeners = new Set();
  }

  isSupported() {
    return Boolean(this.synth);
  }

  subscribe(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  notify() {
    for (const listener of this.listeners) {
      listener({
        isSpeaking: this.isSpeaking,
        lastSentence: this.lastSentence,
      });
    }
  }

  getVoices() {
    if (!this.synth) return [];
    return this.synth.getVoices() || [];
  }

  clearPollTimer() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  speak(text, { rate = 1.0, pitch = 1.0, voiceName = '', force = false } = {}) {
    const cleanText = String(text || '').trim();
    if (!cleanText) return false;

    const now = Date.now();
    // Prevent duplicate speech if the exact same selection event fires repeatedly within 1.2s
    if (!force && cleanText === this.lastSentence && now - this.lastSpokenAt < 1200) {
      return false;
    }

    this.lastSentence = cleanText;
    this.lastSpokenAt = now;

    if (!this.synth) {
      this.notify();
      return false;
    }

    this.clearPollTimer();

    try {
      this.synth.cancel();
      if (this.synth.paused) {
        this.synth.resume();
      }
    } catch {
      // Ignore cancel/resume errors in restricted browsers
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = Math.min(2, Math.max(0.5, Number(rate) || 1.0));
    utterance.pitch = Math.min(1.5, Math.max(0.7, Number(pitch) || 1.0));

    const voices = this.getVoices();
    if (voiceName) {
      const match = voices.find((v) => v.name === voiceName);
      if (match) utterance.voice = match;
    } else if (voices.length > 0) {
      const preferred =
        voices.find(
          (v) => v.lang?.startsWith('en') && /natural|neural|aria|samantha|google/i.test(v.name)
        ) ||
        voices.find((v) => v.lang?.startsWith('en')) ||
        voices[0];
      if (preferred) utterance.voice = preferred;
    }

    // Retain reference so Chrome GC does not drop onend
    this.currentUtterance = utterance;

    utterance.onstart = () => {
      this.isSpeaking = true;
      this.notify();
    };
    utterance.onend = () => {
      this.isSpeaking = false;
      this.currentUtterance = null;
      this.clearPollTimer();
      this.notify();
    };
    utterance.onerror = () => {
      this.isSpeaking = false;
      this.currentUtterance = null;
      this.clearPollTimer();
      this.notify();
    };

    this.isSpeaking = true;
    this.notify();
    this.synth.speak(utterance);

    // Fallback check in case browser misses onend
    this.pollTimer = setInterval(() => {
      if (this.synth && !this.synth.speaking && !this.synth.pending) {
        this.isSpeaking = false;
        this.currentUtterance = null;
        this.clearPollTimer();
        this.notify();
      }
    }, 250);

    return true;
  }

  stop() {
    this.clearPollTimer();
    if (this.synth) {
      try {
        this.synth.cancel();
      } catch {
        // Ignore
      }
    }
    this.currentUtterance = null;
    this.isSpeaking = false;
    this.notify();
  }

  repeat(options = {}) {
    if (!this.lastSentence) return false;
    return this.speak(this.lastSentence, { ...options, force: true });
  }
}

export const speechEngine = new SpeechEngine();
