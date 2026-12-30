// Fail before building a static site that would send API requests to its own SPA.
const origin = process.env.VITE_BACKEND_URL;
let valid = false;
try {
  const url = new URL(origin);
  valid = url.protocol === 'https:' && origin === url.origin &&
    !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
} catch {
  // Avoid printing a mistyped value into the build logs.
}
if (!valid) {
  console.error('Set VITE_BACKEND_URL to the public Render HTTPS origin, without /api or a trailing slash.');
  process.exitCode = 1;
}
