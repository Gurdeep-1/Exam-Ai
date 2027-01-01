import { isDemo } from '../../demo/mode';
import { useEffect, useState } from 'react';
import { Save, Shield, Bell, Database, Loader2 } from 'lucide-react';
import { AccountSettings } from './AccountSettings';
import { Button } from '../../components/shared/Button';
import { useToast } from '../../components/shared/Toast';
import { settingsService, type PlatformSettingsData } from '../../services/settingsService';

function Toggle({ checked, onChange, disabled }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      disabled={disabled} role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className={`relative inline-flex shrink-0 w-10 h-5.5 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${checked ? 'bg-brand-600' : 'bg-gray-300 dark:bg-surface-dark-4'}`}
      style={{ height: '22px' }}
    >
      <span className={`inline-block w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-200 mt-[3px] ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
    </button>
  );
}

function SettingRow({ label, desc, checked, onChange, disabled }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 py-4 border-b border-gray-100 dark:border-surface-dark-4 last:border-b-0">
      <div>
        <p className="text-sm font-semibold text-gray-900 dark:text-white">{label}</p>
        <p className="text-xs text-gray-400 mt-0.5">{desc}</p>
      </div>
      <Toggle disabled={disabled} checked={disabled ? false : checked} onChange={onChange} />
    </div>
  );
}

export function SettingsPage() {
  const { success, error } = useToast();
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const [settings, setSettings] = useState<PlatformSettingsData>({
    proctor: {
      faceDetection: true,
      eyeTracking: true,
      tabSwitch: true,
      audioMonitoring: true,
      copyPaste: true,
      autoDisqualify: false,
      screenshotBlock: true,
    },
    notifications: {
      emailOnFlag: true,
      emailOnSubmit: false,
      smsAlerts: false,
      dashboardPush: true,
    },
    institutionName: '',
    defaultPassingMarks: 40,
    maxExamDuration: 180,
  });

  useEffect(() => {
    settingsService.getSettings()
      .then(setSettings)
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  }, []);

  const updateProctor = (key: keyof PlatformSettingsData['proctor']) => (val: boolean) =>
    setSettings(prev => ({ ...prev, proctor: { ...prev.proctor, [key]: val } }));

  const updateNotif = (key: keyof PlatformSettingsData['notifications']) => (val: boolean) =>
    setSettings(prev => ({ ...prev, notifications: { ...prev.notifications, [key]: val } }));

  async function selectLogo(file: File) {
    if (file.type !== 'image/png' || file.size > 65536) {
      error('Choose a PNG logo up to 64 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => error('Could not read the logo.');
    reader.onload = async () => {
      const image = new Image();
      image.src = String(reader.result);
      try {
        await image.decode();
        if (image.naturalWidth > 512 || image.naturalHeight > 512) {
          error('Choose a logo no larger than 512 × 512 pixels.');
          return;
        }
        setSettings(prev => ({ ...prev, institutionLogo: image.src }));
      } catch { error('Could not open this PNG.'); }
    };
    reader.readAsDataURL(file);
  }

  const handleSave = async () => {
    try {
      setSaving(true);
      const updated = await settingsService.updateSettings(settings);
      setSettings(updated);
      window.dispatchEvent(new Event('examai:branding'));
      success('Settings saved successfully');
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (failed) return <p role="alert">Could not load settings. <button className="underline" onClick={() => window.location.reload()}>Retry</button></p>;

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-gray-400">
        <Loader2 size={16} className="inline animate-spin mr-2" />Loading settings…
      </div>
    );
  }

  return (
    <div className="space-y-6 page-enter max-w-3xl">
      <div>
        <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Configure AI proctoring, notifications, and platform behaviour</p>
      </div>

      {isDemo ? <p className="card p-4 text-sm">Account security and delivery are disabled. Demo exams always run without device checks.</p> :
      <AccountSettings onSaved={() => {
        settingsService.getSettings().then(data => setSettings(prev => ({ ...prev, delivery: data.delivery })))
          .catch(() => error('Refresh settings to see delivery availability.'));
      }} />}

      <div className="card overflow-hidden">
        <div className="flex items-center gap-2.5 px-6 py-4 border-b border-gray-100 dark:border-surface-dark-4 bg-gray-50 dark:bg-surface-dark-3">
          <Shield size={16} className="text-brand-600" />
          <h2 className="section-title">AI Proctoring</h2>
        </div>
        <div className="px-6">
          {([
            ['faceDetection',  'Face Detection',        'Detect presence and number of faces in the camera frame'],
            ['eyeTracking',    'Head Direction Check',      'Estimate head direction from facial landmarks'],
            ['tabSwitch',      'Tab Switch Detection',   'Flag when the student navigates away from the exam tab'],
            ['audioMonitoring','Audio Monitoring',       'Flag sustained or sudden high sound levels'],
            ['copyPaste',      'Copy / Paste Blocking',  'Prevent clipboard access throughout the exam session'],
            ['screenshotBlock','Print and Capture Restrictions',  'Hide printed exam content and block supported shortcuts. System screenshots remain possible.'],
            ['autoDisqualify', 'Auto-Disqualify on 3 Flags', 'Automatically end the exam after 3 recorded flags'],
          ] as [keyof PlatformSettingsData['proctor'], string, string][]).map(([key, label, desc]) => (
            <SettingRow key={key} label={label} desc={desc}
              checked={settings.proctor[key]} onChange={updateProctor(key)} />
          ))}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center gap-2.5 px-6 py-4 border-b border-gray-100 dark:border-surface-dark-4 bg-gray-50 dark:bg-surface-dark-3">
          <Bell size={16} className="text-brand-600" />
          <h2 className="section-title">Notifications</h2>
        </div>
        <div className="px-6">
          {([
            ['emailOnFlag',    'Email on Flag',          'Receive an email when a student gets flagged'],
            ['emailOnSubmit',  'Email on Submission',    'Email notification when a student submits their exam'],
            ['smsAlerts',      'SMS Alerts',             'Send SMS for critical integrity violations'],
            ['dashboardPush',  'Dashboard Push',         'Show new flag and submission alerts in the admin portal'],
          ] as [keyof PlatformSettingsData['notifications'], string, string][]).map(([key, label, desc]) => {
            const missing = key === 'dashboardPush' ? '' : key === 'smsAlerts'
              ? (settings.delivery?.sms ? '' : 'Configure an SMS gateway and recipient on the server.')
              : (settings.delivery?.email ? '' : 'Configure email delivery and select an alert recipient.');
            return <SettingRow key={key} label={label} desc={missing || desc}
              disabled={!!missing} checked={settings.notifications[key]} onChange={updateNotif(key)} />;
          })}
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="flex items-center gap-2.5 px-6 py-4 border-b border-gray-100 dark:border-surface-dark-4 bg-gray-50 dark:bg-surface-dark-3">
          <Database size={16} className="text-brand-600" />
          <h2 className="section-title">General</h2>
        </div>
        <div className="px-6 py-4 space-y-4">
          <div>
            <label className="label" htmlFor="institution-name">Institution Name</label>
            <input id="institution-name" maxLength={200} className="input max-w-sm" value={settings.institutionName} onChange={e => setSettings(s => ({ ...s, institutionName: e.target.value }))} />
          </div>
          <div>
            <label className="label" htmlFor="institution-logo">Dashboard logo</label>
            <input id="institution-logo" type="file" accept="image/png" className="block w-full min-w-0 text-sm"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) void selectLogo(file);
                e.target.value = '';
              }} />
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">PNG, up to 64 KB and 512 × 512 pixels.</p>
            {settings.institutionLogo && <div className="mt-3 flex items-center gap-3">
              <img src={settings.institutionLogo} alt="Logo preview" className="h-12 w-12 rounded-lg bg-white object-contain" />
              <Button size="sm" variant="secondary" onClick={() => setSettings(s => ({ ...s, institutionLogo: '' }))}>Remove logo</Button>
            </div>}
          </div>
          <div>
            <label className="label">Default Passing Marks (%)</label>
            <input type="number" className="input max-w-xs" value={settings.defaultPassingMarks} onChange={e => setSettings(s => ({ ...s, defaultPassingMarks: Number(e.target.value) }))} />
          </div>
          <div>
            <label className="label">Max Exam Duration (minutes)</label>
            <input type="number" className="input max-w-xs" value={settings.maxExamDuration} onChange={e => setSettings(s => ({ ...s, maxExamDuration: Number(e.target.value) }))} />
          </div>
        </div>
      </div>

      <Button icon={<Save size={14} />} loading={saving} onClick={handleSave}>
        Save Changes
      </Button>
    </div>
  );
}
