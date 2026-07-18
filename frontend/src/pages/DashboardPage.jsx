import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { jd, resume, candidates, aiInterview } from '../utils/api';
import {
  FileText, Users, CheckCircle, Star, ArrowUpRight, ExternalLink,
  TrendingUp, Bot, Sparkles, Play, Brain, Activity
} from 'lucide-react';

export default function DashboardPage() {
  const [jds, setJds] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [evals, setEvals] = useState([]);
  const [aiSessions, setAiSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const load = async () => {
      try {
        const [jr, rr, cr, ar] = await Promise.all([
          jd.list(),
          resume.list(),
          candidates.list().catch(() => ({ data: [] })),
          aiInterview.list().catch(() => ({ data: [] })),
        ]);
        setJds(jr.data);
        setResumes(rr.data);
        setEvals(cr.data);
        setAiSessions(ar.data || []);
      } catch (e) { console.error(e); }
      finally { setLoading(false); }
    };
    load();
  }, []);

  const recCounts = { 'Strongly Recommend': 0, 'Recommend': 0, 'Borderline': 0, 'Do Not Recommend': 0 };
  evals.forEach(e => { if (recCounts[e.recommendation] !== undefined) recCounts[e.recommendation]++; });

  const pipelineCounts = { new: 0, screening: 0, shortlisted: 0, rejected: 0, hired: 0 };
  evals.forEach(e => { const s = e.pipeline_status || 'new'; if (pipelineCounts[s] !== undefined) pipelineCounts[s]++; });

  const aiInProgress = aiSessions.filter(s => s.status === 'in_progress').length;
  const completedAi = aiSessions.filter(s => s.status === 'completed').length;

  const stats = [
    { label: 'Job Descriptions', value: jds.length, icon: FileText, color: 'from-blue-500 to-blue-600', trend: '+' },
    { label: 'Resumes', value: resumes.length, icon: Users, color: 'from-emerald-500 to-green-600', trend: '+' },
    { label: 'AI Interviews', value: completedAi + aiInProgress, icon: Bot, color: 'from-violet-500 to-purple-600', trend: '' },
    { label: 'Shortlisted', value: pipelineCounts.shortlisted + pipelineCounts.hired, icon: Star, color: 'from-amber-500 to-orange-600', trend: '' },
  ];

  const maxRec = Math.max(...Object.values(recCounts), 1);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-2 border-brand-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Dashboard</h1>
          <p className="page-subtitle">Overview of your recruitment pipeline</p>
        </div>
        <div className="flex items-center gap-2 text-xs text-surface-400">
          <Activity size={14} className="text-emerald-400" />
          <span>All systems operational</span>
        </div>
      </div>

      <div className="card-gradient p-6 relative overflow-hidden group">
        <div className="absolute inset-0 bg-gradient-to-r from-brand-600/5 to-violet-600/5" />
        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-start gap-4">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 flex items-center justify-center shadow-lg shadow-brand-500/20 animate-float">
              <Bot size={28} className="text-white" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white">AI-Powered Interview System</h2>
              <p className="text-sm text-surface-300 mt-1 max-w-xl">
                Let our AI conduct complete interviews automatically. It generates questions, asks via voice,
                listens to responses, and provides real-time analysis with scoring.
              </p>
              <div className="flex items-center gap-4 mt-3">
                <div className="flex items-center gap-2 text-xs text-surface-400">
                  <div className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  {aiInProgress} in progress
                </div>
                <div className="flex items-center gap-2 text-xs text-surface-400">
                  <CheckCircle size={12} className="text-brand-400" />
                  {completedAi} completed
                </div>
                <div className="flex items-center gap-2 text-xs text-surface-400">
                  <Sparkles size={12} className="text-amber-400" />
                  TTS + STT powered
                </div>
              </div>
            </div>
          </div>
          <button onClick={() => navigate('/ai-interview')}
            className="btn-primary shrink-0">
            <Play size={16} />
            Start AI Interview
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map(s => {
          const Icon = s.icon;
          return (
            <div key={s.label} className="stat-card group">
              <div className="flex items-center gap-4">
                <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${s.color} flex items-center justify-center shadow-sm group-hover:scale-110 group-hover:shadow-md transition-all duration-300`}>
                  <Icon size={20} className="text-white" />
                </div>
                <div>
                  <p className="stat-value">{s.value}</p>
                  <p className="stat-label">{s.label}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h3 className="section-title mb-4">Recommendations</h3>
          <div className="space-y-3">
            {Object.entries(recCounts).map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between text-sm mb-1.5">
                  <span className={`font-medium ${
                    k === 'Strongly Recommend' ? 'text-emerald-400' :
                    k === 'Recommend' ? 'text-sky-400' :
                    k === 'Borderline' ? 'text-amber-400' : 'text-red-400'
                  }`}>{k}</span>
                  <span className="font-semibold text-white">{v}</span>
                </div>
                <div className="progress-bar">
                  <div className={`progress-fill ${
                    k === 'Strongly Recommend' ? 'progress-fill-success' :
                    k === 'Recommend' ? '' :
                    k === 'Borderline' ? 'progress-fill-warning' : 'progress-fill-danger'
                  }`} style={{ width: `${(v / maxRec) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="section-title mb-4">Pipeline Status</h3>
          <div className="space-y-3">
            {Object.entries(pipelineCounts).map(([k, v]) => {
              const colors = {
                new: 'from-surface-500 to-surface-400',
                screening: 'from-sky-500 to-blue-500',
                shortlisted: 'from-emerald-500 to-green-500',
                rejected: 'from-red-500 to-rose-500',
                hired: 'from-violet-500 to-purple-500',
              };
              return (
                <div key={k}>
                  <div className="flex justify-between text-sm mb-1.5">
                    <span className="text-surface-300 font-medium capitalize">{k}</span>
                    <span className="font-semibold text-white">{v}</span>
                  </div>
                  <div className="progress-bar">
                    <div className={`h-full rounded-full bg-gradient-to-r ${colors[k] || 'from-surface-500 to-surface-400'} transition-all duration-700`}
                      style={{ width: `${(v / Math.max(...Object.values(pipelineCounts), 1)) * 100}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="card">
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-700/30">
          <h3 className="section-title">Recent Evaluations</h3>
          <div className="flex gap-2">
            <button onClick={() => navigate('/pipeline')} className="btn-ghost text-sm">
              Pipeline
            </button>
            <a href="/api/v1/candidates/export/csv" className="btn-secondary text-sm">
              <ExternalLink size={14} />
              Export CSV
            </a>
          </div>
        </div>
        <div className="p-5">
          <div className="space-y-1">
            {evals.length === 0 ? (
              <div className="text-center py-12">
                <Brain size={40} className="mx-auto mb-3 text-surface-600" />
                <p className="text-sm text-surface-400">No evaluations yet. Start by matching a JD with a resume or launching an AI interview.</p>
                <button onClick={() => navigate('/ai-interview')} className="btn-primary mt-4">
                  <Play size={16} /> Start AI Interview
                </button>
              </div>
            ) : evals.slice(0, 5).map(e => (
              <div key={e.id} className="flex items-center gap-4 p-3 rounded-xl hover:bg-surface-800/40 cursor-pointer transition-all duration-200 group border border-transparent hover:border-surface-700/30"
                onClick={() => navigate(`/report/${e.session_id}`)}>
                <div className="avatar">
                  <span className="text-white text-xs font-bold">{(e.candidate_name || 'C')[0].toUpperCase()}</span>
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white">{e.candidate_name || 'Candidate'}</p>
                  <p className="text-xs text-surface-400">{e.jd_title || 'Position'}</p>
                </div>
                <span className={`badge ${
                  e.recommendation === 'Strongly Recommend' ? 'badge-success' :
                  e.recommendation === 'Recommend' ? 'badge-info' :
                  e.recommendation === 'Borderline' ? 'badge-warning' : 'badge-danger'
                }`}>{e.recommendation || 'Pending'}</span>
                {e.bluff_analysis?.bluff_risk && (
                  <span className={`badge ${
                    e.bluff_analysis.bluff_risk === 'Low' ? 'badge-success' :
                    e.bluff_analysis.bluff_risk === 'Medium' ? 'badge-warning' : 'badge-danger'
                  }`}>{e.bluff_analysis.bluff_risk}</span>
                )}
                <ArrowUpRight size={16} className="text-surface-500 group-hover:text-brand-400 transition-colors" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
