import { useState } from 'react';
import { Plus, Trash2, FileText } from 'lucide-react';
import { Button } from '../../components/shared/Button';
import { Badge } from '../../components/shared/Badge';
import { Modal } from '../../components/shared/Modal';
import { useToast } from '../../components/shared/Toast';

const EXAMS = [
  { id: '1', title: 'Physics Midterm',    subject: 'Grade 12 · Physics',  questions: 25, duration: 60,  date: 'Jun 6, 2026',  status: 'live' as const },
  { id: '2', title: 'Mathematics Quiz',   subject: 'Grade 11 · Math',     questions: 20, duration: 45,  date: 'Jun 6, 2026',  status: 'live' as const },
  { id: '3', title: 'Chemistry Final',    subject: 'Grade 12 · Chemistry',questions: 40, duration: 90,  date: 'Jun 5, 2026',  status: 'ended' as const },
  { id: '4', title: 'English Literature', subject: 'Grade 10 · English',  questions: 30, duration: 75,  date: 'Jun 8, 2026',  status: 'draft' as const },
  { id: '5', title: 'Biology Unit Test',  subject: 'Grade 11 · Biology',  questions: 15, duration: 30,  date: 'Jun 10, 2026', status: 'draft' as const },
];

interface QuestionDraft { id: string; text: string; options: string[]; correct: number; }

function QuestionBuilder({ questions, setQuestions }: {
  questions: QuestionDraft[];
  setQuestions: (qs: QuestionDraft[]) => void;
}) {
  const add = () => setQuestions([...questions, { id: crypto.randomUUID(), text: '', options: ['','','',''], correct: 0 }]);
  const remove = (id: string) => setQuestions(questions.filter(q => q.id !== id));
  const update = (id: string, field: keyof QuestionDraft, value: unknown) =>
    setQuestions(questions.map(q => q.id === id ? { ...q, [field]: value } : q));
  const updateOpt = (id: string, i: number, val: string) =>
    setQuestions(questions.map(q => q.id === id ? { ...q, options: q.options.map((o, j) => j === i ? val : o) } : q));

  return (
    <div className="space-y-3 mt-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-gray-700 dark:text-gray-300">Questions & Answer Key</p>
        <span className="text-xs text-gray-400">{questions.length} question{questions.length !== 1 ? 's' : ''}</span>
      </div>
      {questions.map((q, qi) => (
        <div key={q.id} className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-4 border border-gray-200 dark:border-surface-dark-4">
          <div className="flex items-start gap-2 mb-3">
            <span className="w-6 h-6 rounded-lg bg-brand-600 text-white text-xs font-bold flex items-center justify-center flex-shrink-0 mt-0.5">
              {qi + 1}
            </span>
            <input
              value={q.text}
              onChange={e => update(q.id, 'text', e.target.value)}
              placeholder="Type your question here..."
              className="input flex-1 text-sm"
            />
            <button onClick={() => remove(q.id)} className="text-gray-400 hover:text-red-500 transition-colors p-1">
              <Trash2 size={14} />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {q.options.map((opt, i) => (
              <label key={i} className={`flex items-center gap-2 p-2.5 rounded-xl border cursor-pointer transition-all ${
                q.correct === i
                  ? 'border-green-400 bg-green-50 dark:bg-green-900/20'
                  : 'border-gray-200 dark:border-surface-dark-4 bg-white dark:bg-surface-dark'
              }`}>
                <input type="radio" name={`correct-${q.id}`} checked={q.correct === i}
                  onChange={() => update(q.id, 'correct', i)}
                  className="accent-green-500 flex-shrink-0" />
                <input value={opt} onChange={e => updateOpt(q.id, i, e.target.value)}
                  placeholder={`Option ${['A','B','C','D'][i]}`}
                  className="bg-transparent outline-none text-sm flex-1 min-w-0 text-gray-800 dark:text-gray-200"
                  onClick={e => e.stopPropagation()} />
                {q.correct === i && <span className="text-[10px] font-bold text-green-600 whitespace-nowrap">✓ Correct</span>}
              </label>
            ))}
          </div>
        </div>
      ))}
      <button onClick={add}
        className="w-full py-3 border-2 border-dashed border-gray-200 dark:border-surface-dark-4 rounded-xl text-sm text-gray-400 hover:border-brand-400 hover:text-brand-600 transition-colors flex items-center justify-center gap-2">
        <Plus size={14} /> Add Question
      </button>
    </div>
  );
}

export function ExamsPage() {
  const { success } = useToast();
  const [open,      setOpen]      = useState(false);
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    { id: '1', text: "What is Newton's Second Law?",  options: ['F=ma','E=mc²','v=u+at','P=mv'],    correct: 0 },
    { id: '2', text: 'Which is a vector quantity?',   options: ['Temperature','Velocity','Mass','Time'], correct: 1 },
  ]);

  const handleSave = () => { setOpen(false); success('Exam saved as draft'); };
  const handlePublish = () => { setOpen(false); success('Exam published successfully'); };

  return (
    <div className="space-y-5 page-enter">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Exams</h1>
          <p className="text-sm text-gray-500 mt-0.5">Create, schedule and manage all examinations</p>
        </div>
        <Button icon={<Plus size={14} />} onClick={() => setOpen(true)}>Create Exam</Button>
      </div>

      <div className="card overflow-hidden">
        <table className="table-base">
          <thead><tr><th>Exam</th><th>Questions</th><th>Duration</th><th>Scheduled</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {EXAMS.map(e => (
              <tr key={e.id}>
                <td><div className="flex items-center gap-2.5"><div className="w-8 h-8 rounded-lg bg-brand-50 dark:bg-brand-900/20 flex items-center justify-center"><FileText size={14} className="text-brand-600" /></div><div><p className="font-medium text-gray-900 dark:text-white">{e.title}</p><p className="text-xs text-gray-400">{e.subject}</p></div></div></td>
                <td>{e.questions} MCQs</td>
                <td>{e.duration} min</td>
                <td>{e.date}</td>
                <td><Badge variant={e.status} dot={e.status === 'live'}>{e.status.charAt(0).toUpperCase() + e.status.slice(1)}</Badge></td>
                <td><Button variant="secondary" size="sm" onClick={() => setOpen(true)}>{e.status === 'ended' ? 'View' : 'Edit'}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Create/Edit Modal */}
      <Modal open={open} onClose={() => setOpen(false)} size="xl"
        title={<><FileText size={16} className="text-brand-600" /> Create New Exam</>}
        footer={<>
          <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="secondary" onClick={handleSave}>Save Draft</Button>
          <Button onClick={handlePublish}>Publish Exam</Button>
        </>}
      >
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><label className="label">Exam Title</label><input className="input" defaultValue="Physics Midterm 2026" /></div>
          <div><label className="label">Subject</label><input className="input" defaultValue="Physics" /></div>
          <div><label className="label">Grade / Class</label><input className="input" defaultValue="Grade 12 A" /></div>
          <div><label className="label">Duration (minutes)</label><input type="number" className="input" defaultValue={60} /></div>
          <div><label className="label">Scheduled At</label><input type="datetime-local" className="input" defaultValue="2026-06-06T14:00" /></div>
          <div><label className="label">Passing Marks (%)</label><input type="number" className="input" defaultValue={40} /></div>
          <div><label className="label">Total Marks</label><input type="number" className="input" defaultValue={100} /></div>
        </div>
        <QuestionBuilder questions={questions} setQuestions={setQuestions} />
      </Modal>
    </div>
  );
}
