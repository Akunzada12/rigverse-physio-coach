import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/services/api.js';
import { characterIdOf } from '../src/three-animation/proportions.js';

afterEach(() => vi.unstubAllGlobals());

it('the research download asks for real camera data unless simulated data is chosen', () => {
  expect(api.researchCsvUrl()).toBe('/api/research/repetitions.csv?data=camera');
  expect(api.researchCsvUrl('simulated')).toBe('/api/research/repetitions.csv?data=simulated');
});

describe('starting a session', () => {
  it('sends the character that is on the screen', async () => {
    const fetch = vi.fn(async () => new Response('{"id":1}', { headers: { 'content-type': 'application/json' } }));
    vi.stubGlobal('fetch', fetch);
    await api.startSession(5, 'webcam', characterIdOf('long'));
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ plan_id: 5, camera_source: 'webcam', character: 'long' });
  });
  it('an unknown saved choice counts as the standard figure, which is what is drawn', () => {
    expect(['standard', 'long', 'short', 'robot', 'toString', undefined].map(characterIdOf)).toEqual(['standard', 'long', 'short', 'standard', 'standard', 'standard']);
  });
});
