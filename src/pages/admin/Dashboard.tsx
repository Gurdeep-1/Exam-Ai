import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, Users, Flag, TrendingUp, Eye, BarChart2, Plus } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';
import { examService } from '../../services/examService';
import { proctorService, type ProctorFlagItem } from '../../services/proctorService';
import { resultService } from '../../services/resultService';
import type { ExamSummary } from '../../types';

const DIST_COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#6366f1', '#8b5cf6'];

export function Dashboard() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [flags, setFlags] = useState<ProctorFlagItem[]>([]);
  const [totalExams, setTotalExams] = useState(0);
  const [failed, setFailed] = useState(false);
  const [gradedTitle, setGradedTitle] = useState('');
  const [activeExams, setActiveExams] = useState(0);
  const [studentsOnline, setStudentsOnline] = useState(0);
  const [avgPct, setAvgPct] = useState<number | null>(null);
  const [chartData, setChartData] = useState<Array<{ range: string; count: number; fill: string }>>([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const [examPage, examStats, recentFlags] = await Promise.all([
          examService.getExams({ limit: 8 }),
          examService.getStats(),
          proctorService.getFlags('all'),
        ]);
        if (!mounted) return;
        const list = examPage.data;
        setExams(list);
        setTotalExams(examPage.total);
        setActiveExams(examStats.activeExams ?? 0);
        setStudentsOnline(examStats.studentsOnline ?? 0);
        setFlags(recentFlags.filter(flag => !flag.resolved));

        const targetExam = examStats.latestGraded;
        setGradedTitle(targetExam?.title ?? '');
        if (!targetExam) {
          setAvgPct(null);
          setChartData([]);
        }
        if (targetExam) {
          const stats = await resultService.getClassStats(targetExam.id);
          if (mounted && stats) {
            setAvgPct(stats.avgPercentage ?? null);
            setChartData(
              (stats.distribution || []).map((d, i) => ({
                range: d.range,
                count: d.count,
                fill: DIST_COLORS[i % DIST_COLORS.length],
              }))
            );
          }
        }
        if (mounted) setFailed(false);
      } catch {
        if (mounted) setFailed(true);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(load, 30000);
    return () => { mounted = false; clearInterval(timer); };
  }, []);

  const stats = [
    { label: 'Active Exams',    value: loading ? '—' : String(activeExams),    delta: `${totalExams} total exams`,   up: true,  icon: ClipboardList, color: 'text-brand-600',  bg: 'bg-brand-50 dark:bg-brand-900/20' },
    { label: 'Active Attempts', value: loading ? '—' : String(studentsOnline), delta: 'Currently in progress',         up: true,  icon: Users,         color: 'text-teal-600',   bg: 'bg-teal-50 dark:bg-teal-900/20' },
    { label: 'Open Flags',    value: loading ? '—' : String(flags.length),   delta: flags.length ? 'Needs review' : 'All clear', up: flags.length === 0, icon: Flag, color: 'text-amber-600', bg: 'bg-amber-50 dark:bg-amber-900/20' },
    { label: 'Avg. Score',      value: loading ? '—' : (avgPct !== null ? `${avgPct}%` : '—'), delta: gradedTitle || 'No graded exams', up: true, icon: TrendingUp, color: 'text-purple-600', bg: 'bg-purple-50 dark:bg-purple-900/20' },
  ];

  return (
    <div className="space-y-6 page-enter">
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">Overview · Refreshes every 30 seconds</p>
        </div>
        <Button icon={<Plus size={14} />} onClick={() => navigate('/admin/exams')} size="md">New Exam</Button>
      </div>

      {failed && <p role="alert" className="text-amber-700">Dashboard refresh failed. Counts may be outdated.</p>}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map(s => (
          <div key={s.label} className="card min-w-0 p-3 sm:p-5 flex flex-col sm:flex-row items-start gap-2 sm:gap-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${s.bg}`}>
              <s.icon size={20} className={s.color} />
            </div>
            <div className="min-w-0 max-w-full [overflow-wrap:anywhere]">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">{s.label}</p>
              {loading ? <div role="status" aria-label="Loading statistic" className="my-2 h-6 w-14 rounded bg-slate-200 motion-safe:animate-pulse dark:bg-slate-700" />
                : <p key={s.value} className="font-sora text-2xl font-extrabold text-gray-900 motion-safe:animate-fade-up dark:text-white">{s.value}</p>}
              <p className={`text-xs mt-0.5 ${s.up ? 'text-green-600' : 'text-amber-600'}`}>{loading ? 'Loading…' : s.delta}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <div className="xl:col-span-3 card overflow-hidden">
          <div className="flex items-center justify-between flex-wrap gap-2 px-4 sm:px-5 py-4 border-b border-gray-100 dark:border-surface-dark-4">
            <h2 className="section-title">Recent Exams</h2>
            <Button variant="secondary" size="sm" icon={<Plus size={12} />} onClick={() => navigate('/admin/exams')}>Manage</Button>
          </div>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Exam</th><th>Duration</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {exams.length === 0 ? (
                  <tr><td colSpan={4} className="text-center py-8 text-sm text-gray-400">{loading ? 'Loading exams…' : 'No exams yet.'}</td></tr>
                ) : exams.map(e => (
                  <tr key={e.id}>
                    <td><div className="font-medium text-gray-900 dark:text-white">{e.title}</div><div className="text-xs text-gray-400">{e.subject} · {e.grade}</div></td>
                    <td data-label="Duration">{e.duration} min</td>
                    <td data-label="Status"><Badge variant={e.status === 'scheduled' ? 'blue' : e.status === 'cancelled' ? 'gray' : e.status} dot={e.status === 'live'}>{e.status.charAt(0).toUpperCase() + e.status.slice(1)}</Badge></td>
                    <td>
                      {e.status === 'live'
                        ? <Button variant="secondary" size="sm" icon={<Eye size={12} />} onClick={() => navigate(`/admin/proctor?examId=${e.id}`)}>Monitor</Button>
                        : e.status === 'ended'
                        ? <Button variant="secondary" size="sm" icon={<BarChart2 size={12} />} onClick={() => navigate(`/admin/results?examId=${e.id}`)}>Results</Button>
                        : <Button variant="secondary" size="sm" onClick={() => navigate('/admin/exams')}>Edit</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-2 min-w-0 flex flex-col gap-4">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between flex-wrap gap-2 px-4 sm:px-5 py-4 border-b border-gray-100 dark:border-surface-dark-4">
              <h2 className="section-title">Unresolved flags</h2>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-green-600">Latest five</span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-surface-dark-4">
              {flags.length === 0 ? (
                <p className="px-5 py-6 text-center text-sm text-gray-400">No unresolved flags.</p>
              ) : flags.slice(0, 5).map(f => (
                <div key={f.id} className="flex items-center gap-3 px-5 py-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs flex-shrink-0 ${f.severity === 'high' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'}`}>
                    <Flag size={13} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{f.studentName || f.studentId}</p>
                    <p className="text-xs text-gray-400 truncate">{f.description || f.type}</p>
                  </div>
                  <Badge variant={f.severity === 'high' ? 'flag' : 'amber'}>{f.severity}</Badge>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-5">
            <h2 className="section-title mb-4">Score Distribution {gradedTitle && `· ${gradedTitle}`}</h2>
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height={120}>
                <BarChart data={chartData} barSize={18}>
                  <XAxis dataKey="range" tick={{ fontSize: 9, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis hide />
                  <Tooltip
                    contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #e2e8f0' }}
                    formatter={(v) => [`${v} students`, 'Count']}
                  />
                  <Bar dataKey="count" radius={[4,4,0,0]}>
                    {chartData.map((entry, i) => <Cell key={i} fill={entry.fill} fillOpacity={0.85} />)}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-8 text-center text-sm text-gray-400">No graded submissions yet.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
