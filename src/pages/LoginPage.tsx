import { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { Eye, EyeOff, Shield, Zap, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import type { UserRole } from '../types';

interface FormValues { email: string; password: string; }
interface LocationState { role?: 'student' | 'admin' }

export function LoginPage() {
  const { login } = useAuth();
  const navigate  = useNavigate();
  const location  = useLocation();
  const [role,      setRole]      = useState<'student' | 'admin'>('student');
  const [showPass,  setShowPass]  = useState(false);
  const [serverErr, setServerErr] = useState('');

  // Initialize role from navigation state if provided
  useEffect(() => {
    const state = (location.state as LocationState | null);
    if (state?.role) setRole(state.role);
  }, [location.state]);

  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>();

  const onSubmit = async (values: FormValues) => {
    setServerErr('');
    try {
      await login({ ...values, role: role as UserRole });
      navigate(role === 'admin' ? '/admin' : '/student', { replace: true });

    } catch (err: unknown) {
      const message = (err as { message?: string } | null)?.message;
      setServerErr(message || 'Login failed. Please try again.');
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 font-sans">
      {/* ── Left: Form ── */}
      <div className="flex flex-col justify-center px-8 sm:px-16 py-12 bg-white dark:bg-surface-dark">
        {/* Logo */}
        <button onClick={() => navigate('/')} className="flex items-center gap-2.5 mb-12 w-fit">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center text-white font-sora font-black text-lg">E</span>
          <span className="font-sora text-xl font-semibold text-gray-900 dark:text-white">Exam<strong className="text-brand-600">AI</strong></span>
        </button>

        <h1 className="font-sora text-3xl font-extrabold text-gray-900 dark:text-white mb-2 tracking-tight">Welcome back</h1>
        <p className="text-gray-500 dark:text-gray-400 mb-8">Sign in to your ExamAI account</p>

        {/* Role Tabs */}
        <div className="flex p-1 bg-gray-100 dark:bg-surface-dark-3 rounded-xl mb-8 w-fit">
          {(['student', 'admin'] as const).map(r => (
            <button
              key={r}
              onClick={() => setRole(r)}
              className={`px-6 py-2 rounded-lg text-sm font-semibold capitalize transition-all ${
                role === r
                  ? 'bg-white dark:bg-surface-dark shadow-card text-gray-900 dark:text-white border border-gray-200 dark:border-surface-dark-4'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {r === 'student' ? 'Student' : 'Administrator'}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-5 max-w-sm" noValidate>
          {/* Email */}
          <div>
            <label className="block text-sm font-semibold text-gray-600 dark:text-gray-400 mb-1.5">
              {role === 'student' ? 'Email / Roll Number' : 'Admin Email'}
            </label>
            <input
              type="text"
              autoComplete={role === 'admin' ? 'email' : 'username'}
              placeholder={role === 'student' ? 'you@college.edu or roll number' : 'admin@institution.edu'}
              className={`w-full px-4 py-2.5 rounded-xl border text-sm bg-white dark:bg-surface-dark-3 text-gray-900 dark:text-white transition-shadow outline-none
                focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500
                ${errors.email ? 'border-red-400' : 'border-gray-200 dark:border-surface-dark-4'}`}
              {...register('email', {
                required: role === 'admin' ? 'Email is required' : 'Email or roll number is required',
                pattern: role === 'admin' ? { value: /^\S+@\S+\.\S+$/, message: 'Invalid email' } : undefined,
              })}
            />
            {errors.email && <p className="mt-1 text-xs text-red-500">{errors.email.message}</p>}
          </div>

          {/* Password */}
          <div>
            <label className="block text-sm font-semibold text-gray-600 dark:text-gray-400 mb-1.5">Password</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter your password"
                className={`w-full px-4 py-2.5 pr-11 rounded-xl border text-sm bg-white dark:bg-surface-dark-3 text-gray-900 dark:text-white transition-shadow outline-none
                  focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500
                  ${errors.password ? 'border-red-400' : 'border-gray-200 dark:border-surface-dark-4'}`}
                {...register('password', { required: 'Password is required', minLength: { value: 6, message: 'Min 6 characters' } })}
              />
              <button type="button" onClick={() => setShowPass(p => !p)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                {showPass ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            {errors.password && <p className="mt-1 text-xs text-red-500">{errors.password.message}</p>}
          </div>

          {/* Server error */}
          {serverErr && (
            <div className="px-4 py-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl text-sm text-red-600 dark:text-red-400">
              {serverErr}
            </div>
          )}

          {/* Submit */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center justify-center gap-2 py-3 px-6 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 disabled:cursor-not-allowed text-white rounded-xl font-semibold text-sm transition-all shadow-[0_2px_8px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_16px_rgba(37,99,235,0.4)] hover:-translate-y-0.5"
          >
            {isSubmitting ? (
              <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> Signing in...</>
            ) : 'Sign In →'}
          </button>

          {/* Demo hint */}
          <div className="text-center text-xs text-gray-400 bg-gray-50 dark:bg-surface-dark-3 rounded-lg py-2.5 px-3">
            Demo — {role === 'admin'
              ? <><strong>admin@examai.in</strong> / <strong>Admin@123</strong></>
              : <><strong>aditya@student.examai.in</strong> / <strong>Student@123</strong></>}
          </div>
        </form>

        <button onClick={() => navigate('/')} className="mt-8 text-sm text-gray-400 hover:text-brand-600 flex items-center gap-1.5 transition-colors w-fit">
          ← Back to Home
        </button>
      </div>

      {/* ── Right: Feature panel ── */}
      <div className="hidden lg:flex flex-col justify-center px-16 py-12 bg-gradient-to-br from-[#1e3a5f] to-[#0d0d1e]">
        <h2 className="font-sora text-3xl font-bold text-white mb-2">Secure. Fair.<br/>Intelligent.</h2>
        <p className="text-white/60 mb-10 text-sm leading-relaxed">ExamAI's AI proctoring engine monitors every session in real time, so every result is trustworthy.</p>
        {[
          { icon: Shield, title: '18+ AI Proctoring Checks', desc: 'Face detection, eye tracking, audio analysis, tab monitoring and more — all running simultaneously.' },
          { icon: Zap,    title: 'Instant Auto-Grading',     desc: 'Results declared the moment you submit, matched against the answer key with full review.' },
          { icon: Lock,   title: 'Zero Data Leakage',        desc: 'Tokens stored in memory only. HTTPS enforced. Every request rate-limited and validated.' },
        ].map(({ icon: Icon, title, desc }) => (
          <div key={title} className="flex gap-4 mb-7 last:mb-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center flex-shrink-0">
              <Icon size={18} className="text-indigo-300" />
            </div>
            <div>
              <div className="font-sora font-semibold text-white text-sm mb-1">{title}</div>
              <div className="text-white/55 text-xs leading-relaxed">{desc}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
