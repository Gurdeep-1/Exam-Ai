import api from '../../services/api';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, Printer, Trophy, Loader2 } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LineChart, Line, CartesianGrid } from 'recharts';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';
import { useToast } from '../../components/shared/Toast';
import { examService } from '../../services/examService';
import { resultService, type RankedResult } from '../../services/resultService';
import type { ExamStats, ExamSummary } from '../../types';

const DIST_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#6366f1', '#8b5cf6'];
const RANK_STYLES = ['text-yellow-500', 'text-gray-400', 'text-amber-700'];

export function ResultsPage() {
  const [searchParams] = useSearchParams();
  const { success, error } = useToast();
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [results, setResults] = useState<RankedResult[]>([]);
  const [stats, setStats] = useState<ExamStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    examService.listAll().then(list => {
      if (!active) return;
      setExams(list);
      const initial = list.find(e => e.id === searchParams.get('examId')) ?? list.find(e => e.status === 'ended') ?? list[0];
      setSelectedExamId(initial?.id ?? '');
      if (!initial) setLoading(false);
    }).catch(() => {
      if (active) { setLoading(false); error('Unable to load exams'); }
    });
    return () => { active = false; };
  }, [searchParams, error]);

  useEffect(() => {
    if (!selectedExamId) return;
    let active = true;
    setResults([]);
    setStats(null);
    setLoading(true);
    Promise.all([
      resultService.getExamResults(selectedExamId),
      resultService.getClassStats(selectedExamId),
    ])
      .then(([res, st]) => {
        if (!active) return;
        setResults(res);
        setStats(st);
      })
      .catch(err => {
        if (active) error((err as { message?: string } | null)?.message || 'Unable to load results');
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; };
  }, [selectedExamId, error]);

  const selectedExam = exams.find(e => e.id === selectedExamId);

  function exportCSV() {
    const rows = [
      ['Rank', 'Name', 'Email', 'Score (%)', 'Marks', 'Flags', 'Grade', 'Status'],
      ...results.map(r => [
        r.rank,
        r.student?.name || r.studentId,
        r.student?.email || '',
        r.percentage == null ? '' : `${Math.round(r.percentage)}%`,
        r.score ?? '',
        r.flags?.length ?? 0,
        r.rank ? r.grade ?? '—' : '—',
        r.status,
      ]),
    ];
    download(rows, 'Results');
  }

  async function exportAttendance() {
    try {
      const { data } = await api.get<{ data: Record<string,string | boolean>[] }>(`/academics/attendance/${selectedExamId}`);
      const fields = ['name','rollNumber','department','semester','className','active','status','startedAt','submittedAt'];
      download([fields, ...data.data.map(row => fields.map(field => row[field]))], 'Attendance');
    } catch (err) { error((err as Error).message); }
  }

  function download(rows: unknown[][], label: string) {
    const csv  = rows.map(row => row.map(value => {
      const text = String(value ?? '');
      const escaped = /^[=+@-]/.test(text.trimStart()) ? "'" + text : text;
      return '"' + escaped.replace(/"/g, '""') + '"';
    }).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `${selectedExam?.title || 'Exam'}_${label}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    success('CSV exported successfully');
  }

  const summaryCards = [
    { label: 'Average Score', value: stats?.attempted ? `${stats.avgPercentage}%` : '—', color: 'text-green-600',  barPct: stats?.avgPercentage ?? 0, barColor: '#22c55e' },
    { label: 'Highest Score', value: stats?.attempted ? `${Math.round(stats.highestScore)}%` : '—', color: 'text-brand-600',  barPct: stats?.highestScore ?? 0,  barColor: '#3b82f6' },
    { label: 'Lowest Score',  value: stats?.attempted ? `${Math.round(stats.lowestScore)}%` : '—',  color: 'text-red-500',    barPct: stats?.lowestScore ?? 0,   barColor: '#ef4444' },
    { label: 'Pass Rate',     value: stats?.attempted ? `${stats.passRate}%` : '—',      color: 'text-green-600',  barPct: stats?.passRate ?? 0,      barColor: '#22c55e' },
    { label: 'Flagged',       value: stats ? String(stats.flaggedStudents) : '0', color: 'text-amber-600', barPct: stats && stats.totalStudents ? Math.round((stats.flaggedStudents / stats.totalStudents) * 100) : 0, barColor: '#f59e0b' },
  ];

  const distData = (stats?.distribution || []).map((d, i) => ({
    ...d,
    fill: DIST_COLORS[i % DIST_COLORS.length],
  }));

  const qData = (stats?.questionAnalysis || []).map((q, i) => ({
    q: `Q${i + 1}`,
    accuracy: q.accuracy,
  }));

  return (
    <div className="space-y-5 page-enter">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Results</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {stats?.attempted ?? 0} graded · {stats?.disqualified ?? 0} disqualified
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap min-w-0 max-sm:w-full">
          <select value={selectedExamId} onChange={e => setSelectedExamId(e.target.value)} className="input text-sm py-2 min-w-0 w-full sm:w-56">
            {exams.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
          <Button variant="secondary" size="sm" icon={<Download size={13} />} onClick={exportCSV} disabled={loading || results.length === 0}>Export CSV</Button>
          <Button variant="secondary" size="sm" icon={<Download size={13} />} disabled={!selectedExamId || loading} onClick={exportAttendance}>Attendance CSV</Button>
          <Button variant="secondary" size="sm" icon={<Printer size={13} />} onClick={() => window.print()}>Print</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {summaryCards.map(s => (
          <div key={s.label} className="card min-w-0 p-3 sm:p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">{s.label}</p>
            <p className={`font-sora text-2xl font-extrabold ${s.color}`}>{s.value}</p>
            <div className="mt-2 h-1.5 bg-gray-100 dark:bg-surface-dark-4 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${s.barPct}%`, background: s.barColor }} />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="card p-5">
          <h2 className="section-title mb-4">Score Distribution</h2>
          {distData.length > 0 ? (
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={distData} barSize={32}>
                <XAxis dataKey="range" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis hide />
                <Tooltip
                  contentStyle={{ fontSize: 12, borderRadius: 10, border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}
                  formatter={(v) => [`${v} students`, 'Count']}
                />
                <Bar dataKey="count" radius={[6,6,0,0]}>
                  {distData.map((d, i) => <Cell key={i} fill={d.fill} fillOpacity={0.85} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-16 text-center text-sm text-gray-400">No submissions for this exam yet.</p>
          )}
        </div>

        <div className="card p-5">
          <h2 className="section-title mb-4">Question-wise Accuracy</h2>
          {qData.length > 0 ? (
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={qData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="q" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                <YAxis domain={[0,100]} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} unit="%" />
                <Tooltip
                  contentStyle={{ fontSize: 12, borderRadius: 10, border: '1px solid #e2e8f0' }}
                  formatter={(v) => [`${v}%`, 'Accuracy']}
                />
                <Line type="monotone" dataKey="accuracy" stroke="#3b82f6" strokeWidth={2.5} dot={{ fill: '#3b82f6', r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="py-16 text-center text-sm text-gray-400">Question analytics will appear after submissions.</p>
          )}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100 dark:border-surface-dark-4">
          <Trophy size={16} className="text-yellow-500" />
          <h2 className="section-title">Student Rankings — {selectedExam?.title || 'Exam'}</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="table-base">
            <thead>
              <tr><th>Rank</th><th>Student</th><th>Percentage</th><th>Raw score</th><th>Flags</th><th>Grade</th><th>Status</th></tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="text-center py-8 text-sm text-gray-400"><Loader2 size={14} className="inline animate-spin mr-2" />Loading results…</td></tr>
              ) : results.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-8 text-sm text-gray-400">No completed attempts for this exam yet.</td></tr>
              ) : results.map(r => {
                const name = r.student?.name || r.studentId;
                const init = name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase();
                const pct = Math.round(r.percentage ?? 0);
                const flagCount = r.flags?.length ?? 0;
                return (
                  <tr key={r.id}>
                    <td data-label="Rank">
                      <span className={`font-mono font-bold text-sm ${RANK_STYLES[(r.rank ?? 0) - 1] ?? 'text-gray-400'}`}>
                        {r.rank ? '#' + r.rank : '—'}
                      </span>
                    </td>
                    <td data-label="Student">
                      <div className="flex items-center gap-2.5">
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-500 text-white text-xs font-bold flex items-center justify-center flex-shrink-0">
                          {init}
                        </div>
                        <div>
                          <span className="font-medium text-gray-900 dark:text-white">{name}</span>
                          {r.student?.rollNumber && <span className="block text-[10px] text-gray-400 font-mono">{r.student.rollNumber}</span>}
                        </div>
                      </div>
                    </td>
                    <td data-label="Percentage">
                      <span className={`font-bold ${pct >= 80 ? 'text-green-600' : pct >= 60 ? 'text-amber-600' : 'text-red-500'}`}>
                        {r.percentage == null ? '—' : `${pct}%`}
                      </span>
                    </td>
                    <td data-label="Raw score">{r.score ?? '—'}</td>
                    <td data-label="Flags">
                      {flagCount === 0
                        ? <Badge variant="live">None</Badge>
                        : <Badge variant="flag">{flagCount} flag{flagCount > 1 ? 's' : ''}</Badge>}
                    </td>
                    <td data-label="Grade"><Badge variant="blue">{r.rank ? r.grade || '—' : '—'}</Badge></td>
                    <td data-label="Status"><Badge variant={r.status === 'disqualified' ? 'flag' : 'live'}>{r.status}</Badge></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
