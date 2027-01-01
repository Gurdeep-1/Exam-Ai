// A full document navigation enters/leaves the demo. Never change transports
// in response to client-side navigation or a session storage flag.
export const isDemo = typeof window !== 'undefined' && /^\/demo(?:\/|$)/.test(window.location.pathname);
