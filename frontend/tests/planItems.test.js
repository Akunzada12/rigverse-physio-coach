import { describe, expect, it } from 'vitest';
import { addOnce, hasExercise, isRepeated } from '../src/services/planItems.js';

const item = (exercise_id, side = 'both') => ({ exercise_id, side });

describe('an exercise can be in a plan only once', () => {
  it('ignores a second copy, also with another side', () => {
    const items = addOnce(addOnce([], item(1)), item(2));
    expect(items).toHaveLength(2);
    expect(addOnce(items, item(1))).toBe(items);
    expect(addOnce(items, item(1, 'left'))).toBe(items);
    expect(items[0].side).toBe('both');
  });
  it('points at the later copy in an old plan that already has duplicates', () => {
    const items = [item(1), item(2), item(1)];
    expect(items.map((_, i) => isRepeated(items, i))).toEqual([false, false, true]);
    expect(hasExercise(items, 3)).toBe(false);
  });
});
