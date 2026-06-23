import { useNavigate } from 'react-router-dom';
import { ClipboardList, Users, Flag, TrendingUp, Eye, BarChart2, Plus } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';

const stats = [
  { label: 'Active Exams',    value: '3',   delta: '+1 from yesterday', up: true,  icon: ClipboardList, color: 'text-brand-600',  bg: 'bg-brand-50 dark:bg-brand-900/20' },
  { label: 'Students Online', value: '47',  delta: '+12 in last hour',  up: true,  icon: Users,         color: 'text-teal-600',   bg: 'bg-teal-50 dark:bg-teal-900/20' },
  { label: 'Flags Raised',    value: '6',   delta: 'Needs review',       up: false, icon: Flag,          color: 'text-amber-600',  bg: 'bg-amber-50 dark:bg-amber-900/20' },
  { label: 'Avg. Score',      value: '74%', delta: '+3% vs last batch',  up: true,  icon: TrendingUp,    color: 'text-purple-600', bg: 'bg-purple-50 dark:bg-purple-900/20' },
];

const exams = [
  { id: '1', title: 'Physics Midterm',   subject: 'Grade 12',  students: '32/35', status: 'live' as const,   date: 'Jun 6' },
  { id: '2', title: 'Mathematics Quiz',  subject: 'Grade 11',  students: '28/30', status: 'live' as const,   date: 'Jun 6' },
  { id: '3', title: 'Chemistry Final',   subject: 'Grade 12',  students: '40/40', status: 'ended' as const,  date: 'Jun 5' },
  { id: '4', title: 'English Literature',subject: 'Grade 10',  students: '0/25',  status: 'draft' as const,  date: 'Jun 8' },
];

const flags = [
  { name: 'Priya Sharma',  exam: 'Physics Midterm',  issue: 'Multiple faces detected', severity: 'High' },
  { name: 'Arjun Mehra',   exam: 'Math Quiz',         issue: 'Tab switch ×3',           severity: 'High' },
  { name: 'Kavya Reddy',   exam: 'Physics Midterm',  issue: 'Face not visible',         severity: 'Medium' },
];

const chartData = [
  { range: '0–40%',  count: 2,  fill: '#ef4444' },
  { range: '41–59%', count: 4,  fill: '#f59e0b' },
  { range: '60–69%', count: 8,  fill: '#22c55e' },
  { range: '70–79%', count: 12, fill: '#3b82f6' },
  { range: '80–89%', count: 10, fill: '#6366f1' },
  { range: '90–100%',count: 4,  fill: '#8b5cf6' },
];

export function Dashboard() {
  const navigate = useNavigate();
  return (
    <div className="space-y-6 page-enter">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-0.5">Welcome back — here's what's happening today</p>
        </div>
        <Button icon={<Plus size={14} />} onClick={() => navigate('/admin/exams')} size="md">New Exam</Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
        {stats.map(s => (
          <div key={s.label} className="card p-5 flex items-start gap-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center flex-shrink-0 ${s.bg}`}>
              <s.icon size={20} className={s.color} />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">{s.label}</p>
              <p className="font-sora text-2xl font-extrabold text-gray-900 dark:text-white">{s.value}</p>
              <p className={`text-xs mt-0.5 ${s.up ? 'text-green-600' : 'text-amber-600'}`}>{s.delta}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Two columns */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        {/* Exams table */}
        <div className="xl:col-span-3 card overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-surface-dark-4">
            <h2 className="section-title">Recent Exams</h2>
            <Button variant="secondary" size="sm" icon={<Plus size={12} />}>Create</Button>
          </div>
          <table className="table-base">
            <thead><tr><th>Exam</th><th>Students</th><th>Status</th><th></th></tr></thead>
            <tbody>
              {exams.map(e => (
                <tr key={e.id}>
                  <td><div className="font-medium text-gray-900 dark:text-white">{e.title}</div><div className="text-xs text-gray-400">{e.subject}</div></td>
                  <td>{e.students}</td>
                  <td><Badge variant={e.status} dot={e.status === 'live'}>{e.status.charAt(0).toUpperCase() + e.status.slice(1)}</Badge></td>
                  <td>
                    {e.status === 'live'
                      ? <Button variant="secondary" size="sm" icon={<Eye size={12} />} onClick={() => navigate('/admin/proctor')}>Monitor</Button>
                      : e.status === 'ended'
                      ? <Button variant="secondary" size="sm" icon={<BarChart2 size={12} />} onClick={() => navigate('/admin/results')}>Results</Button>
                      : <Button variant="secondary" size="sm">Edit</Button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Flags + Chart */}
        <div className="xl:col-span-2 flex flex-col gap-4">
          {/* Flags */}
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-surface-dark-4">
              <h2 className="section-title">AI Flag Alerts</h2>
              <span className="flex items-center gap-1.5 text-xs font-semibold text-green-600"><span className="live-dot" />Live</span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-surface-dark-4">
              {flags.map(f => (
                <div key={f.name} className="flex items-center gap-3 px-5 py-3">
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs flex-shrink-0 ${f.severity === 'High' ? 'bg-red-50 text-red-600' : 'bg-amber-50 text-amber-600'}`}>
                    <Flag size={13} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{f.name}</p>
                    <p className="text-xs text-gray-400 truncate">{f.issue}</p>
                  </div>
                  <Badge variant={f.severity === 'High' ? 'flag' : 'amber'}>{f.severity}</Badge>
                </div>
              ))}
            </div>
          </div>

          {/* Score distribution mini chart */}
          <div className="card p-5">
            <h2 className="section-title mb-4">Score Distribution</h2>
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
          </div>
        </div>
      </div>
    </div>
  );
}
