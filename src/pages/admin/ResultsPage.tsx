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
  const [selectedExamId, setSelectedExamId] = useState<string>(searchParams.get('examId') || '');
  const [results, setResults] = useState<RankedResult[]>([]);
  const [stats, setStats] = useState<ExamStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    examService.getExams({ limit: 50 }).then(page => {
      setExams(page.data);
      if (!selectedExamId && page.data.length > 0) {
        const ended = page.data.find(e => e.status === 'ended') || page.data[0];
        setSelectedExamId(ended.id);
      }
    }).catch(() => {});
  }, [selectedExamId]);

  useEffect(() => {
    if (!selectedExamId) return;
    let active = true;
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
        `${Math.round(r.percentage ?? 0)}%`,
        r.score ?? 0,
        r.flags?.length ?? 0,
        r.grade ?? '—',
        r.status,
      ]),
    ];
    const csv  = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url;
    a.download = `${selectedExam?.title || 'Exam'}_Results.csv`;
    a.click();
    URL.revokeObjectURL(url);
    success('CSV exported successfully');
  }

  const summaryCards = [
    { label: 'Average Score', value: stats ? `${stats.avgPercentage}%` : '—', color: 'text-green-600',  barPct: stats?.avgPercentage ?? 0, barColor: '#22c55e' },
    { label: 'Highest Score', value: stats ? `${Math.round(stats.highestScore)}%` : '—', color: 'text-brand-600',  barPct: stats?.highestScore ?? 0,  barColor: '#3b82f6' },
    { label: 'Lowest Score',  value: stats ? `${Math.round(stats.lowestScore)}%` : '—',  color: 'text-red-500',    barPct: stats?.lowestScore ?? 0,   barColor: '#ef4444' },
    { label: 'Pass Rate',     value: stats ? `${stats.passRate}%` : '—',      color: 'text-green-600',  barPct: stats?.passRate ?? 0,      barColor: '#22c55e' },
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
            {results.length} submission{results.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={selectedExamId} onChange={e => setSelectedExamId(e.target.value)} className="input text-sm py-2 w-56">
            {exams.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </select>
          <Button variant="secondary" size="sm" icon={<Download size={13} />} onClick={exportCSV} disabled={results.length === 0}>Export CSV</Button>
          <Button variant="secondary" size="sm" icon={<Printer size={13} />} onClick={() => window.print()}>Print</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {summaryCards.map(s => (
          <div key={s.label} className="card p-4">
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
        <table className="table-base">
          <thead>
            <tr><th>Rank</th><th>Student</th><th>Percentage</th><th>Score</th><th>Flags</th><th>Grade</th><th>Status</th></tr>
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
                  <td>
                    <span className={`font-mono font-bold text-sm ${RANK_STYLES[r.rank - 1] ?? 'text-gray-400'}`}>
                      #{r.rank}
                    </span>
                  </td>
                  <td>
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
                  <td>
                    <span className={`font-bold ${pct >= 80 ? 'text-green-600' : pct >= 60 ? 'text-amber-600' : 'text-red-500'}`}>
                      {pct}%
                    </span>
                  </td>
                  <td>{r.score ?? 0}</td>
                  <td>
                    {flagCount === 0
                      ? <Badge variant="live">None</Badge>
                      : <Badge variant="flag">{flagCount} flag{flagCount > 1 ? 's' : ''}</Badge>}
                  </td>
                  <td><Badge variant="blue">{r.grade || '—'}</Badge></td>
                  <td><Badge variant={r.status === 'disqualified' ? 'flag' : 'live'}>{r.status}</Badge></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
