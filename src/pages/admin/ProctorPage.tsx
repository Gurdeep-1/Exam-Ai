import { useState } from 'react';
import { AlertTriangle, CheckCircle, Eye, Send, Ban } from 'lucide-react';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useToast } from '../../components/shared/Toast';

type StudentStatus = 'ok' | 'warn' | 'flag';

interface Student {
  id: string; name: string; initials: string; gradient: string;
  status: StudentStatus; issue?: string;
  checks: { label: string; value: string; status: StudentStatus }[];
}

const STUDENTS: Student[] = [
  { id:'s1', name:'Aditya Kumar',  initials:'AK', gradient:'from-blue-500 to-indigo-500',   status:'ok',
    checks:[['Face','✓ Detected','ok'],['Eyes','✓ On screen','ok'],['Audio','✓ Normal','ok'],['Tab','✓ Active','ok']].map(([label,value,status])=>({label,value,status:status as StudentStatus})) },
  { id:'s2', name:'Priya Sharma',  initials:'PS', gradient:'from-red-500 to-orange-500',    status:'flag', issue:'Multiple faces detected',
    checks:[['Face','⚠ 2 Faces','flag'],['Eyes','✓ On screen','ok'],['Audio','✓ Normal','ok'],['Tab','✓ Active','ok']].map(([label,value,status])=>({label,value,status:status as StudentStatus})) },
  { id:'s3', name:'Rahul Singh',   initials:'RS', gradient:'from-teal-500 to-cyan-500',     status:'ok',
    checks:[['Face','✓ Detected','ok'],['Eyes','✓ On screen','ok'],['Audio','✓ Normal','ok'],['Tab','✓ Active','ok']].map(([label,value,status])=>({label,value,status:status as StudentStatus})) },
  { id:'s4', name:'Ananya Joshi',  initials:'AJ', gradient:'from-purple-500 to-pink-500',   status:'ok',
    checks:[['Face','✓ Detected','ok'],['Eyes','✓ On screen','ok'],['Audio','⚠ Spike','warn'],['Tab','✓ Active','ok']].map(([label,value,status])=>({label,value,status:status as StudentStatus})) },
  { id:'s5', name:'Arjun Mehra',   initials:'AM', gradient:'from-amber-500 to-orange-500',  status:'flag', issue:'Tab switch ×3',
    checks:[['Face','✓ Detected','ok'],['Eyes','↗ Away','warn'],['Audio','✓ Normal','ok'],['Tab','✗ 3 switches','flag']].map(([label,value,status])=>({label,value,status:status as StudentStatus})) },
  { id:'s6', name:'Kavya Reddy',   initials:'KR', gradient:'from-cyan-500 to-blue-500',     status:'warn', issue:'Face not visible',
    checks:[['Face','! Not visible','warn'],['Eyes','Unknown','warn'],['Audio','✓ Normal','ok'],['Tab','✓ Active','ok']].map(([label,value,status])=>({label,value,status:status as StudentStatus})) },
];

const LOG = [
  { type:'flag', icon:AlertTriangle, msg:<><b>Priya Sharma</b> — 2 faces detected. Warning sent.</>, time:'14:35' },
  { type:'flag', icon:AlertTriangle, msg:<><b>Arjun Mehra</b> — Tab switched 3×. Flagged.</>,        time:'14:31' },
  { type:'warn', icon:Eye,           msg:<><b>Kavya Reddy</b> — Face not detected (45s).</>,           time:'14:28' },
  { type:'ok',   icon:CheckCircle,   msg:<><b>Aditya Kumar</b> — Identity verified.</>,                time:'14:24' },
  { type:'ok',   icon:CheckCircle,   msg:<><b>Rahul Singh</b> — Identity verified.</>,                 time:'14:22' },
];

const statusBorder = { ok: 'border-gray-200 dark:border-surface-dark-4', warn: 'border-amber-300', flag: 'border-red-400' };
const checkColor   = { ok: 'text-green-600', warn: 'text-amber-600', flag: 'text-red-600' };

