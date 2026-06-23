import { useState } from 'react';
import { UserPlus, Search } from 'lucide-react';
import { Button } from '../../components/shared/Button';
import { Badge } from '../../components/shared/Badge';
import { Modal } from '../../components/shared/Modal';

const STUDENTS = [
  { id: 's1', name: 'Aditya Kumar',  roll: '2024001', grade: 'Grade 12 A', exams: 4, avg: 81, integrity: 95, status: 'active' as const },
  { id: 's2', name: 'Priya Sharma',  roll: '2024002', grade: 'Grade 12 A', exams: 4, avg: 76, integrity: 60, status: 'flagged' as const },
  { id: 's3', name: 'Rahul Singh',   roll: '2024003', grade: 'Grade 12 B', exams: 3, avg: 88, integrity: 92, status: 'active' as const },
  { id: 's4', name: 'Ananya Joshi',  roll: '2024004', grade: 'Grade 11 A', exams: 2, avg: 92, integrity: 98, status: 'active' as const },
  { id: 's5', name: 'Arjun Mehra',   roll: '2024005', grade: 'Grade 11 B', exams: 3, avg: 68, integrity: 45, status: 'flagged' as const },
];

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
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<typeof STUDENTS[0] | null>(null);

  const filtered = STUDENTS.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.roll.includes(search)
  );

  return (
    <div className="space-y-5 page-enter">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Students</h1>
          <p className="text-sm text-gray-500 mt-0.5">Manage student accounts and monitor performance</p>
        </div>
        <Button icon={<UserPlus size={14} />}>Add Student</Button>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2 bg-white dark:bg-surface-dark rounded-xl border border-gray-200 dark:border-surface-dark-4 px-4 py-2.5 max-w-sm shadow-card">
        <Search size={14} className="text-gray-400" />
        <input value={search} onChange={e => setSearch(e.target.value)}
          placeholder="Search by name or roll number…"
          className="bg-transparent text-sm outline-none flex-1 text-gray-700 dark:text-gray-300 placeholder:text-gray-400" />
      </div>

      <div className="card overflow-hidden">
        <table className="table-base">
          <thead><tr><th>Student</th><th>Roll No.</th><th>Grade</th><th>Exams</th><th>Avg Score</th><th>Integrity</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {filtered.map((s, i) => (
              <tr key={s.id} className="cursor-pointer" onClick={() => setSelected(s)}>
                <td>
                  <div className="flex items-center gap-2.5">
                    <div className={`w-8 h-8 rounded-lg bg-gradient-to-br ${INITIALS_COLORS[i % 5]} text-white text-xs font-bold flex items-center justify-center flex-shrink-0`}>
                      {s.name.split(' ').map(n => n[0]).join('')}
                    </div>
                    <span className="font-medium text-gray-900 dark:text-white">{s.name}</span>
                  </div>
                </td>
                <td className="font-mono text-xs">{s.roll}</td>
                <td>{s.grade}</td>
                <td>{s.exams}</td>
                <td><span className={`font-semibold ${s.avg >= 80 ? 'text-green-600' : s.avg >= 60 ? 'text-amber-600' : 'text-red-600'}`}>{s.avg}%</span></td>
                <td><IntegrityBar value={s.integrity} /></td>
                <td><Badge variant={s.status === 'active' ? 'live' : 'flag'}>{s.status === 'active' ? 'Active' : 'Flagged'}</Badge></td>
                <td><Button variant="secondary" size="sm">View</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Student Profile Modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} size="md"
        title={selected?.name}
        footer={<>
          <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
          <Button variant="danger" size="md">Flag for Review</Button>
          <Button>Message</Button>
        </>}
      >
        {selected && (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {[['Exams Taken', selected.exams], ['Avg Score', `${selected.avg}%`], ['Integrity', `${selected.integrity}%`]].map(([l, v]) => (
                <div key={l as string} className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3 text-center">
                  <p className="font-sora text-xl font-bold text-gray-900 dark:text-white">{v}</p>
                  <p className="text-xs text-gray-400 mt-0.5">{l}</p>
                </div>
              ))}
            </div>
            <div>
              <p className="label mb-2">Integrity Score</p>
              <div className="h-2 bg-gray-200 dark:bg-surface-dark-4 rounded-full overflow-hidden">
                <div className={`h-full rounded-full transition-all ${selected.integrity >= 80 ? 'bg-green-500' : selected.integrity >= 60 ? 'bg-amber-500' : 'bg-red-500'}`}
                  style={{ width: `${selected.integrity}%` }} />
              </div>
            </div>
            <div>
              <p className="label mb-2">Recent Exams</p>
              <table className="table-base">
                <thead><tr><th>Exam</th><th>Score</th><th>Grade</th></tr></thead>
                <tbody>
                  {[['Physics Midterm','84%','A'],['Chemistry Final','81%','B+'],['Math Quiz','79%','B+']].map(([e,s,g]) => (
                    <tr key={e}><td className="font-medium text-gray-900 dark:text-white">{e}</td><td>{s}</td><td><Badge variant="blue">{g}</Badge></td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
