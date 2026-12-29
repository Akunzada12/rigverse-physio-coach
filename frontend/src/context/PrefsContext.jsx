import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { UR } from '../i18n/strings.js';
import { api } from '../services/api.js';

const KEY = 'animated.prefs';
const prefersReduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export const DEFAULT_PREFS = {
  language: 'en', text_scale: 1, high_contrast: false, reduce_motion: false, voice_guidance: false, captions: true,
  voice_commands: false, camera_view: 'mirror', model_quality: 'lite', camera_device_id: '', character: 'standard',
};

function load() {
  try {
    return { ...DEFAULT_PREFS, reduce_motion: prefersReduced(), ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...DEFAULT_PREFS, reduce_motion: prefersReduced() };
  }
}

/** Marks a string for translation where it is defined and translated later with t(variable). */
export const T = (s) => s;

const Ctx = createContext(null);
export const usePrefs = () => useContext(Ctx);

/** Translate an English string. Missing Urdu falls back to English (a test keeps the catalogue complete). */
export function translate(lang, key, vars) {
  let s = lang === 'ur' ? UR[key] ?? key : key;
  // In right-to-left text, wrap inserted values (names, dates, numbers) in Unicode isolates (FSI ... PDI) so that
  // neighbouring Latin text and digits cannot be reordered around them by the bidirectional algorithm.
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, lang === 'ur' ? `\u2068${v}\u2069` : String(v));
  return s;
}

export function PrefsProvider({ children }) {
  const [prefs, setPrefs] = useState(load);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = prefs.language;
    root.dir = prefs.language === 'ur' ? 'rtl' : 'ltr';
    root.dataset.contrast = prefs.high_contrast ? 'high' : 'normal';
    root.dataset.motion = prefs.reduce_motion ? 'reduce' : 'normal';
    root.style.setProperty('--scale', String(prefs.text_scale));
    try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch { /* storage unavailable: settings last for this visit only */ }
  }, [prefs]);

  /** Merge settings stored on the server (after sign-in), so they follow the person to another device. */
  const adopt = useCallback((server) => {
    if (!server) return;
    setPrefs((p) => ({ ...p, ...server.accessibility_settings, language: server.language || p.language }));
  }, []);

  const update = useCallback((patch, { remember = true } = {}) => {
    setPrefs((p) => {
      const next = { ...p, ...patch };
      if (remember) {
        const { language, ...rest } = next;
        api.savePreferences({ language, accessibility_settings: rest }).catch(() => {}); // fails harmlessly when signed out
      }
      return next;
    });
  }, []);

  const value = useMemo(() => ({
    prefs, update, adopt, lang: prefs.language, dir: prefs.language === 'ur' ? 'rtl' : 'ltr',
    t: (key, vars) => translate(prefs.language, key, vars),
  }), [prefs, update, adopt]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
