// Keep REST and Socket.IO on exactly the same origin, including when an
// address is pasted from the hosting dashboard with a trailing slash.
export const backendOrigin = (import.meta.env.VITE_BACKEND_URL || '').trim().replace(/\/$/, '');

// Only probe when there is user activity after an idle period. Never replay a
// login, OTP request or edit. Concurrent requests wait for one shared probe.
export function backendReady(origin: string, onWake?: (waiting: boolean) => void) {
  let checked = -Infinity;
  let pending: Promise<void> | undefined;
  async function wake() {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), Math.min(15_000, deadline - Date.now()));
      try {
        const response = await fetch(origin + '/api/health', { signal: abort.signal, cache: 'no-store' });
        if (response.ok && (await response.json()).database === 'connected') return;
      } catch {
        // The host can return HTML or a temporary connection error while starting.
        if (globalThis.navigator?.onLine === false) break;
      } finally {
        clearTimeout(timer);
      }
      await new Promise(resolve => setTimeout(resolve, 2_000));
    }
    throw new Error('Could not connect to ExamAI. Check your connection and try again.');
  }
  return async () => {
    if (!origin) return;
    if (Date.now() - checked > 12 * 60_000) {
      if (!pending) {
        const notice = setTimeout(() => onWake?.(true), 1500);
        pending = wake().finally(() => {
          clearTimeout(notice);
          onWake?.(false);
          pending = undefined;
        });
      }
      await pending;
    }
    checked = Date.now();
  };
}
