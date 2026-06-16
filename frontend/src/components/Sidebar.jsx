import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

const navItems = [
  { path: '/dashboard', label: 'Dashboard', icon: '📊' },
  { path: '/jd-upload', label: 'JD Upload', icon: '📄' },
  { path: '/resume-upload', label: 'Resume Upload', icon: '📋' },
  { path: '/match', label: 'Match Analysis', icon: '🔗' },
  { path: '/questions', label: 'Question Bank', icon: '❓' },
  { path: '/sessions', label: 'Session History', icon: '📁' },
  { path: '/pipeline', label: 'Pipeline', icon: '🏗️' },
  { path: '/compare', label: 'Compare', icon: '⚖️' },
  { path: '/jd-manage', label: 'JD Management', icon: '🗂️' },
];

export default function Sidebar({ user, setUser, dark, setDark }) {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <aside className={`w-64 flex flex-col ${dark ? 'bg-gray-800 border-gray-700' : 'bg-white border-r border-gray-200'}`}>
      <div className="p-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 bg-brand-600 rounded-lg flex items-center justify-center"><span className="text-white text-lg font-bold">AI</span></div>
          <div>
            <h1 className={`text-sm font-bold ${dark ? 'text-white' : 'text-gray-900'}`}>Recruiter Copilot</h1>
            <p className="text-xs text-gray-500">AI-Powered Screening</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => {
          const active = location.pathname === item.path;
          return (
            <button key={item.path} onClick={() => navigate(item.path)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                active ? 'bg-brand-50 text-brand-700 dark:bg-brand-900 dark:text-brand-200' :
                dark ? 'text-gray-300 hover:bg-gray-700' : 'text-gray-600 hover:bg-gray-100'
              }`}>
              <span className="text-lg">{item.icon}</span>
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t dark:border-gray-700">
        <div className={`flex items-center gap-3 mb-3 ${dark ? 'text-white' : ''}`}>
          <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium ${dark ? 'bg-gray-600 text-white' : 'bg-gray-200 text-gray-600'}`}>
            {(user?.name || 'U')[0].toUpperCase()}
          </div>
          <div className="flex-1 min-w-0">
            <p className={`text-sm font-medium truncate ${dark ? 'text-white' : 'text-gray-900'}`}>{user?.name || 'User'}</p>
            <p className="text-xs text-gray-500 truncate">{user?.email || ''}</p>
          </div>
        </div>
        <button onClick={() => setDark(!dark)} className={`w-full mb-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${dark ? 'bg-gray-700 text-gray-200 hover:bg-gray-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
          {dark ? '☀️ Light Mode' : '🌙 Dark Mode'}
        </button>
        <button onClick={() => { setUser(null); localStorage.removeItem('user'); navigate('/login'); }}
          className={`w-full px-3 py-2 rounded-lg text-sm font-medium transition-colors ${dark ? 'bg-gray-700 text-gray-200 hover:bg-gray-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}>
          Sign Out
        </button>
      </div>
    </aside>
  );
}
