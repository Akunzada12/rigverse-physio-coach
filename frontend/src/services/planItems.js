/** A plan holds each exercise once: results are saved per exercise, so a second copy would overwrite the first. */
export const hasExercise = (items, exerciseId) => items.some((it) => it.exercise_id === exerciseId);

/** True when an earlier item of the plan already uses the same exercise (possible in plans saved by older versions). */
export const isRepeated = (items, i) => hasExercise(items.slice(0, i), items[i].exercise_id);

/** Adds the item, or returns the same list when the exercise is already there (for example after a double click). */
export const addOnce = (items, item) => (hasExercise(items, item.exercise_id) ? items : [...items, item]);
