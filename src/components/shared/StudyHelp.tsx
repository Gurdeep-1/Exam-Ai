import { useEffect, useState } from 'react';
import { Button } from './Button';
import api from '../../services/api';

export function useStudyAI() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    api.get('/study/status', { signal: controller.signal })
      .then(({ data }) => setEnabled(data.data.configured))
      .catch(() => {});
    return () => controller.abort();
  }, []);
  return enabled;
}

export function StudyHelp({ path, label }: { path: string; label: string }) {
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function request() {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/study/' + path, {}, {timeout: 165000});
      setFeedback(data.data);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <div className="space-y-2 text-sm">
    {feedback ? <div className="space-y-2 rounded-xl bg-blue-50 p-4 dark:bg-blue-950">
      <p className="text-xs font-semibold text-blue-700 dark:text-blue-200">AI study notes · Verify with your course material</p>
      <p className="whitespace-pre-wrap">{feedback}</p>
    </div> : <Button loading={busy} size="sm" variant="secondary" onClick={request}>{busy ? 'Preparing notes…' : label}</Button>}
    {error && <p role="alert" className="text-red-600">{error}</p>}
  </div>;
}
