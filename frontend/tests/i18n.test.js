import { describe, expect, it } from 'vitest';
import { UR } from '../src/i18n/strings.js';
import { MESSAGES, FAULT_LABELS } from '../src/engine/messages.js';
import { translate } from '../src/context/PrefsContext.jsx';
import { allKeys } from '../tools/extract-strings.mjs';
import templates from './fixtures/templates.json';

const keys = [...allKeys('src')];

describe('Urdu catalogue', () => {
  it('has a translation for every string the interface shows', () => {
    expect(keys.length).toBeGreaterThan(300);
    expect(keys.filter((k) => !UR[k])).toEqual([]);
  });
  it('has no stale entries that the interface no longer uses', () => {
    const used = new Set(keys);
    expect(Object.keys(UR).filter((k) => !used.has(k))).toEqual([]);
  });
  it('keeps placeholders such as {name} in every translation', () => {
    for (const [k, v] of Object.entries(UR)) {
      expect((v.match(/\{\w+\}/g) || []).sort(), k).toEqual((k.match(/\{\w+\}/g) || []).sort());
    }
  });
  it('translate() substitutes variables and falls back to English for unknown text', () => {
    expect(translate('en', 'Hello, {name}', { name: 'Ali' })).toBe('Hello, Ali');
    expect(translate('ur', 'Hello, {name}', { name: 'علی' })).toContain('علی');
    // values are isolated from the surrounding right-to-left text, but English output is untouched
    expect(translate('ur', 'Hello, {name}', { name: 'Ali' })).toContain('\u2068Ali\u2069');
    expect(translate('en', 'Hello, {name}', { name: 'Ali' })).not.toMatch(/[\u2066-\u2069]/);
    expect(translate('ur', 'Some brand new text')).toBe('Some brand new text');
  });
  it('the coach messages and every template correction exist in both languages', () => {
    for (const [code, m] of Object.entries(MESSAGES)) expect(m.en && m.ur, code).toBeTruthy();
    for (const [code, m] of Object.entries(FAULT_LABELS)) expect(m.en && m.ur, code).toBeTruthy();
    for (const t of templates) {
      for (const [code, m] of Object.entries(t.config.corrections)) expect(m.en && m.ur, `${t.key}.${code}`).toBeTruthy();
      expect(t.name_ur, t.key).toBeTruthy();
    }
  });
  it('Urdu text actually contains Urdu script (not left in English by mistake)', () => {
    const latinOnly = Object.entries(UR).filter(([, v]) => !/[\u0600-\u06FF]/.test(v));
    expect(latinOnly).toEqual([]);
  });
});
