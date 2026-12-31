// These are public web origins. Never echo a bad value, which may be a database URL.
export function publicOrigin(input, name) {
  const raw = input?.trim().replace(/\/$/, '');
  if (!raw) throw new Error(name + ' is missing. Set it in the environment being deployed.');
  let url;
  try { url = new URL(raw); } catch { /* Report the field name only. */ }
  if (!url || url.protocol !== 'https:' || raw.toLowerCase() !== url.origin ||
      !url.hostname.includes('.') || url.hostname.endsWith('.localhost') ||
      /^127\./.test(url.hostname) || url.hostname === '0.0.0.0' || url.hostname.endsWith('.invalid')) {
    throw new Error(name + ' must be a public HTTPS origin without a path, /api, credentials or query string.');
  }
  return url.origin;
}

export async function verifyDeployment(api, web, request = fetch) {
  const headers = web ? { Origin: web } : {};
  async function check(path, options = {}) {
    const response = await request(api + path, {
      redirect: 'error', signal: AbortSignal.timeout(95000), ...options,
      headers: { ...headers, ...options.headers },
    });
    if (web && (response.headers.get('access-control-allow-origin') !== web ||
        response.headers.get('access-control-allow-credentials') !== 'true')) {
      throw new Error('Browser access failed. Set CLIENT_URL on Render to the exact Vercel origin and redeploy Render.');
    }
    if (!response.ok) throw new Error(path + ' returned HTTP ' + response.status + '. Check the Render service logs.');
    return response;
  }
  async function json(path) {
    const response = await check(path);
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error(path + ' did not return JSON. Check that you selected the new FastAPI service.');
    }
    return response.json();
  }
  const health = await json('/api/health');
  if (health?.status !== 'ok' || health.database !== 'connected') {
    throw new Error('Expected a connected PostgreSQL database. Check the Render branch and DATABASE_URL.');
  }
  const options = await json('/api/auth/options');
  if (options?.success !== true || typeof options.data?.email !== 'boolean' || typeof options.data?.sms !== 'boolean') {
    throw new Error('The sign-in configuration endpoint is incompatible with this frontend.');
  }
  if (web) {
    const preflight = await check('/api/auth/login', {
      method: 'OPTIONS',
      headers: { 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'authorization,content-type,x-request-id' },
    });
    if (!preflight.headers.get('access-control-allow-methods')?.split(/,\s*/).includes('POST')) {
      throw new Error('The API did not allow browser sign-in requests.');
    }
  }
  return options.data;
}
