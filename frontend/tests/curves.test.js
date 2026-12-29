import { expect, it } from 'vitest';
import { isInverted, primaryCurve } from '../src/components/motion/curves.js';
import templates from './fixtures/templates.json';

it('a recording that starts at the peak is recognised as inverted, for every template', () => {
  for (const ex of templates) {
    const side = ex.config.default_side;
    const curve = primaryCurve(ex, side);
    const key = `${ex.config.primary}_${side === 'left' ? 'l' : 'r'}`;
    const top = curve.indexOf(ex.config.demo.motion[ex.config.primary][1] > curve[0] ? Math.max(...curve) : Math.min(...curve));
    const seq = (values) => ({ angles: { [key]: values } });
    expect(isInverted(ex, side, seq(curve)), ex.key).toBe(false);
    expect(isInverted(ex, side, seq([...curve.slice(top), ...curve.slice(0, top + 1)])), ex.key).toBe(true);
  }
});
