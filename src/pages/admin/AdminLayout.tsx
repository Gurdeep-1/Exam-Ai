import { useState } from 'react';
import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, FileText, Users, Video, BarChart2, Settings, LogOut, Menu, X, Bell, Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import clsx from 'clsx';

const navItems = [
  { label: 'Dashboard',       path: '/admin',          icon: LayoutDashboard, end: true },
  { label: 'Exams',           path: '/admin/exams',    icon: FileText },
  { label: 'Students',        path: '/admin/students', icon: Users },
  { label: 'Live Proctoring', path: '/admin/proctor',  icon: Video },
  { label: 'Results',         path: '/admin/results',  icon: BarChart2 },
  { label: 'Settings',        path: '/admin/settings', icon: Settings },
];

export function AdminLayout() {
  const { user, logout }   = useAuth();
  const navigate           = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [search,    setSearch]    = useState('');

  const handleLogout = () => { logout(); navigate('/login', { replace: true }); };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && search.trim()) {
      navigate(`/admin/students?search=${encodeURIComponent(search.trim())}`);
    }
  };

  return (
    <div className="flex min-h-screen bg-surface-2 dark:bg-surface-dark-2 font-sans">
      <aside className={clsx(
        'flex flex-col bg-white dark:bg-surface-dark border-r border-gray-200 dark:border-surface-dark-4 transition-all duration-200 sticky top-0 h-screen flex-shrink-0',
        collapsed ? 'w-[64px]' : 'w-[220px]'
      )}>
        <div className="flex items-center gap-2.5 h-[60px] px-4 border-b border-gray-100 dark:border-surface-dark-4 flex-shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center flex-shrink-0 cursor-pointer"
            onClick={() => navigate('/')}>
            <span className="text-white font-sora font-black text-sm">E</span>
          </div>
          {!collapsed && <span className="font-sora text-base font-semibold text-gray-900 dark:text-white whitespace-nowrap">Exam<strong className="text-brand-600">AI</strong></span>}
        </div>

        <nav className="flex-1 py-4 px-2 overflow-y-auto">
          {!collapsed && <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 px-2 mb-2">Main</p>}
          {navItems.map(({ label, path, icon: Icon, end }) => (
            <NavLink
              key={path} to={path} end={end}
              className={({ isActive }) => clsx(
                'flex items-center gap-2.5 px-3 py-2.5 rounded-xl mb-0.5 text-sm font-medium transition-all',
                isActive
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400 border border-brand-100 dark:border-brand-900/40'
                  : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-surface-dark-3 hover:text-gray-900 dark:hover:text-white',
                collapsed && 'justify-center'
              )}
              title={collapsed ? label : undefined}
            >
              <Icon size={16} className="flex-shrink-0" />
              {!collapsed && <span>{label}</span>}
            </NavLink>
          ))}
        </nav>

        <div className={clsx('p-3 border-t border-gray-100 dark:border-surface-dark-4 flex items-center gap-2.5', collapsed && 'justify-center')}>
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-500 text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
            {user?.name?.[0] ?? 'A'}
          </div>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-gray-900 dark:text-white truncate">{user?.name}</p>
              <p className="text-[10px] text-gray-400 capitalize">{user?.role}</p>
            </div>
          )}
          {!collapsed && (
            <button onClick={handleLogout} className="text-gray-400 hover:text-red-500 transition-colors" title="Sign out">
              <LogOut size={14} />
            </button>
          )}
        </div>
      </aside>

      <div className="flex flex-col flex-1 min-w-0">
        <header className="h-[60px] bg-white dark:bg-surface-dark border-b border-gray-200 dark:border-surface-dark-4 flex items-center gap-3 px-5 sticky top-0 z-10 flex-shrink-0">
          <button onClick={() => setCollapsed(c => !c)}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-gray-100 dark:hover:bg-surface-dark-3 text-gray-500 transition-colors">
            {collapsed ? <Menu size={16} /> : <X size={16} />}
          </button>

          <div className="flex items-center gap-2 bg-gray-100 dark:bg-surface-dark-3 rounded-xl px-3 py-2 flex-1 max-w-xs">
            <Search size={13} className="text-gray-400 flex-shrink-0" />
            <input
              value={search}
              onChange={e => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search students (press Enter)…"
              className="bg-transparent text-sm text-gray-700 dark:text-gray-300 outline-none placeholder:text-gray-400 w-full"
            />
          </div>

          <div className="ml-auto flex items-center gap-2">
            <button
              onClick={() => navigate('/admin/proctor')}
              title="View live proctoring alerts"
              className="relative w-9 h-9 flex items-center justify-center rounded-xl hover:bg-gray-100 dark:hover:bg-surface-dark-3 text-gray-500 transition-colors"
            >
              <Bell size={16} />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-red-500 border-2 border-white dark:border-surface-dark" />
            </button>
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white text-xs font-bold flex items-center justify-center cursor-pointer" onClick={() => navigate('/admin/settings')}>
              {user?.name?.[0] ?? 'A'}
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto page-enter">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
