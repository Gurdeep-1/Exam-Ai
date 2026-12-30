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

it('shows a single delayed wake notice and clears it on recovery', async () => {
  vi.useFakeTimers();
  const notice = vi.fn();
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce({ ok: false })
    .mockResolvedValue({ ok: true, json: async () => ({ database: 'connected' }) }));
  const ready = backendReady('https://api.example.org', notice);
  const callers = Promise.all([ready(), ready()]);
  await vi.advanceTimersByTimeAsync(1400);
  expect(notice).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(200);
  expect(notice.mock.calls).toEqual([[true]]);
  await vi.advanceTimersByTimeAsync(500);
  await callers;
  expect(notice.mock.calls).toEqual([[true], [false]]);
  expect(vi.getTimerCount()).toBe(0);
});
