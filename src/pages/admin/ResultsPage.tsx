import { useState } from 'react';
import { Download, Printer, Trophy } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell, LineChart, Line, CartesianGrid } from 'recharts';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';
import { useToast } from '../../components/shared/Toast';

const SUMMARY = [
  { label: 'Average Score', value: '74%',   color: 'text-green-600',  barPct: 74,  barColor: '#22c55e' },
  { label: 'Highest Score', value: '92%',   color: 'text-brand-600',  barPct: 92,  barColor: '#3b82f6' },
  { label: 'Lowest Score',  value: '41%',   color: 'text-red-500',    barPct: 41,  barColor: '#ef4444' },
  { label: 'Pass Rate',     value: '92.5%', color: 'text-green-600',  barPct: 92,  barColor: '#22c55e' },
  { label: 'Flagged',       value: '6',     color: 'text-amber-600',  barPct: 15,  barColor: '#f59e0b' },
];

const DIST = [
  { range: '0–40%',  label: 'Fail', count: 2,  fill: '#ef4444' },
  { range: '41–59%', label: 'D',    count: 4,  fill: '#f59e0b' },
  { range: '60–69%', label: 'C',    count: 8,  fill: '#22c55e' },
  { range: '70–79%', label: 'B',    count: 12, fill: '#3b82f6' },
  { range: '80–89%', label: 'A',    count: 10, fill: '#6366f1' },
  { range: '90–100%',label: 'A+',   count: 4,  fill: '#8b5cf6' },
];

const Q_ANALYSIS = [
  { q: 'Q1', accuracy: 88 }, { q: 'Q2', accuracy: 72 }, { q: 'Q3', accuracy: 45 },
  { q: 'Q4', accuracy: 91 }, { q: 'Q5', accuracy: 60 }, { q: 'Q6', accuracy: 38 },
  { q: 'Q7', accuracy: 76 }, { q: 'Q8', accuracy: 83 },
];

const STUDENTS = [
  { rank: 1, name: 'Ananya Joshi',  init: 'AJ', grad: 'from-purple-500 to-pink-500',  score: '92%', correct: '37/40', time: '62 min', flags: 0, grade: 'A+' },
  { rank: 2, name: 'Rahul Singh',   init: 'RS', grad: 'from-teal-500 to-cyan-500',    score: '88%', correct: '35/40', time: '78 min', flags: 0, grade: 'A'  },
  { rank: 3, name: 'Aditya Kumar',  init: 'AK', grad: 'from-blue-500 to-indigo-500',  score: '81%', correct: '33/40', time: '85 min', flags: 0, grade: 'B+' },
  { rank: 4, name: 'Priya Sharma',  init: 'PS', grad: 'from-red-500 to-orange-500',   score: '76%', correct: '30/40', time: '90 min', flags: 2, grade: 'B'  },
  { rank: 5, name: 'Arjun Mehra',   init: 'AM', grad: 'from-amber-500 to-orange-400', score: '68%', correct: '27/40', time: '89 min', flags: 3, grade: 'C+' },
];

const RANK_STYLES = ['text-yellow-500', 'text-gray-400', 'text-amber-700'];

const EXAMS = ['Chemistry Final', 'Physics Midterm', 'Mathematics Quiz'];

export function ResultsPage() {
  const { success } = useToast();
  const [selectedExam, setSelectedExam] = useState(EXAMS[0]);

  function exportCSV() {
    const rows = [
      ['Rank','Name','Score','Correct','Time','Flags','Grade'],
      ...STUDENTS.map(s => [s.rank, s.name, s.score, s.correct, s.time, s.flags, s.grade]),
    ];
    const csv  = rows.map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a'); a.href = url; a.download = `${selectedExam}_Results.csv`; a.click();
    URL.revokeObjectURL(url);
    success('CSV exported successfully');
  }

  return (
    <div className="space-y-5 page-enter">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Results</h1>
          <p className="text-sm text-gray-500 mt-0.5">40 students · Completed Jun 5, 2026</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={selectedExam} onChange={e => setSelectedExam(e.target.value)}
            className="input text-sm py-2 w-48">
            {EXAMS.map(e => <option key={e}>{e}</option>)}
          </select>
          <Button variant="secondary" size="sm" icon={<Download size={13}/>} onClick={exportCSV}>Export CSV</Button>
          <Button variant="secondary" size="sm" icon={<Printer size={13}/>} onClick={() => window.print()}>Print</Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {SUMMARY.map(s => (
          <div key={s.label} className="card p-4">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">{s.label}</p>
            <p className={`font-sora text-2xl font-extrabold ${s.color}`}>{s.value}</p>
            <div className="mt-2 h-1.5 bg-gray-100 dark:bg-surface-dark-4 rounded-full overflow-hidden">
              <div className="h-full rounded-full transition-all duration-700" style={{ width: `${s.barPct}%`, background: s.barColor }} />
            </div>
          </div>
        ))}
      </div>

      {/* Charts row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Score Distribution */}
        <div className="card p-5">
          <h2 className="section-title mb-4">Score Distribution</h2>
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={DIST} barSize={32}>
              <XAxis dataKey="range" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
              <YAxis hide />
              <Tooltip
                contentStyle={{ fontSize: 12, borderRadius: 10, border: '1px solid #e2e8f0', boxShadow: '0 4px 16px rgba(0,0,0,0.08)' }}
                formatter={(v) => [`${v} students`, 'Count']}
              />
              <Bar dataKey="count" radius={[6,6,0,0]}>
                {DIST.map((d, i) => <Cell key={i} fill={d.fill} fillOpacity={0.85} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* Question-wise accuracy */}
        <div className="card p-5">
          <h2 className="section-title mb-4">Question-wise Accuracy</h2>
          <ResponsiveContainer width="100%" height={180}>
            <LineChart data={Q_ANALYSIS}>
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
        </div>
      </div>

      {/* Leaderboard */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2 px-5 py-4 border-b border-gray-100 dark:border-surface-dark-4">
          <Trophy size={16} className="text-yellow-500" />
          <h2 className="section-title">Student Rankings — {selectedExam}</h2>
        </div>
        <table className="table-base">
          <thead>
            <tr><th>Rank</th><th>Student</th><th>Score</th><th>Correct</th><th>Time</th><th>Flags</th><th>Grade</th></tr>
          </thead>
          <tbody>
            {STUDENTS.map(s => (
              <tr key={s.rank}>
                <td>
                  <span className={`font-mono font-bold text-sm ${RANK_STYLES[s.rank - 1] ?? 'text-gray-400'}`}>
                    #{s.rank}
                  </span>
                </td>
                <td>
                  <div className="flex items-center gap-2.5">
                    <div className={`w-7 h-7 rounded-lg bg-gradient-to-br ${s.grad} text-white text-xs font-bold flex items-center justify-center flex-shrink-0`}>
                      {s.init}
                    </div>
                    <span className="font-medium text-gray-900 dark:text-white">{s.name}</span>
                  </div>
                </td>
                <td>
                  <span className={`font-bold ${parseFloat(s.score) >= 80 ? 'text-green-600' : parseFloat(s.score) >= 60 ? 'text-amber-600' : 'text-red-500'}`}>
                    {s.score}
                  </span>
                </td>
                <td>{s.correct}</td>
                <td>{s.time}</td>
                <td>
                  {s.flags === 0
                    ? <Badge variant="live">None</Badge>
                    : <Badge variant="flag">{s.flags} flags</Badge>}
                </td>
                <td><Badge variant="blue">{s.grade}</Badge></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
