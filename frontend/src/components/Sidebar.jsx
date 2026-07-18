import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, FileText, Upload, GitCompareArrows, HelpCircle,
  History, Users, Scale, FolderKanban, LogOut, Moon, Sun, Sparkles, Bot
} from 'lucide-react';

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { path: '/ai-interview', label: 'AI Interview', icon: Bot },
  { path: '/jd-upload', label: 'Job Descriptions', icon: FileText },
  { path: '/resume-upload', label: 'Resumes', icon: Upload },
  { path: '/match', label: 'Match Analysis', icon: GitCompareArrows },
  { path: '/questions', label: 'Question Bank', icon: HelpCircle },
  { path: '/sessions', label: 'Session History', icon: History },
  { path: '/pipeline', label: 'Pipeline', icon: Users },
  { path: '/compare', label: 'Compare', icon: Scale },
  { path: '/jd-manage', label: 'JD Management', icon: FolderKanban },
];

export default function Sidebar({ user, setUser, dark, setDark }) {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <aside className="w-[260px] flex flex-col shrink-0 bg-surface-900/80 backdrop-blur-2xl border-r border-surface-700/30">
      <div className="p-5 border-b border-surface-700/30">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-brand-500 via-brand-600 to-violet-600 flex items-center justify-center shadow-lg shadow-brand-500/20">
            <Sparkles size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-white tracking-tight">Recruiter Copilot</h1>
            <p className="text-[11px] text-surface-400 leading-tight">AI-Powered Screening</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
        <div className="px-3 py-1.5 mb-1 text-[10px] font-semibold uppercase tracking-widest text-surface-500">Navigation</div>
        {navItems.map((item) => {
          const active = location.pathname === item.path || (item.path === '/ai-interview' && location.pathname.startsWith('/ai-interview'));
          const Icon = item.icon;
          return (
            <button key={item.path} onClick={() => navigate(item.path)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 ${
                active
                  ? 'text-white bg-gradient-to-r from-brand-500/10 to-violet-500/5 border border-brand-500/20 shadow-sm'
                  : 'text-surface-400 hover:text-white hover:bg-surface-800/50'
              }`}>
              <Icon size={18} className={active ? 'text-brand-400' : ''} />
              {item.label}
              {active && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-brand-500 shadow-sm shadow-brand-500/50" />}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-surface-700/30 space-y-2">
        <div className="flex items-center gap-3 px-1">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 flex items-center justify-center text-xs font-bold text-white shadow-sm">
            {(user?.name || 'U')[0].toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-white truncate">{user?.name || 'User'}</p>
            <p className="text-xs text-surface-400 truncate">{user?.email || ''}</p>
          </div>
        </div>
        <button onClick={() => setDark(!dark)}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 text-surface-400 hover:text-white hover:bg-surface-800/50">
          {dark ? <Sun size={16} /> : <Moon size={16} />}
          {dark ? 'Light Mode' : 'Dark Mode'}
        </button>
        <button onClick={() => { setUser(null); localStorage.removeItem('user'); navigate('/login'); }}
          className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-200 text-surface-400 hover:text-red-400 hover:bg-red-500/10">
          <LogOut size={16} />
          Sign Out
        </button>
      </div>
    </aside>
  );
}
