import { useEffect, useState } from 'react';
import { userService, type RosterStudent } from '../../services/userService';

interface Props {
  value: string[] | null;
  onChange: (ids: string[] | null) => void;
  disabled: boolean;
}

export function StudentPicker({ value, onChange, disabled }: Props) {
  const [query, setQuery] = useState('');
  const [students, setStudents] = useState<RosterStudent[]>();
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [limit, setLimit] = useState(40);
  const [onlySelected, setOnlySelected] = useState(false);
  const restricted = value !== null;
  useEffect(() => {
    if (!restricted) return;
    let active = true;
    setStudents(undefined);
    setFailed(false);
    userService.roster().then(list => {
      if (active) setStudents(list);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [restricted, reload]);

  const selected = new Set(value);
  const available = new Set(students?.map(s => s.id));
  const missing = students && value?.filter(id => !available.has(id));
  const matches = students?.filter(s => (!onlySelected || selected.has(s.id)) &&
    [s.name, s.rollNumber, s.contact, s.institution, s.department, s.semester, s.className].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <fieldset className="mt-4 space-y-2 text-sm min-w-0" disabled={disabled}>
      <legend className="label">Who can take this exam?</legend>
      <div className="flex gap-4 flex-wrap">
        <label className="flex gap-2 items-center"><input type="radio" name="audience" className="accent-brand-600"
          checked={!restricted} onChange={() => onChange(null)}/>All students</label>
        <label className="flex gap-2 items-center"><input type="radio" name="audience" className="accent-brand-600"
          checked={restricted} onChange={() => { setQuery(''); setOnlySelected(false); onChange([]); }}/>Selected students</label>
      </div>
      {!restricted ? <p className="text-xs text-gray-500">Includes students who register after publication, regardless of grade.</p> :
        <div className="space-y-2 border rounded-xl p-3">
          <div className="flex flex-wrap gap-2 justify-between items-center">
            <span aria-live="polite">{selected.size ? selected.size + ' selected' : 'Select at least one student.'}</span>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={onlySelected} onChange={e => setOnlySelected(e.target.checked)}/>Show selected only
            </label>
          </div>
          {failed ? <p role="alert">Could not load students. <button type="button" className="underline"
            onClick={() => setReload(n => n + 1)}>Retry</button></p> :
            !matches ? <p role="status">Loading students…</p> : <>
              {!!missing?.length && <p role="alert">{missing.length} unavailable. <button type="button" className="underline"
                onClick={() => onChange(value.filter(id => available.has(id)))}>Remove unavailable students</button></p>}
              <input className="input" aria-label="Search students" placeholder="Search names, groups or contacts"
                value={query} onChange={e => { setQuery(e.target.value); setLimit(40); }}/>
              {matches.length > 0 && <button className="text-sm text-blue-600 dark:text-blue-400" type="button"
                onClick={() => onChange([...new Set([...value, ...matches.map(s => s.id)])])}>Select all {matches.length} matches</button>}
              <div className="max-h-44 overflow-y-auto divide-y">
                {!matches.length && <p className="py-2 text-gray-500">No matching students</p>}
                {matches.slice(0, limit).map(s => (
                  <label key={s.id} className="flex items-center gap-3 py-2 cursor-pointer">
                    <input className="accent-brand-600" type="checkbox" checked={selected.has(s.id)}
                      onChange={e => onChange(e.target.checked ? [...value, s.id] : value.filter(id => id !== s.id))}/>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{s.name}
                      <span className="block text-xs text-gray-500">{[s.rollNumber, s.institution, s.department, s.semester, s.className, s.contact].filter(Boolean).join(' · ')}</span>
                    </span>
                  </label>
                ))}
                {matches.length > limit && <button type="button" className="py-2 underline"
                  onClick={() => setLimit(n => n + 40)}>Show more students</button>}
              </div>
            </>}
        </div>}
    </fieldset>
  );
}
