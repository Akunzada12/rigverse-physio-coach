// Thin client for the FastAPI backend. Authentication is an httpOnly cookie set by the server, so no token is ever
// stored in JavaScript-readable storage.
export class ApiError extends Error {
  constructor(status, detail) {
    super(typeof detail === 'string' ? detail : 'Request failed');
    this.status = status;
    this.detail = detail;
  }
}

async function request(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  let data = null;
  const type = res.headers.get('content-type') || '';
  if (type.includes('json')) data = await res.json().catch(() => null);
  if (!res.ok) {
    let detail = data?.detail ?? res.statusText;
    if (Array.isArray(detail)) detail = detail.map((d) => `${(d.loc || []).slice(1).join('.')}: ${d.msg}`).join('; ');
    throw new ApiError(res.status, detail);
  }
  return data;
}

const get = (p) => request('GET', p);
const post = (p, b = {}) => request('POST', p, b);
const put = (p, b) => request('PUT', p, b);
const patch = (p, b) => request('PATCH', p, b);

export const api = {
  // auth
  register: (b) => post('/auth/register', b),
  login: (b) => post('/auth/login', b),
  logout: () => post('/auth/logout'),
  me: () => get('/auth/me'),
  linkTherapist: (therapist_code) => post('/auth/link-therapist', { therapist_code }),
  unlinkTherapist: () => post('/auth/unlink-therapist'),
  // dashboards
  patientDashboard: () => get('/patient/dashboard'),
  updateProfile: (b) => put('/patient/profile', b),
  therapistDashboard: () => get('/therapist/dashboard'),
  therapistPatient: (id, data = 'camera') => get(`/therapist/patients/${id}?data=${data}`),
  // exercises & references
  exercises: () => get('/exercises'),
  exercise: (id) => get(`/exercises/${id}`),
  cloneExercise: (b) => post('/exercises/clone', b),
  patchExercise: (id, b) => patch(`/exercises/${id}`, b),
  references: (exerciseId) => get(`/exercises/${exerciseId}/references`),
  reference: (id) => get(`/references/${id}`),
  recordReference: (b) => post('/references/record', b),
  approveReference: (reference_id, approve = true) => post('/references/approve', { reference_id, approve }),
  // plans
  createPlan: (b) => post('/plans', b),
  planDetail: (id) => get(`/plans/detail/${id}`),
  patientPlans: (patientId) => get(`/plans/${patientId}`),
  patchPlan: (id, b) => patch(`/plans/${id}`, b),
  // sessions
  startSession: (plan_id, camera_source, character) => post('/sessions', { plan_id, camera_source, character }),
  saveResults: (id, b) => post(`/sessions/${id}/results`, b),
  checkin: (id, b) => post(`/sessions/${id}/checkin`, b),
  finishSession: (id, b) => post(`/sessions/${id}/finish`, b),
  session: (id) => get(`/sessions/${id}`),
  // progress & reports; data: 'camera' (real webcam or phone) or 'simulated'
  progress: (patientId, days = 90, data = 'camera') => get(`/progress/${patientId}?days=${days}&data=${data}`),
  report: (patientId, days = 90, data = 'camera') => get(`/reports/${patientId}?days=${days}&data=${data}`),
  reportCsvUrl: (patientId, days = 90, data = 'camera') => `/api/reports/${patientId}?format=csv&days=${days}&data=${data}`,
  saveReport: (patientId, days = 90, data = 'camera') => post(`/reports/${patientId}?days=${days}&data=${data}`),
  savedReports: (patientId) => get(`/reports/${patientId}/saved`),
  researchSummary: () => get('/research/summary'),
  researchCsvUrl: (data = 'camera') => `/api/research/repetitions.csv?data=${data}`,
  // privacy & preferences
  preferences: () => get('/preferences'),
  savePreferences: (b) => put('/preferences', b),
  consents: () => get('/privacy/consents'),
  setConsent: (consent_type, granted) => post('/privacy/consents', { consent_type, granted }),
  exportData: () => get('/privacy/export'),
  deleteAccount: (password) => post('/privacy/delete-account', { password }),
};
