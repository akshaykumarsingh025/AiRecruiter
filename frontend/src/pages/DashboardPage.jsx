import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { jd, resume, candidates } from '../utils/api';

export default function DashboardPage() {
  const [jds, setJds] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [evals, setEvals] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const load = async () => {
      try {
        const [jr, rr, cr] = await Promise.all([jd.list(), resume.list(), candidates.list().catch(() => ({ data: [] }))]);
        setJds(jr.data);
        setResumes(rr.data);
        setEvals(cr.data);
      } catch (e) { console.error(e); }
      finally { setLoading(false); }
    };
    load();
  }, []);

  const recCounts = { 'Strongly Recommend': 0, 'Recommend': 0, 'Borderline': 0, 'Do Not Recommend': 0 };
  evals.forEach(e => { if (recCounts[e.recommendation] !== undefined) recCounts[e.recommendation]++; });

  const pipelineCounts = { new: 0, screening: 0, shortlisted: 0, rejected: 0, hired: 0 };
  evals.forEach(e => { const s = e.pipeline_status || 'new'; if (pipelineCounts[s] !== undefined) pipelineCounts[s]++; });

  const stats = [
    { label: 'Job Descriptions', value: jds.length, icon: '📄', color: 'bg-blue-500' },
    { label: 'Resumes', value: resumes.length, icon: '📋', color: 'bg-green-500' },
    { label: 'Evaluations', value: evals.length, icon: '✅', color: 'bg-purple-500' },
    { label: 'Shortlisted', value: pipelineCounts.shortlisted + pipelineCounts.hired, icon: '⭐', color: 'bg-amber-500' },
  ];

  const maxRec = Math.max(...Object.values(recCounts), 1);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto" /></div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">📊 Dashboard</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map(s => (
          <div key={s.label} className="card p-5">
            <div className="flex items-center gap-4">
              <div className={`w-12 h-12 ${s.color} rounded-xl flex items-center justify-center text-xl`}>{s.icon}</div>
              <div><p className="text-2xl font-bold">{s.value}</p><p className="text-sm text-gray-500">{s.label}</p></div>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h3 className="font-semibold mb-4">Recommendations</h3>
          <div className="space-y-3">
            {Object.entries(recCounts).map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between text-sm mb-1">
                  <span>{k}</span>
                  <span className="font-bold">{v}</span>
                </div>
                <div className="bg-gray-200 rounded-full h-3">
                  <div className={`h-3 rounded-full ${k === 'Strongly Recommend' ? 'bg-green-500' : k === 'Recommend' ? 'bg-blue-500' : k === 'Borderline' ? 'bg-yellow-500' : 'bg-red-500'}`}
                    style={{ width: `${(v / maxRec) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="font-semibold mb-4">Pipeline Status</h3>
          <div className="space-y-3">
            {Object.entries(pipelineCounts).map(([k, v]) => (
              <div key={k}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="capitalize">{k}</span>
                  <span className="font-bold">{v}</span>
                </div>
                <div className="bg-gray-200 rounded-full h-3">
                  <div className={`h-3 rounded-full ${k === 'new' ? 'bg-gray-400' : k === 'screening' ? 'bg-blue-400' : k === 'shortlisted' ? 'bg-green-400' : k === 'rejected' ? 'bg-red-400' : 'bg-purple-400'}`}
                    style={{ width: `${(v / Math.max(...Object.values(pipelineCounts), 1)) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">Recent Evaluations</h3>
          <div className="flex gap-2">
            <button onClick={() => navigate('/pipeline')} className="btn-secondary text-sm">Pipeline</button>
            <a href="/api/v1/candidates/export/csv" className="btn-secondary text-sm">📥 CSV</a>
          </div>
        </div>
        <div className="space-y-3">
          {evals.slice(0, 5).map(e => (
            <div key={e.id} className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50 cursor-pointer" onClick={() => navigate(`/report/${e.session_id}`)}>
              <div className="flex-1 min-w-0">
                <p className="font-medium">{e.candidate_name || 'Candidate'}</p>
                <p className="text-xs text-gray-500">{e.jd_title || 'Position'}</p>
              </div>
              <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                e.recommendation === 'Strongly Recommend' ? 'bg-green-100 text-green-700' :
                e.recommendation === 'Recommend' ? 'bg-blue-100 text-blue-700' :
                e.recommendation === 'Borderline' ? 'bg-yellow-100 text-yellow-700' : 'bg-red-100 text-red-700'
              }`}>{e.recommendation || 'Pending'}</span>
              <span className={`text-xs px-2 py-1 rounded-full ${
                e.bluff_analysis?.bluff_risk === 'Low' ? 'bg-green-50 text-green-600' :
                e.bluff_analysis?.bluff_risk === 'Medium' ? 'bg-yellow-50 text-yellow-600' : 'bg-red-50 text-red-600'
              }`}>{e.bluff_analysis?.bluff_risk || ''}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
