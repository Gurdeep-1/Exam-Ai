import { afterEach, expect, it, vi } from 'vitest';
import axios from 'axios';
import { installExamTransport } from './examTransport';

function setup() {
  vi.useFakeTimers();
  const adapter = vi.fn().mockRejectedValue({ code: 'ERR_NETWORK' });
  const api = axios.create({ adapter });
  installExamTransport(api);
  return { api, adapter };
}

afterEach(() => { vi.useRealTimers(); });

it.each([['get', '/exams/a/student'], ['post', '/attempts'], ['post', '/attempts/b/submit']])(
  'recovers a dropped %s %s without changing the request', async (method, url) => {
    const { api, adapter } = setup();
    adapter.mockRejectedValueOnce({ code: 'ECONNRESET' }).mockResolvedValueOnce({ data: 'ok' });
    const response = api.request({ method, url });
    await vi.runAllTimersAsync();
    expect((await response).data).toBe('ok');
    expect(adapter).toHaveBeenCalledTimes(2);
    expect(adapter.mock.calls[0][0]).toBe(adapter.mock.calls[1][0]);
  },
);

it('stops after two retries', async () => {
  const { api, adapter } = setup();
  const failed = expect(api.post('/attempts')).rejects.toMatchObject({ code: 'ERR_NETWORK' });
  await vi.runAllTimersAsync();
  await failed;
  expect(adapter).toHaveBeenCalledTimes(3);
});

it('leaves answer edits, login, creation, timeouts and HTTP responses alone', async () => {
  const { api, adapter } = setup();
  await expect(api.patch('/attempts/a/answer')).rejects.toBeDefined();
  await expect(api.post('/auth/login')).rejects.toBeDefined();
  await expect(api.post('/exams')).rejects.toBeDefined();
  adapter.mockRejectedValueOnce({ code: 'ECONNABORTED' });
  await expect(api.post('/attempts')).rejects.toBeDefined();
  adapter.mockRejectedValueOnce({ code: 'ERR_NETWORK', response: { status: 403 } });
  await expect(api.post('/attempts')).rejects.toBeDefined();
  expect(adapter).toHaveBeenCalledTimes(5);
});
