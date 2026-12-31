import { useState } from 'react';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useToast } from '../../components/shared/Toast';
import api from '../../services/api';
import type { User } from '../../types';

const template = 'name,email,password,rollNumber,institution,department,semester,className\r\n';

export function StudentImport({ refresh }: { refresh: () => void }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { success } = useToast();
  function close() {
    setOpen(false);
    setFile(undefined);
    setPreview([]);
    setMessage('');
  }
  async function upload() {
    if (!file || busy) return;
    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    setMessage('');
    try {
      const { data } = await api.post<{data: User[]}>('/academics/students', form, {
        params: { preview: !preview.length }, timeout: 120000, headers: { 'Content-Type': undefined },
      });
      if (!preview.length) setPreview(data.data);
      else {
        success(`Imported ${data.data.length} students`);
        close();
        refresh();
      }
    } catch (err) {
      setMessage((err as Error).message || 'Import failed. Check your student list before retrying.');
    } finally { setBusy(false); }
  }
  return <>
    <Button variant="secondary" onClick={() => setOpen(true)}>Import students</Button>
    <Modal open={open} onClose={() => { if (!busy) close(); }} title="Import students" footer={<>
      <Button disabled={busy} variant="secondary" onClick={close}>Cancel</Button>
      <Button loading={busy} disabled={!file} onClick={upload}>{preview.length ? `Import ${preview.length} students` : 'Preview import'}</Button>
    </>}>
      <div className="space-y-4 text-sm">
        <p>Use the first sheet of an XLSX workbook or a UTF-8 CSV. Include name, email and a unique temporary password of at least eight characters for each student. Format passwords and roll numbers as text.</p>
        <a className="font-semibold text-brand-600 dark:text-brand-400" download="students.csv" href={'data:text/csv;charset=utf-8,' + encodeURIComponent(template)}>Download CSV template</a>
        <input className="block w-full" aria-label="Student file" type="file" accept=".csv,.xlsx" disabled={busy}
          onChange={e => { setFile(e.target.files?.[0]); setPreview([]); setMessage(''); }} />
        <p className="text-xs">Up to 100 students and 1 MB per file. Existing accounts are never overwritten.</p>
        {message && <p role="alert" className="text-red-600 dark:text-red-400">{message}</p>}
        {!!preview.length && <ul className="max-h-64 divide-y overflow-auto">
          {preview.map(s => <li className="break-words py-2" key={s.email}>
            <strong>{s.name}</strong> · {s.email}
            <p className="text-xs">{[s.rollNumber,s.department,s.semester,s.className].filter(Boolean).join(' · ')}</p>
          </li>)}
        </ul>}
      </div>
    </Modal>
  </>;
}
