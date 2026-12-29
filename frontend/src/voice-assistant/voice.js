// Spoken guidance (text-to-speech) and optional spoken commands (speech recognition).
//  * Speech output uses the browser's own voices; it never leaves the device. A caption is always shown too.
//  * Voice COMMANDS are off by default. In Chrome the browser sends microphone audio to Google's speech service to
//    transcribe it, so the app asks before turning that on and never needs it for safety: the buttons always work.
export class Voice {
  constructor() {
    this.synth = typeof window !== 'undefined' ? window.speechSynthesis : null;
    this.voices = [];
    if (this.synth) {
      const load = () => { this.voices = this.synth.getVoices(); };
      load();
      this.synth.addEventListener?.('voiceschanged', load);
    }
    this.enabled = false;
    this.lastText = '';
  }

  get available() { return !!this.synth; }

  /** Is there an installed voice for this language? Urdu voices are missing on many devices. */
  hasVoice(lang) {
    const prefix = lang === 'ur' ? 'ur' : 'en';
    return this.voices.some((v) => v.lang?.toLowerCase().startsWith(prefix));
  }

  _pick(lang) {
    const prefix = lang === 'ur' ? 'ur' : 'en';
    const pool = this.voices.filter((v) => v.lang?.toLowerCase().startsWith(prefix));
    return pool.find((v) => /natural|neural|google/i.test(v.name)) || pool.find((v) => v.localService) || pool[0] || null;
  }

  /** Speak `text`. Returns false (and says nothing) if voice is off or the language has no voice: the caption stays. */
  speak(text, lang = 'en', { interrupt = true, rate = 0.92 } = {}) {
    this.lastText = text;
    if (!this.enabled || !this.synth || !text || !this.hasVoice(lang)) return false;
    if (interrupt) this.synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = this._pick(lang);
    u.lang = u.voice?.lang || (lang === 'ur' ? 'ur-PK' : 'en-US');
    u.rate = rate;
    this.synth.speak(u);
    return true;
  }

  cancel() { this.synth?.cancel(); }
}

// ----------------------------------------------------------------------------------------------- spoken commands
const COMMANDS = {
  pain: { en: ['pain', 'hurts', 'hurt', 'ouch', 'it hurts', 'i am in pain'], ur: ['درد', 'تکلیف'] },
  pause: { en: ['pause', 'wait', 'hold on', 'stop for a moment'], ur: ['رکیں', 'رکو', 'ٹھہریں'] },
  stop: { en: ['stop session', 'end session', 'finish session', 'quit'], ur: ['ختم کریں', 'سیشن ختم'] },
  repeat: { en: ['repeat', 'show again', 'again', 'show me again'], ur: ['دوبارہ', 'پھر دکھائیں'] },
  resume: { en: ['continue', 'resume', 'go on', 'ready'], ur: ['جاری', 'شروع کریں'] },
};

/** transcript -> 'pain' | 'pause' | 'stop' | 'repeat' | 'resume' | null. Pain is checked first so it is never missed. */
export function matchCommand(transcript, lang = 'en') {
  const t = ` ${transcript.toLowerCase().replace(/[.,!?؟۔]/g, ' ').replace(/\s+/g, ' ').trim()} `;
  for (const code of ['pain', 'stop', 'pause', 'repeat', 'resume']) {
    for (const word of [...COMMANDS[code][lang] || [], ...COMMANDS[code].en]) {
      if (t.includes(` ${word} `)) return code;
    }
  }
  return null;
}

export function recognitionAvailable() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export class VoiceCommands {
  constructor({ lang = 'en', onCommand, onError = () => {} }) {
    Object.assign(this, { lang, onCommand, onError });
    this.rec = null;
    this.active = false;
  }

  start() {
    if (!recognitionAvailable() || this.active) return false;
    const R = window.SpeechRecognition || window.webkitSpeechRecognition;
    const rec = new R();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = this.lang === 'ur' ? 'ur-PK' : 'en-US';
    rec.onresult = (e) => {
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const cmd = matchCommand(e.results[i][0].transcript, this.lang);
        if (cmd) this.onCommand(cmd);
      }
    };
    rec.onerror = (e) => { if (e.error !== 'no-speech' && e.error !== 'aborted') { this.onError(e.error); this.active = false; } };
    rec.onend = () => { if (this.active) { try { rec.start(); } catch { /* already started */ } } };
    this.rec = rec;
    this.active = true;
    try { rec.start(); } catch { this.active = false; return false; }
    return true;
  }

  stop() {
    this.active = false;
    try { this.rec?.stop(); } catch { /* not running */ }
  }
}
