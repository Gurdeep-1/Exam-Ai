import mongoose from 'mongoose';
import bcrypt   from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name:        { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  email:       { type: String, required: true, unique: true, lowercase: true, trim: true },
  password:    { type: String, required: true, select: false, minlength: 6 },
  role:        { type: String, enum: ['student', 'admin', 'superadmin'], default: 'student' },
  rollNumber:  { type: String, trim: true, sparse: true },
  institution: { type: String, trim: true },
  avatar:      { type: String },
  isActive:    { type: Boolean, default: true },
  lastLogin:   { type: Date },
}, {
  timestamps: true,
  toJSON: {
    transform(_doc, ret) {
      delete ret.password;
      delete ret.__v;
      return ret;
    },
  },
});

// ── Indexes ──────────────────────────────────────────────
// `email` has `unique: true` on the field which creates an index;
// avoid declaring the same index twice to prevent duplicate-index warnings.
userSchema.index({ role: 1 });
userSchema.index({ rollNumber: 1, role: 1 });

// ── Hash password before save ─────────────────────────────
userSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  const rounds = parseInt(process.env.BCRYPT_ROUNDS || '12');
  this.password = await bcrypt.hash(this.password, rounds);
  next();
});

// ── Compare password helper ───────────────────────────────
userSchema.methods.comparePassword = async function (candidate) {
  return bcrypt.compare(candidate, this.password);
};

// ── Safe projection (no password) ────────────────────────
userSchema.statics.findSafe = function (filter) {
  return this.findOne(filter).select('-password -__v');
};

export default mongoose.models.User || mongoose.model('User', userSchema);
