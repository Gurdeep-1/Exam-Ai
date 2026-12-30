import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/shared/Button';
import { identity, type StaffDirectory } from '../../services/identity';

type Task = 'email' | 'invite' | 'factor' | 'claim';

export function AccountSettings({ onSaved }: { onSaved: () => void }) {
  const { user, finishLogin } = useAuth();
  const owner = user?.role === 'superadmin';
  const [directory, setDirectory] = useState<StaffDirectory>();
  const [ids, setIds] = useState<string[]>([]);
  const [delivery, setDelivery] = useState<{ email: boolean; sms: boolean }>();
  const ready = delivery?.email;
  const [task, setTask] = useState<Task | null>(null);
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [challenge, setChallenge] = useState('');
  const [setup, setSetup] = useState<{ secret: string; qr: string }>();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [staff, options] = await Promise.all([identity.accounts(), identity.options()]);
      setDirectory(staff);
      setIds(staff.accounts.filter(a => a.selected).map(a=>a.id));
      setDelivery(options);
    } catch {
      setError('Could not load administrator settings. Please refresh.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  function open(next: Task | null) {
    setTask(next); setPassword(''); setCode(''); setEmail(''); setSetup(undefined);
    setChallenge(''); setMessage(''); setError('');
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!task || busy) return;
    setBusy(true); setMessage(''); setError('');
    try {
      if (task === 'claim') {
        finishLogin(await identity.claim(password));
      } else if (task === 'factor') {
        if (!setup && !user?.authenticatorEnabled) {
          setSetup(await identity.setup(password));
          return;
        }
        finishLogin(await identity.factor(setup ? 'enable' : 'disable', password, code));
      } else if (!challenge) {
        const sent = await identity.assign(task, email, password);
        if (task === 'invite') {
          open(null);
          setMessage('Invitation sent. The recipient has five minutes to open the link and enter the code.');
          return;
        }
        setChallenge(sent.challengeId); setPassword('');
        return;
      } else {
        finishLogin(await identity.confirmEmail(challenge, code));
      }
      open(null); setMessage('Your administrator account has been updated.');
      await load();
    } catch (err) {
      setError((err as Error).message || 'Unable to update your account.');
    } finally { setBusy(false); }
  }

  async function saveRecipients() {
    setBusy(true); setError(''); setMessage('');
    try {
      await identity.saveRecipients(ids);
      setMessage('Alert recipients saved.');
      onSaved();
    } catch (err) {
      setError((err as Error).message || 'Unable to save recipients.');
    } finally { setBusy(false); }
  }

  const action = task === 'claim' ? 'Confirm owner access' : task === 'invite' ? 'Send invitation'
    : task === 'email' ? challenge ? 'Verify new email' : 'Send verification code'
    : setup ? 'Enable authenticator' : user?.authenticatorEnabled ? 'Disable authenticator' : 'Start setup';

  return (
    <section className="card min-w-0 p-5 sm:p-6 space-y-4 text-sm">
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} className="text-brand-600"/>
        <h2 className="section-title">Administrator access</h2>
      </div>
      <p className="break-all">{user?.email} <span className="text-gray-500">· {owner ? 'Superadmin' : 'Administrator'}</span></p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" icon={<Mail size={14}/>} disabled={busy || !ready || directory?.canClaim} onClick={()=>open('email')}>Change my email</Button>
        {owner && <Button variant="secondary" size="sm" icon={<UserPlus size={14}/>} disabled={busy || !ready} onClick={()=>open('invite')}>Invite administrator</Button>}
        <Button variant="secondary" size="sm" disabled={busy} onClick={()=>open('factor')}>
          {user?.authenticatorEnabled ? 'Manage authenticator' : 'Set up authenticator'}
        </Button>
        {directory?.canClaim && <Button variant="secondary" size="sm" disabled={busy} onClick={()=>open('claim')}>Claim superadmin access</Button>}
      </div>
      {directory?.canClaim && <p className="text-xs">Claim superadmin access before changing the original sign-in email.</p>}
      {delivery && <div className="space-y-2 rounded-xl bg-slate-50 p-4 dark:bg-slate-900">
        <h3 className="text-sm font-semibold">Verification and password recovery</h3>
        <p>Email · {ready ? 'Configured' : 'Unavailable'} &nbsp; SMS · {delivery.sms ? 'Configured' : 'Unavailable'}</p>
        <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300">
          {!ready && <p>For email codes and invitations, configure a verified sender (SMTP_FROM) and BREVO_API_KEY or SMTP on the server.</p>}
          {!delivery.sms && <p>For student phone codes, configure SMS_WEBHOOK_URL and SMS_WEBHOOK_TOKEN on the server.</p>}
          <p>Administrators use email for recovery. Alert recipients are managed separately.</p>
        </div>
      </div>}
      {task && <form onSubmit={submit} className="space-y-3 rounded-xl bg-gray-50 dark:bg-surface-dark-3 p-4">
        {task === 'claim' && <p>As the original administrator, you can manage staff invitations and notification recipients.</p>}
        {(task === 'email' || task === 'invite') && <label className="block">
          <span className="label">{task === 'invite' ? 'Administrator email' : 'New sign-in email'}</span>
          <input type="email" required className="input" autoComplete="off" disabled={!!challenge} value={email} onChange={e=>setEmail(e.target.value)}/>
        </label>}
        {task === 'factor' && !setup && <p>{user?.authenticatorEnabled
          ? 'Enter your current password and a fresh app code to turn off two-step sign-in.'
          : 'Use an authenticator app to generate a second code each time you sign in. Keep a secure backup of your setup key.'}</p>}
        {!challenge && !setup && <label className="block"><span className="label">Current password</span>
          <input type="password" required autoComplete="current-password" className="input" value={password} onChange={e=>setPassword(e.target.value)}/>
        </label>}
        {setup && <>
          <p>Scan this QR code in your authenticator app, or enter the key manually. Confirm within ten minutes.</p>
          <img className="w-52 max-w-full bg-white mx-auto" alt="Authenticator setup QR code" src={setup.qr}/>
          <code className="block break-all select-all">{setup.secret}</code>
        </>}
        {(challenge || setup || (task==='factor' && user?.authenticatorEnabled)) && <label className="block">
          <span className="label">{challenge ? 'Code from new email' : 'Authenticator code'}</span>
          <input className="input" required inputMode="numeric" pattern="[0-9]{6}" autoComplete="one-time-code" maxLength={6} value={code} onChange={e=>setCode(e.target.value)}/>
        </label>}
        <div className="flex gap-2 flex-wrap">
          <Button type="submit" loading={busy}>{action}</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={()=>open(null)}>Cancel</Button>
        </div>
      </form>}
      {owner && directory && <div className="border-t pt-4 space-y-2">
        <h3>Alert email recipients</h3>
        <p className="text-xs text-gray-500">Choose active administrators for exam email alerts. Leave all unchecked to use the server’s default recipient.</p>
        {directory.accounts.map(account => <label key={account.id} className="flex items-center gap-2 py-1 cursor-pointer">
          <input type="checkbox" className="accent-brand-600 shrink-0" checked={ids.includes(account.id)}
            onChange={e=>setIds(e.target.checked ? [...ids, account.id] : ids.filter(id=>id!==account.id))}/>
          <span className="break-all">{account.name} · {account.email}</span>
        </label>)}
        <Button size="sm" variant="secondary" disabled={busy || !!task} onClick={saveRecipients}>Save recipients</Button>
      </div>}
      {message && <p role="status" className="text-green-700 dark:text-green-300">{message}</p>}
      {error && <p role="alert" className="text-red-600">{error}</p>}
    </section>
  );
}