export function ProctorPage() {
  const { success } = useToast();
  const [selected, setSelected] = useState<Student | null>(null);
  const [filter,   setFilter]   = useState<'all' | 'flagged'>('all');

  const visible = filter === 'flagged' ? STUDENTS.filter(s => s.status !== 'ok') : STUDENTS;

  return (
    <div className="space-y-4 page-enter">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Live Proctoring</h1>
          <div className="flex items-center gap-3 mt-0.5">
            <span className="flex items-center gap-1.5 text-sm text-gray-500"><span className="live-dot" />{STUDENTS.length} students active</span>
            <span className="text-gray-300">·</span>
            <span className="text-sm text-red-500 font-medium">{STUDENTS.filter(s=>s.status==='flag').length} flagged</span>
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant={filter==='all' ? 'primary' : 'secondary'} size="sm" onClick={() => setFilter('all')}>All Students</Button>
          <Button variant={filter==='flagged' ? 'primary' : 'secondary'} size="sm" onClick={() => setFilter('flagged')}>Flagged Only</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        {/* Feed grid */}
        <div className="xl:col-span-3 grid grid-cols-2 lg:grid-cols-3 gap-3">
          {visible.map(s => (
            <div key={s.id} onClick={() => setSelected(s)}
              className={`card cursor-pointer overflow-hidden border-2 transition-all hover:shadow-panel ${statusBorder[s.status]}`}>
              {/* Camera area */}
              <div className={`aspect-video bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center relative`}>
                <div className={`w-14 h-14 rounded-2xl bg-gradient-to-br ${s.gradient} text-white font-bold text-lg flex items-center justify-center`}>
                  {s.initials}
                </div>
                {s.status !== 'ok' && (
                  <div className={`absolute inset-0 flex items-center justify-center text-sm font-bold text-white gap-1.5 ${s.status === 'flag' ? 'bg-red-600/40' : 'bg-amber-500/30'} animate-pulse`}>
                    <AlertTriangle size={14} /> {s.issue}
                  </div>
                )}
              </div>
              {/* Info bar */}
              <div className="flex items-center justify-between px-3 py-2 bg-white dark:bg-surface-dark">
                <span className="text-xs font-semibold text-gray-800 dark:text-white truncate">{s.name}</span>
                <Badge variant={s.status === 'ok' ? 'live' : s.status === 'flag' ? 'flag' : 'amber'}>
                  {s.status === 'ok' ? '✓ OK' : s.status === 'flag' ? '⚠ Flag' : '! Warn'}
                </Badge>
              </div>
            </div>
          ))}
        </div>

        {/* Sidebar: AI log + stats */}
        <div className="flex flex-col gap-3">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-surface-dark-4">
              <span className="text-sm font-bold text-gray-900 dark:text-white">AI Log</span>
              <span className="flex items-center gap-1 text-xs text-green-600 font-semibold"><span className="live-dot" />Live</span>
            </div>
            <div className="divide-y divide-gray-100 dark:divide-surface-dark-4">
              {LOG.map((l, i) => (
                <div key={i} className="flex items-start gap-2.5 px-4 py-3">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5 ${l.type==='flag'?'bg-red-50 text-red-500':l.type==='warn'?'bg-amber-50 text-amber-500':'bg-green-50 text-green-500'}`}>
                    <l.icon size={11} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">{l.msg}</p>
                    <p className="text-[10px] text-gray-400 font-mono mt-0.5">{l.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-3">AI Check Summary</p>
            {[['Face Detection','Active','ok'],['Eye Tracking','Active','ok'],['Tab Monitor','Active','ok'],['Audio Analysis','Active','ok'],
              ['Clear','26','ok'],['Warned','3','warn'],['Flagged','3','flag']].map(([label,val,s])=>(
              <div key={label} className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">{label}</span>
                <span className={`font-semibold ${checkColor[s as StudentStatus]}`}>{val}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Student detail modal */}
      <Modal open={!!selected} onClose={() => setSelected(null)} size="md"
        title={selected?.name}
        footer={<>
          <Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>
          <Button variant="secondary" icon={<Send size={13}/>} onClick={() => { success('Warning sent'); setSelected(null); }}>Send Warning</Button>
          <Button variant="danger" icon={<Ban size={13}/>} onClick={() => { success('Exam terminated'); setSelected(null); }}>Terminate</Button>
        </>}
      >
        {selected && (
          <div className="grid grid-cols-2 gap-4">
            <div className="aspect-video bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl flex items-center justify-center relative overflow-hidden">
              <div className={`w-16 h-16 rounded-2xl bg-gradient-to-br ${selected.gradient} text-white font-bold text-xl flex items-center justify-center`}>{selected.initials}</div>
              <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-md"><span className="live-dot scale-75" />LIVE</div>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">AI Status</p>
              {selected.checks.map(c => (
                <div key={c.label} className="flex justify-between items-center bg-gray-50 dark:bg-surface-dark-3 rounded-lg px-3 py-2 text-sm">
                  <span className="text-gray-600 dark:text-gray-400">{c.label}</span>
                  <span className={`font-semibold ${checkColor[c.status]}`}>{c.value}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
