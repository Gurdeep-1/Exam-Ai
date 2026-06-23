import mongoose from 'mongoose';

const optionSchema = new mongoose.Schema({
  text:      { type: String, required: true, trim: true },
  isCorrect: { type: Boolean, default: false },
}, { _id: true });

const questionSchema = new mongoose.Schema({
  text:        { type: String, required: true, trim: true },
  options:     { type: [optionSchema], validate: v => v.length === 4 },
  marks:       { type: Number, default: 4, min: 1 },
  difficulty:  { type: String, enum: ['easy','medium','hard'], default: 'medium' },
  explanation: { type: String },
}, { _id: true });

// Ensure exactly one correct answer per question
questionSchema.pre('validate', function () {
  const correctCount = this.options.filter(o => o.isCorrect).length;
  if (correctCount !== 1) {
    this.invalidate('options', 'Each question must have exactly one correct answer');
  }
});

const proctorSettingsSchema = new mongoose.Schema({
  faceDetection:          { type: Boolean, default: true },
  eyeTracking:            { type: Boolean, default: true },
  tabSwitchDetection:     { type: Boolean, default: true },
  audioMonitoring:        { type: Boolean, default: true },
  copyPasteBlocking:      { type: Boolean, default: true },
  autoDisqualifyOnFlags:  { type: Number,  default: 0 },
  allowedFaces:           { type: Number,  default: 1 },
}, { _id: false });

const examSchema = new mongoose.Schema({
  title:           { type: String, required: true, trim: true, minlength: 3, maxlength: 200 },
  subject:         { type: String, required: true, trim: true },
  grade:           { type: String, required: true, trim: true },
  description:     { type: String, trim: true },
  duration:        { type: Number, required: true, min: 5, max: 480 },
  totalMarks:      { type: Number, default: 0 },
  passingMarks:    { type: Number, required: true, min: 0 },
  scheduledAt:     { type: Date,   required: true },
  endsAt:          { type: Date },
  status:          { type: String, enum: ['draft','scheduled','live','ended','cancelled'], default: 'draft' },
  questions:       [questionSchema],
  allowedStudents: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  proctorSettings: { type: proctorSettingsSchema, default: () => ({}) },
  createdBy:       { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, {
  timestamps: true,
  toJSON: { virtuals: true, transform(_doc, ret) { delete ret.__v; return ret; } },
});

// ── Auto-calculate totalMarks ─────────────────────────────
examSchema.pre('save', function (next) {
  if (this.isModified('questions')) {
    this.totalMarks = this.questions.reduce((sum, q) => sum + (q.marks || 4), 0);
  }
  next();
});

// ── Auto-update status based on time ──────────────────────
examSchema.methods.refreshStatus = function () {
  const now = new Date();
  if (this.status === 'scheduled' && now >= this.scheduledAt) this.status = 'live';
  if (this.status === 'live' && this.endsAt && now >= this.endsAt) this.status = 'ended';
};

// ── Strip correct answers for student view ────────────────
examSchema.methods.toStudentView = function () {
  const obj = this.toObject();
  obj.questions = obj.questions.map(q => ({
    ...q,
    options: q.options.map(o => ({ _id: o._id, text: o.text })),
  }));
  return obj;
};

// ── Indexes ───────────────────────────────────────────────
examSchema.index({ status: 1, scheduledAt: 1 });
examSchema.index({ createdBy: 1 });
examSchema.index({ allowedStudents: 1 });

export default mongoose.models.Exam || mongoose.model('Exam', examSchema);
