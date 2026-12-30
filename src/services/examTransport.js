// Use the same retry policy in the browser and the concurrent exam test.
// Retry below the interceptors so the request keeps its original credentials.
import axios from 'axios';

export function installExamTransport(client, onRetry = () => {}) {
  const send = axios.getAdapter(client.defaults.adapter);
  client.defaults.adapter = async config => {
    const { method, url } = config;
    // Starts reuse the existing attempt and submits return the stored grade.
    // Never replay answer edits, which could overwrite a newer choice.
    const repeatable =
      (method === 'get' && /^\/(exams|attempts|results)\//.test(url)) ||
      (method === 'post' && /^\/attempts(\/[^/]+\/submit)?$/.test(url));
    for (let retries = 0; ; retries++) {
      try {
        return await send(config);
      } catch (error) {
        if (!repeatable || retries >= 2 || error.response ||
            !['ERR_NETWORK', 'ECONNRESET', 'ECONNREFUSED'].includes(error.code) ||
            globalThis.navigator?.onLine === false || config.signal?.aborted) {
          throw error;
        }
        const delay = (100 + Math.random() * 350) * 2 ** retries;
        await new Promise(resolve => setTimeout(resolve, delay));
        if (config.signal?.aborted) throw new axios.CanceledError();
        config.cancelToken?.throwIfRequested();
        onRetry();
      }
    }
  };
}
