import { isDemo } from '../../demo/mode';
import { StudentImport } from './StudentImport';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserPlus, Search, Loader2 } from 'lucide-react';
import { Button } from '../../components/shared/Button';
import { Badge } from '../../components/shared/Badge';
import { Modal } from '../../components/shared/Modal';
import { useToast } from '../../components/shared/Toast';
import { userService, type UserWithStats } from '../../services/userService';
import { authService } from '../../services/authService';

const INITIALS_COLORS = ['from-blue-500 to-indigo-500','from-purple-500 to-pink-500','from-teal-500 to-cyan-500','from-amber-500 to-orange-500','from-rose-500 to-red-500'];

function IntegrityBar({ value }: { value: number }) {
  const color = value >= 80 ? 'bg-green-500' : value >= 60 ? 'bg-amber-500' : 'bg-red-500';
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 bg-gray-200 dark:bg-surface-dark-4 rounded-full overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${value}%` }} />
      </div>
      <span className={`text-xs font-semibold ${value >= 80 ? 'text-green-600' : value >= 60 ? 'text-amber-600' : 'text-red-600'}`}>{value}%</span>
    </div>
  );
}

export function StudentsPage() {
  const [searchParams] = useSearchParams();
  const { success, error } = useToast();
  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [students, setStudents] = useState<UserWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [selected, setSelected] = useState<UserWithStats | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newStudent, setNewStudent] = useState({ name: '', email: '', rollNumber: '', password: '' });

  const latestRequest = useRef(0);
  const loadStudents = useCallback(async (q: string) => {
    const request = ++latestRequest.current;
    try {
      setLoading(true);
      const res = await userService.getUsers({ role: 'student', limit: 50, page, search: q || undefined });
      if (request !== latestRequest.current) return;
      setStudents(res.data);
      setPages(res.totalPages);
    } catch (err) {
      if (request === latestRequest.current) error((err as Error)?.message || 'Unable to load students');
    } finally {
      if (request === latestRequest.current) setLoading(false);
    }
  }, [error, page]);

  useEffect(() => {
    const timer = setTimeout(() => { loadStudents(search); }, 200);
    return () => {
      clearTimeout(timer);
      latestRequest.current++;
    };
  }, [search, loadStudents]);

  async function saveGroup(student: UserWithStats) {
    const { department, semester, className } = student;
    setSaving(true);
    try {
      await userService.updateUser(student.id, { department, semester, className });
      await loadStudents(search);
      success('Student group saved');
    } catch (err) { error((err as Error).message); }
    finally { setSaving(false); }
  }

  const handleAddStudent = async () => {
    if (!newStudent.name.trim() || !newStudent.email.trim() || !newStudent.password) {
      error('Name, email, and a temporary password are required');
      return;
    }
    try {
      setSaving(true);
      await authService.register({
        name: newStudent.name.trim(),
        email: newStudent.email.trim(),
        password: newStudent.password,
        role: 'student',
        rollNumber: newStudent.rollNumber.trim() || undefined,
      });
      success('Student account created');
      setAddOpen(false);
      setNewStudent({ name: '', email: '', rollNumber: '', password: '' });
      await loadStudents(search);
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Could not create student');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (student: UserWithStats) => {
    try {
      const updated = await userService.updateUser(student.id, { isActive: !(student.isActive ?? true) });
      setSelected(prev => prev ? { ...prev, isActive: updated.isActive } : null);
      success(updated.isActive ? 'Student activated' : 'Student deactivated');
      await loadStudents(search);
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Could not update student');
    }
  };

  return (
    <div className="space-y-5 page-enter">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Students</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage student accounts and monitor performance</p>
        </div>
        {isDemo ? <p className="text-xs text-gray-500">Use the sample roster. Account creation and imports are disabled.</p> :
        <div className="flex flex-wrap gap-2">
          <StudentImport refresh={() => { setPage(1); if (page === 1) void loadStudents(search); }} />
          <Button icon={<UserPlus size={14} />} onClick={() => setAddOpen(true)}>Add Student</Button>
        </div>}
      </div>

      <div className="flex items-center gap-2 bg-white dark:bg-surface-dark rounded-xl border border-gray-200 dark:border-surface-dark-4 px-4 py-2.5 max-w-sm shadow-card">
        <Search size={14} className="text-gray-400" />
        <input value={search} onChange={e => { setSearch(e.target.value); setPage(1); }}
          placeholder="Search students or groups…"
          className="bg-transparent text-sm outline-none flex-1 min-w-0 text-gray-700 dark:text-gray-300 placeholder:text-gray-400" />
      </div>

      <div className="card overflow-x-auto">
        <table className="table-base">
          <thead><tr><th>Student</th><th>Roll No.</th><th>Contact</th><th>Exams</th><th>Avg Score</th><th>Integrity</th><th>Account</th><th></th></tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="text-center py-8 text-sm text-gray-400"><Loader2 size={14} className="inline animate-spin mr-2" />Loading students…</td></tr>
            ) : students.length === 0 ? (
              <tr><td colSpan={8} className="text-center py-8 text-sm text-gray-400">No students found.</td></tr>
            ) : students.map((s, i) => {
              const examsTaken = s.stats?.examsTaken ?? 0;
              const avg = s.stats?.avgPercentage ?? 0;
              const integrity = s.stats?.integrityScore ?? 100;
              const inactive = s.isActive === false;
              const flags = s.stats?.flagCount ?? 0;
              return (
                <tr key={s.id} className="cursor-pointer" onClick={() => setSelected(s)}>
                  <td>
                    <div className="flex items-center gap-2.5">
                      <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${INITIALS_COLORS[i % 5]} text-white text-xs font-bold flex items-center justify-center flex-shrink-0`}>
                        {s.name.split(' ').map(n => n[0]).join('').slice(0, 2)}
                      </div>
                      <span className="font-medium text-gray-900 dark:text-white">{s.name}<span className="block text-xs font-normal text-slate-500 dark:text-slate-400">{[s.department, s.semester, s.className].filter(Boolean).join(' · ')}</span></span>
                    </div>
                  </td>
                  <td data-label="Roll No." className="font-mono text-xs">{s.rollNumber || '—'}</td>
                  <td data-label="Contact" className="text-xs text-gray-500">{s.email || s.phone}</td>
                  <td data-label="Exams">{examsTaken}</td>
                  <td data-label="Avg Score"><span className={`font-semibold ${avg >= 80 ? 'text-green-600' : avg >= 60 ? 'text-amber-600' : 'text-gray-500'}`}>{examsTaken ? `${avg}%` : '—'}</span></td>
                  <td data-label="Integrity">
                    <div className="flex flex-wrap items-center gap-2">
                      <IntegrityBar value={integrity} />
                      {flags > 0 && <Badge variant="flag">{flags} {flags === 1 ? 'flag' : 'flags'}</Badge>}
                    </div>
                  </td>
                  <td data-label="Account">
                    <Badge variant={inactive ? 'ended' : 'live'}>{inactive ? 'Inactive' : 'Active'}</Badge>
                  </td>
                  <td><Button variant="secondary" size="sm">View</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {pages > 1 && <div className="flex items-center justify-center gap-3 text-sm">
        <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
        {page} / {pages}
        <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</Button>
      </div>}

      <Modal open={!!selected} onClose={() => setSelected(null)} size="md"
        title={selected?.name}
        footer={<>
          <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
          {selected && (
            <Button variant={selected.isActive === false ? 'primary' : 'danger'} size="md" onClick={() => handleToggleActive(selected)}>
              {selected.isActive === false ? 'Activate Account' : 'Deactivate Account'}
            </Button>
          )}
        </>}
      >
        {selected && (
          <div className="space-y-4">
            <Badge variant={selected.isActive === false ? 'ended' : 'live'}>
              {selected.isActive === false ? 'Inactive' : 'Active'}
            </Badge>
            <div className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-3">
              {[
                ['Exams Taken', selected.stats?.examsTaken ?? 0],
                ['Avg Score', `${selected.stats?.avgPercentage ?? 0}%`],
                ['Integrity', `${selected.stats?.integrityScore ?? 100}%`],
              ].map(([l, v]) => (
                <div key={l as string} className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3 text-center">
                  <p className="font-sora text-xl font-bold text-gray-900 dark:text-white">{v}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{l}</p>
                </div>
              ))}
            </div>
            <div>
              <p className="label mb-2">Integrity Score</p>
              <div className="h-2 bg-gray-200 dark:bg-surface-dark-4 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${(selected.stats?.integrityScore ?? 100) >= 80 ? 'bg-green-500' : (selected.stats?.integrityScore ?? 100) >= 60 ? 'bg-amber-500' : 'bg-red-500'}`}
                  style={{ width: `${selected.stats?.integrityScore ?? 100}%` }} />
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {(['department', 'semester', 'className'] as const).map(key =>
                <label key={key}><span className="label">{key === 'className' ? 'Class' : key}</span>
                  <input className="input" maxLength={key === 'semester' ? 40 : 100} value={selected[key] ?? ''}
                    onChange={e => setSelected({ ...selected, [key]: e.target.value })} />
                </label>)}
            </div>
            <Button size="sm" variant="secondary" loading={saving} onClick={() => saveGroup(selected)}>Save group</Button>
            <div className="text-xs text-gray-500 space-y-1">
              <p><strong>Contact</strong> {selected.email || selected.phone}</p>
              {selected.institution && <p><strong>Institution</strong> {selected.institution}</p>}
              <p><strong>Roll Number:</strong> {selected.rollNumber || 'Not assigned'}</p>
              <p><strong>Flags Recorded:</strong> {selected.stats?.flagCount ?? 0}</p>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={addOpen} onClose={() => setAddOpen(false)} size="sm"
        title="Add New Student"
        footer={<>
          <Button variant="secondary" onClick={() => setAddOpen(false)}>Cancel</Button>
          <Button loading={saving} onClick={handleAddStudent}>Create Student</Button>
        </>}
      >
        <div className="space-y-3">
          <div><label className="label">Full Name</label><input className="input" value={newStudent.name} onChange={e => setNewStudent(s => ({ ...s, name: e.target.value }))} placeholder="e.g. Aarav Patel" /></div>
          <div><label className="label">Email</label><input type="email" className="input" value={newStudent.email} onChange={e => setNewStudent(s => ({ ...s, email: e.target.value }))} placeholder="aarav@examai.in" /></div>
          <div><label className="label">Roll Number</label><input className="input" value={newStudent.rollNumber} onChange={e => setNewStudent(s => ({ ...s, rollNumber: e.target.value }))} placeholder="2024003" /></div>
          <div><label className="label">Temporary Password</label><input type="password" autoComplete="new-password" className="input" value={newStudent.password} onChange={e => setNewStudent(s => ({ ...s, password: e.target.value }))} /></div>
        </div>
      </Modal>
    </div>
  );
}
