import { afterEach, expect, it, vi } from 'vitest';
import { backendReady } from './backendReady';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('shares cold start probes, accepts only a ready API and never polls while idle', async () => {
  vi.useFakeTimers();
  const get = vi.fn().mockRejectedValueOnce(new Error('starting'))
    .mockResolvedValueOnce({ok: true, json: async () => { throw new Error('HTML'); }})
    .mockResolvedValue({ok: true, json: async () => ({database: 'connected'})});
  vi.stubGlobal('fetch', get);
  const ready = backendReady('https://api.example.org');
  const callers = Promise.all([ready(), ready()]);
  await vi.advanceTimersByTimeAsync(5000);
  await callers;
  await ready();
  await vi.advanceTimersByTimeAsync(16 * 60_000);
  expect(get).toHaveBeenCalledTimes(3);
  await ready();
  expect(get).toHaveBeenCalledTimes(4);
  expect(get.mock.calls[0][0]).toBe('https://api.example.org/api/health');
});

it('skips same-origin setups and stops waiting when the service stays unavailable', async () => {
  vi.useFakeTimers();
  const get = vi.fn().mockResolvedValue({ok: false});
  vi.stubGlobal('fetch', get);
  await backendReady('')();
  expect(get).not.toHaveBeenCalled();
  const result = expect(backendReady('https://api.example.org')()).rejects.toThrow(/Could not connect/);
  await vi.advanceTimersByTimeAsync(92_000);
  await result;
  expect(vi.getTimerCount()).toBe(0);
});
