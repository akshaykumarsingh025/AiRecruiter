import React, { useState, useEffect, createContext, useContext, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import JDUploadPage from './pages/JDUploadPage';
import ResumeUploadPage from './pages/ResumeUploadPage';
import MatchAnalysisPage from './pages/MatchAnalysisPage';
import QuestionBankPage from './pages/QuestionBankPage';
import LiveInterviewPage from './pages/LiveInterviewPage';
import ScoringPage from './pages/ScoringPage';
import ReportPage from './pages/ReportPage';
import SessionHistoryPage from './pages/SessionHistoryPage';
import JDManagementPage from './pages/JDManagementPage';
import CandidatePipelinePage from './pages/CandidatePipelinePage';
import CandidatesComparePage from './pages/CandidatesComparePage';
import AIInterviewPage from './pages/AIInterviewPage';
import Sidebar from './components/Sidebar';
import Toast from './components/Toast';

export const DarkModeContext = createContext();
export const ToastContext = createContext();

function ProtectedRoute({ user, children }) {
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function DashboardLayout({ user, setUser, children }) {
  const [dark, setDark] = useState(() => parseInt(localStorage.getItem('dark') || '1'));
  const [toasts, setToasts] = useState([]);

  useEffect(() => {
    localStorage.setItem('dark', dark);
    if (dark) document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [dark]);

  const toast = useCallback((msg, type = 'info') => {
    const id = Date.now();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 3500);
  }, []);

  const removeToast = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  return (
    <DarkModeContext.Provider value={{ dark, setDark }}>
      <ToastContext.Provider value={{ toast }}>
        <div className={`flex h-screen overflow-hidden ${dark ? 'dark bg-surface-950 text-surface-100' : 'bg-surface-50 text-surface-900'}`}>
          <Sidebar user={user} setUser={setUser} dark={dark} setDark={setDark} />
          <main className={`flex-1 overflow-y-auto p-6 lg:p-8 ${dark ? 'bg-surface-950' : 'bg-surface-50/50'}`}>
            {children}
          </main>
          <Toast toasts={toasts} onRemove={removeToast} />
        </div>
      </ToastContext.Provider>
    </DarkModeContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

export function useDarkMode() {
  return useContext(DarkModeContext);
}

function AppRoutes({ user, setUser }) {
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <LoginPage setUser={setUser} />} />
      <Route path="/dashboard" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><DashboardPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/jd-upload" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><JDUploadPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/resume-upload" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><ResumeUploadPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/match" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><MatchAnalysisPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/questions" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><QuestionBankPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/interview/:sessionId" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><LiveInterviewPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/scoring/:sessionId" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><ScoringPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/report/:sessionId" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><ReportPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/sessions" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><SessionHistoryPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/jd-manage" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><JDManagementPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/pipeline" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><CandidatePipelinePage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/compare" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><CandidatesComparePage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/ai-interview" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><AIInterviewPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/ai-interview/:sessionId" element={<ProtectedRoute user={user}><DashboardLayout user={user} setUser={setUser}><AIInterviewPage /></DashboardLayout></ProtectedRoute>} />
      <Route path="/" element={<Navigate to={user ? "/dashboard" : "/login"} replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  });
  useEffect(() => {
    if (user) localStorage.setItem('user', JSON.stringify(user));
    else localStorage.removeItem('user');
  }, [user]);
  return (
    <BrowserRouter>
      <AppRoutes user={user} setUser={setUser} />
    </BrowserRouter>
  );
}
