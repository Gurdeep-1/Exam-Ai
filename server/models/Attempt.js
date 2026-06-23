import mongoose from 'mongoose';

const answerSchema = new mongoose.Schema({
  questionId:       { type: mongoose.Schema.Types.ObjectId, required: true },
  selectedOptionId: { type: mongoose.Schema.Types.ObjectId, default: null },
  markedForReview:  { type: Boolean, default: false },
  timeSpent:        { type: Number, default: 0 },
}, { _id: false });

const flagSchema = new mongoose.Schema({
  type:        { type: String, enum: ['multiple_faces','no_face','tab_switch','audio_spike','eye_gaze','copy_attempt','fullscreen_exit'], required: true },
  severity:    { type: String, enum: ['low','medium','high'], required: true },
  description: { type: String },
  timestamp:   { type: Date, default: Date.now },
  resolved:    { type: Boolean, default: false },
}, { _id: true });

const attemptSchema = new mongoose.Schema({
  examId:        { type: mongoose.Schema.Types.ObjectId, ref: 'Exam',    required: true },
  // Allow flexible studentId (ObjectId in production, string IDs in demo)
  studentId:     { type: mongoose.Schema.Types.Mixed, ref: 'User',    required: true },
  status:        { type: String, enum: ['not_started','in_progress','submitted','auto_submitted','disqualified'], default: 'in_progress' },
  answers:       [answerSchema],
  startedAt:     { type: Date, default: Date.now },
  submittedAt:   { type: Date },
  timeRemaining: { type: Number, required: true },
  flags:         [flagSchema],
  // Results (populated after submission)
  score:         { type: Number },
  percentage:    { type: Number },
  grade:         { type: String },
  passed:        { type: Boolean },
  // Metadata
  ipAddress:     { type: String },
  browserInfo:   { type: String },
}, {
  timestamps: true,
  toJSON: { virtuals: true, transform(_doc, ret) { delete ret.__v; return ret; } },
});

// ── One attempt per student per exam ─────────────────────
attemptSchema.index({ examId: 1, studentId: 1 }, { unique: true });
attemptSchema.index({ studentId: 1, status: 1 });
attemptSchema.index({ examId: 1, status: 1 });

// ── Auto-grade on submission ──────────────────────────────
attemptSchema.methods.computeGrade = async function (exam) {
  if (!exam || !exam.questions) return;

  let score = 0;
  const totalMarks = exam.questions.reduce((s, q) => s + q.marks, 0);

  (this.answers || []).forEach(answer => {
    const question = exam.questions.find(q => String(q._id) === String(answer.questionId));
    if (!question || !answer.selectedOptionId) return;
    const correct = question.options.find(o => o.isCorrect);
    if (correct && String(correct._id) === String(answer.selectedOptionId)) {
      score += question.marks;
    }
  });

  this.score      = score;
  this.percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
  this.passed     = this.percentage >= exam.passingMarks;
  this.grade      = calcGrade(this.percentage);
  this.submittedAt = new Date();
  this.status     = 'submitted';
};

function calcGrade(pct) {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  return 'F';
}

export default mongoose.models.Attempt || mongoose.model('Attempt', attemptSchema);
