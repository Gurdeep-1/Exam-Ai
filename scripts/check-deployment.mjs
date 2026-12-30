import { publicOrigin, verifyDeployment } from './deployment.mjs';

try {
  const api = publicOrigin(process.argv[2] || process.env.VITE_BACKEND_URL, 'Render API origin');
  const web = process.argv[3] ? publicOrigin(process.argv[3], 'Vercel frontend origin') : undefined;
  if (api === web) throw new Error('Enter the Render URL first and a separate Vercel URL second.');
  const options = await verifyDeployment(api, web);
  console.log('PASS — ExamAI API, PostgreSQL and sign-in configuration' + (web ? ' and browser origin checks' : ''));
  console.log('Email configured:', options.email, '| SMS configured:', options.sms);
  if (!web) console.log('Run again with the Vercel origin as the second argument to verify browser access.');
} catch (error) {
  console.error(error instanceof TypeError || error instanceof SyntaxError || error.name === 'TimeoutError'
    ? 'Could not reach the expected API. Check the Render address and service logs, then retry.' : error.message);
  process.exitCode = 1;
}
