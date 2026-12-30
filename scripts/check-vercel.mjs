import { publicOrigin } from './deployment.mjs';

try {
  publicOrigin(process.env.VITE_BACKEND_URL, 'VITE_BACKEND_URL');
} catch (error) {
  const target = process.env.VERCEL_ENV === 'production' ? 'Production' : 'Preview';
  console.error(error.message);
  console.error('Deploy the FastAPI service first. In Vercel → Settings → Environment Variables, set VITE_BACKEND_URL for ' +
    target + ' to the Render HTTPS origin and redeploy. See DEPLOYMENT.md.');
  process.exitCode = 1;
}
