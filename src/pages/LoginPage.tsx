import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Eye, EyeOff, Shield, Zap, Lock, Mail, Smartphone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { identity, type Method } from '../services/identity';
import { Button } from '../components/shared/Button';

type Role = 'student' | 'admin';
type Mode = 'password' | 'login' | 'register' | 'reset' | 'invite';
const titles = {
  password: 'Welcome back', login: 'Sign in with a code', register: 'Create student account',
  reset: 'Reset password', invite: 'Join as administrator',
};
const link = 'text-sm font-semibold text-brand-600 hover:underline dark:text-brand-400';

export function LoginPage() {
  const { login, finishLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const invite = new URLSearchParams(location.search).get('invite');
  const [role, setRole] = useState<Role>(invite || location.state?.role === 'admin' ? 'admin' : 'student');
  const [mode, setMode] = useState<Mode>(invite ? 'invite' : location.state?.register ? 'register' : 'password');
  const [method, setMethod] = useState<Method>('email');
  const [options, setOptions] = useState<Record<Method, boolean> | null>(null);
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [name, setName] = useState('');
  const [roll, setRoll] = useState('');
  const [institution, setInstitution] = useState('');
  const [code, setCode] = useState('');
  const [factor, setFactor] = useState('');
  const [needsFactor, setNeedsFactor] = useState(false);
  const [challenge, setChallenge] = useState(invite || '');
  const [retryAt, setRetryAt] = useState(0);
  const [remaining, setRemaining] = useState(0);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const signingIn = mode === 'password';
  const choosing = !signingIn && !challenge;
  const unavailable = choosing && options && !options[method];

  useEffect(() => {
    if (!busy || !import.meta.env.VITE_BACKEND_URL) return;
    const timer = setTimeout(() => setStarting(true), 2500);
    return () => { clearTimeout(timer); setStarting(false); };
  }, [busy]);
  useEffect(() => {
    identity.options().then(setOptions).catch(() => setOptions(null));
  }, []);
  useEffect(() => {
    if (!retryAt) return;
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) setRetryAt(0);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [retryAt]);

  function change(next: Mode, nextRole: Role = role) {
    if (invite) navigate('/login', { replace: true });
    setMode(next); setRole(nextRole);
    setMethod(nextRole === 'student' && options?.sms && !options?.email ? 'sms' : 'email');
    setError(''); setNotice(''); setContact(''); setCode(''); setChallenge('');
    setFactor(''); setNeedsFactor(false); setPassword(''); setShowPass(false);
    setRetryAt(0); setRemaining(0); setName(''); setRoll(''); setInstitution('');
  }

  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    setError(''); setNotice(''); setBusy(true);
    try {
      if (mode === 'password') {
        await login({ email: contact.trim(), password, role, authenticatorCode: factor || undefined });
      } else if (mode !== 'invite' && (!challenge || !event)) {
        const sent = await identity.request(mode, contact.trim(), role);
        setChallenge(sent.challengeId); setRetryAt(Date.now() + sent.resendAfter * 1000);
        setRemaining(sent.resendAfter); setCode('');
        setNotice(mode === 'register'
          ? 'If this contact is available, a code will arrive shortly. Already registered? Sign in instead.'
          : 'If the account is active, a code will arrive shortly.');
        return;
      } else {
        const result = await identity.confirm({
          challengeId: challenge, code, password: password || undefined, authenticatorCode: factor || undefined,
          name: name.trim() || undefined, rollNumber: roll.trim() || undefined, institution: institution.trim() || undefined,
        });
        if ('reset' in result) {
          change('password'); setContact(contact); setNotice('Password updated. Sign in with your new password.');
          return;
        }
        finishLogin(result);
      }
      navigate(role === 'admin' ? '/admin' : '/student', { replace: true });
    } catch (err) {
      const failure = err as { code?: string; message?: string };
      if (failure.code === 'MFA_REQUIRED' || failure.code === 'MFA_INVALID') {
        setNeedsFactor(true); setFactor('');
      }
      setError(failure.message || 'Could not continue. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  const action = signingIn ? 'Sign In →' : choosing ? 'Send code' : mode === 'reset' ? 'Reset password'
    : mode === 'login' ? 'Verify and sign in' : 'Verify and create account';
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 font-sans">
      <main className="flex flex-col justify-center px-5 sm:px-16 py-9 bg-white dark:bg-surface-dark">
        <div className="w-full max-w-md mx-auto">
          <button onClick={() => navigate('/')} className="flex items-center gap-2.5 mb-7">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center text-white font-sora font-black">E</span>
            <span className="font-sora text-xl font-semibold">Exam<strong className="text-brand-600">AI</strong></span>
          </button>
          <h1 className="font-sora text-3xl font-extrabold mb-2">{titles[mode]}</h1>
          <p className="text-gray-500 dark:text-gray-400 mb-5 text-sm [overflow-wrap:anywhere]">
            {challenge ? mode === 'invite' ? 'Enter the invitation code from your email and set your password.'
              : 'Use the six-digit code sent to ' + contact + '. It expires in five minutes.'
              : signingIn ? 'Sign in to your ExamAI account' : 'Verify your contact with a single-use code.'}
          </p>

          {signingIn && <div className="flex p-1 bg-gray-100 dark:bg-surface-dark-3 rounded-xl mb-5 w-fit">
            {(['student', 'admin'] as const).map(r => (
              <button key={r} disabled={busy} aria-pressed={role === r} onClick={() => change('password', r)}
                className={'px-4 sm:px-6 py-2 rounded-lg text-sm font-semibold ' + (role === r
                  ? 'bg-white dark:bg-surface-dark shadow-card text-gray-900 dark:text-white' : 'text-gray-500')}>
                {r === 'student' ? 'Student' : 'Administrator'}
              </button>
            ))}
          </div>}

          <form className="flex flex-col gap-4" onSubmit={submit}>
            {choosing && role === 'student' && <div className="grid grid-cols-2 gap-2">
              {(['email','sms'] as const).map(m => (
                <Button key={m} type="button" disabled={busy} aria-pressed={method === m}
                  variant={method === m ? 'primary' : 'secondary'}
                  icon={m === 'email' ? <Mail size={16}/> : <Smartphone size={16}/>}
                  onClick={() => { setMethod(m); setContact(''); setError(''); }}>
                  {m === 'email' ? 'Email' : 'Phone'}
                </Button>
              ))}
            </div>}
            {unavailable && <p role="status" className="text-sm rounded-xl p-3 text-amber-800 bg-amber-50">
              {method === 'email' ? 'Email' : 'SMS'} delivery is not configured. Contact your administrator or use password sign-in.
            </p>}
            {(!challenge || mode === 'invite') && (mode === 'register' || mode === 'invite') && <>
              <label><span className="label">Full name</span>
                <input className="input" required minLength={2} maxLength={100} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/>
              </label>
              {mode === 'register' && <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label><span className="label">Roll number (optional)</span>
                  <input className="input" maxLength={60} pattern="[^@+\s][^@]*" value={roll} onChange={e=>setRoll(e.target.value)}/>
                </label>
                <label><span className="label">Institution (optional)</span>
                  <input className="input" autoComplete="organization" maxLength={150} value={institution} onChange={e=>setInstitution(e.target.value)}/>
                </label>
              </div>}
            </>}
            {!challenge && <label>
              <span className="label">{signingIn && role === 'student' ? 'Email, phone or roll number' : method === 'sms' ? 'Phone with country code' : 'Email address'}</span>
              <input required name="email" type={signingIn && role === 'student' ? 'text' : method === 'sms' ? 'tel' : 'email'}
                autoComplete={signingIn ? 'username' : method === 'sms' ? 'tel' : 'email'}
                pattern={!signingIn && method === 'sms' ? '[+][1-9][0-9]{6,14}' : undefined}
                placeholder={signingIn && role === 'student' ? 'Email, +91… or roll number' : method === 'sms' ? '+919876543210' : 'you@institution.edu'}
                className="input" value={contact} onChange={e=>setContact(e.target.value)}/>
            </label>}
            {challenge && <label><span className="label">Verification code</span>
              <input required autoComplete="one-time-code" inputMode="numeric" className="input tracking-widest" pattern="[0-9]{6}" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>
            </label>}
            {(signingIn || mode === 'invite' || (mode === 'register' && !challenge) || (mode === 'reset' && challenge)) &&
              <div>
                <label className="label" htmlFor="login-password">{signingIn ? 'Password' : 'New password'}</label>
                <div className="relative">
                  <input id="login-password" name="password" className="input pr-12" required minLength={signingIn ? 6 : 8} maxLength={72}
                    type={showPass ? 'text' : 'password'} autoComplete={signingIn ? 'current-password' : 'new-password'}
                    placeholder={signingIn ? 'Enter your password' : 'At least 8 characters'} value={password} onChange={e=>setPassword(e.target.value)}/>
                  <button type="button" aria-label={showPass ? 'Hide password' : 'Show password'} onClick={()=>setShowPass(!showPass)} className="absolute inset-y-0 right-4 text-gray-400">
                    {showPass ? <EyeOff size={17}/> : <Eye size={17}/>}
                  </button>
                </div>
              </div>}
            {needsFactor && <label><span className="label">Authenticator code</span>
              <input required inputMode="numeric" autoComplete="one-time-code" className="input" maxLength={6} pattern="[0-9]{6}" value={factor} onChange={e=>setFactor(e.target.value)}/>
            </label>}
            {starting && <p role="status" className="text-sm text-brand-600 dark:text-brand-400">
              Connecting to ExamAI… After a period of inactivity the server may take about a minute to start.
            </p>}
            {notice && <p role="status" className="text-sm text-gray-600 dark:text-gray-300">{notice}</p>}
            {error && <p role="alert" className="rounded-xl bg-red-50 text-red-700 text-sm p-3">{error}</p>}
            <Button type="submit" size="lg" loading={busy} disabled={!!unavailable}>{action}</Button>
            {challenge && mode !== 'invite' && <button type="button" className={link} disabled={busy || remaining > 0} onClick={() => submit()}>
              {remaining > 0 ? 'Resend in ' + remaining + 's' : 'Resend code'}
            </button>}
          </form>
          {signingIn ? <>
            <div className="flex flex-wrap justify-between gap-3 mt-5">
              {role === 'student' && <button disabled={busy} onClick={()=>change('login')} className={link}>Use a one-time code</button>}
              <button disabled={busy} onClick={()=>change('reset')} className={link}>Forgot password?</button>
            </div>
            {role === 'student' && <div className="mt-6 border-t pt-5 text-sm text-gray-500">New to ExamAI?{' '}
              <button disabled={busy} className={link} onClick={()=>change('register')}>Create student account</button>
            </div>}
          </> : <button disabled={busy} onClick={()=>change('password')} className={'mt-5 ' + link}>← Back to sign in</button>}
          <button onClick={()=>navigate('/')} className="block mt-6 text-sm text-gray-400">← Back to Home</button>
        </div>
      </main>

      {/* ── Right: Feature panel ── */}
      <div className="hidden lg:flex flex-col justify-center px-16 py-12 bg-gradient-to-br from-[#1e3a5f] to-[#0d0d1e]">
        <h2 className="font-sora text-3xl font-bold text-white mb-2">Secure. Fair.<br/>Intelligent.</h2>
        <p className="text-white/60 mb-10 text-sm leading-relaxed">Sign in to take an assessment or manage an exam.</p>
        {[
          { icon: Shield, title: 'Exam Monitoring', desc: 'Exam settings determine which camera, microphone and tab checks run.' },
          { icon: Zap,    title: 'Instant Auto-Grading',     desc: 'Results declared the moment you submit, matched against the answer key with full review.' },
          { icon: Lock,   title: 'Separate Workspaces',        desc: 'Students review their own results. Administrators manage exams and student accounts.' },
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
