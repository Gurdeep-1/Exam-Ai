import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';

const key = 'examai_theme';

export function initializeTheme() {
  try {
    document.documentElement.classList.toggle('dark', localStorage.getItem(key) === 'dark');
  } catch { /* Use the default theme if storage is blocked. */ }
}

export function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  function toggle() {
    const next = document.documentElement.classList.toggle('dark');
    setDark(next);
    try { localStorage.setItem(key, next ? 'dark' : 'light'); } catch { /* Session only. */ }
  }
  return (
    <button type="button" aria-label={label} title={label} onClick={toggle}
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-blue-50 hover:text-blue-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white">
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
