// References of several exercises at once (the API lists them per exercise).
import { api } from './api.js';

/** -> { [exerciseId]: reference[] }; an exercise whose references cannot be read is left out. */
export async function loadAllReferences(exercises) {
  const rows = await Promise.all(exercises.map((e) => api.references(e.id).then((r) => [e.id, r]).catch(() => null)));
  return Object.fromEntries(rows.filter(Boolean));
}

/** 'approved' | 'draft' | 'sample' | 'none': the most useful thing to know about an exercise's references. */
export function referenceState(refs = []) {
  if (refs.some((r) => r.approval_status === 'draft')) return 'draft';
  if (refs.some((r) => r.approval_status === 'approved')) return 'approved';
  return refs.some((r) => r.approval_status === 'template') ? 'sample' : 'none';
}
