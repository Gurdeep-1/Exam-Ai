import { expect, it, vi } from 'vitest';
import { publicOrigin, verifyDeployment } from './deployment.mjs';

const api = 'https://api.example.org';
const web = 'https://app.example.org';
const headers = {
  'access-control-allow-origin': web,
  'access-control-allow-credentials': 'true',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
};
const health = () => Response.json({ status: 'ok', database: 'connected' }, { headers });

it('accepts a dashboard URL with whitespace or a trailing slash', () => {
  expect(publicOrigin('  ' + api + '/\n', 'API')).toBe(api);
});

it('rejects missing, local, non-HTTPS and non-origin URLs without printing their values', () => {
  for (const bad of [undefined, '', 'https://localhost', 'http://api.example.org', api + '/api',
    api + '?query', 'https://name:password@api.example.org', 'https://examai.invalid']) {
    expect(() => publicOrigin(bad, 'API')).toThrow(/^API (is missing|must be a public HTTPS origin)/);
  }
});

it('checks a password-only deployment without sending credentials or submitting a login', async () => {
  const request = vi.fn().mockResolvedValueOnce(health())
    .mockResolvedValueOnce(Response.json({ success: true, data: { email: false, sms: false } }, { headers }))
    .mockResolvedValueOnce(new Response(null, { headers }));
  await expect(verifyDeployment(api, web, request)).resolves.toEqual({ email: false, sms: false });
  expect(request.mock.calls.map(([url, opts]) => [url, opts.method || 'GET'])).toEqual([
    [api + '/api/health', 'GET'], [api + '/api/auth/options', 'GET'], [api + '/api/auth/login', 'OPTIONS'],
  ]);
  expect(request.mock.calls.every(([, opts]) => opts.headers.Origin === web && !opts.body)).toBe(true);
});

it('flags a legacy service, an SPA fallback and an incorrect browser origin', async () => {
  await expect(verifyDeployment(api, null, async () => Response.json({ status: 'ok' }))).rejects.toThrow('PostgreSQL');
  await expect(verifyDeployment(api, null, vi.fn().mockResolvedValueOnce(health())
    .mockResolvedValueOnce(new Response('<html>')))).rejects.toThrow('did not return JSON');
  await expect(verifyDeployment(api, 'https://another.example.org', async () => health())).rejects.toThrow('CLIENT_URL');
});
