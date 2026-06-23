import { useState } from 'react';
import { Save, Shield, Bell, Database } from 'lucide-react';
import { Button } from '../../components/shared/Button';
import { useToast } from '../../components/shared/Toast';

function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
      className={`relative inline-flex w-10 h-5.5 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${checked ? 'bg-brand-600' : 'bg-gray-300 dark:bg-surface-dark-4'}`}
      style={{ height: '22px' }}
    >
      <span className={`inline-block w-4 h-4 bg-white rounded-full shadow-sm transition-transform duration-200 mt-[3px] ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
    </button>
  );
}

function SettingRow({ label, desc, checked, onChange }: { label: string; desc: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-4 border-b border-gray-100 dark:border-surface-dark-4 last:border-b-0">
      <div>
        <p className="text-sm font-semibold text-gray-900 dark:text-white">{label}</p>
        <p className="text-xs text-gray-400 mt-0.5">{desc}</p>
      </div>
      <Toggle checked={checked} onChange={onChange} />
    </div>
  );
}

export function SettingsPage() {
  const { success } = useToast();

  const [proctor, setProctor] = useState({
    faceDetection: true,
    eyeTracking: true,
    tabSwitch: true,
    audioMonitoring: true,
    copyPaste: true,
    autoDisqualify: false,
    screenshotBlock: true,
  });

  const [notifs, setNotifs] = useState({
    emailOnFlag: true,
    emailOnSubmit: false,
    smsAlerts: false,
    dashboardPush: true,
  });

  const update = <T extends object>(setter: React.Dispatch<React.SetStateAction<T>>) =>
    (key: keyof T) => (val: boolean) => setter(prev => ({ ...prev, [key]: val }));

  return (
    <div className="space-y-6 page-enter max-w-3xl">
      <div>
        <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Settings</h1>
        <p className="text-sm text-gray-500 mt-0.5">Configure AI proctoring, notifications, and platform behaviour</p>
      </div>

      {/* AI Proctoring */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2.5 px-6 py-4 border-b border-gray-100 dark:border-surface-dark-4 bg-gray-50 dark:bg-surface-dark-3">
          <Shield size={16} className="text-brand-600" />
          <h2 className="section-title">AI Proctoring</h2>
        </div>
        <div className="px-6">
          {([
            ['faceDetection',  'Face Detection',        'Detect presence and number of faces in the camera frame'],
            ['eyeTracking',    'Eye Gaze Tracking',      'Monitor where the student is looking during the exam'],
            ['tabSwitch',      'Tab Switch Detection',   'Flag when the student navigates away from the exam tab'],
            ['audioMonitoring','Audio Monitoring',       'Detect background voices or suspicious sounds'],
            ['copyPaste',      'Copy / Paste Blocking',  'Prevent clipboard access throughout the exam session'],
            ['screenshotBlock','Screenshot Prevention',  'Block PrintScreen and screen-capture attempts'],
            ['autoDisqualify', 'Auto-Disqualify on 3 Flags', 'Automatically end the exam after 3 verified violations'],
          ] as [keyof typeof proctor, string, string][]).map(([key, label, desc]) => (
            <SettingRow key={key} label={label} desc={desc}
              checked={proctor[key]} onChange={update(setProctor)(key)} />
          ))}
        </div>
      </div>

      {/* Notifications */}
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
            ['dashboardPush',  'Dashboard Push',         'Show live alerts in the admin dashboard sidebar'],
          ] as [keyof typeof notifs, string, string][]).map(([key, label, desc]) => (
            <SettingRow key={key} label={label} desc={desc}
              checked={notifs[key]} onChange={update(setNotifs)(key)} />
          ))}
        </div>
      </div>

      {/* General */}
      <div className="card overflow-hidden">
        <div className="flex items-center gap-2.5 px-6 py-4 border-b border-gray-100 dark:border-surface-dark-4 bg-gray-50 dark:bg-surface-dark-3">
          <Database size={16} className="text-brand-600" />
          <h2 className="section-title">General</h2>
        </div>
        <div className="px-6 py-4 space-y-4">
          <div>
            <label className="label">Institution Name</label>
            <input className="input max-w-sm" defaultValue="ExamAI Demo Institution" />
          </div>
          <div>
            <label className="label">Default Passing Marks (%)</label>
            <input type="number" className="input max-w-xs" defaultValue={40} />
          </div>
          <div>
            <label className="label">Max Exam Duration (minutes)</label>
            <input type="number" className="input max-w-xs" defaultValue={180} />
          </div>
        </div>
      </div>

      <Button icon={<Save size={14} />} onClick={() => success('Settings saved successfully')}>
        Save Changes
      </Button>
    </div>
  );
}
