import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { session } from '../utils/api';
import axios from 'axios';

export default function SessionHistoryPage() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    axios.get('/api/v1/sessions').then(r => { setSessions(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-center py-12"><div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto" /></div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">📁 Session History</h1>
      {sessions.length === 0 ? <p className="text-gray-400 text-center py-8">No sessions yet</p> : (
        <div className="space-y-3">
          {sessions.map(s => (
            <div key={s.id} className="card p-4 flex items-center gap-4 hover:shadow-md transition-shadow">
              <span className={`text-xs px-3 py-1 rounded-full font-medium ${
                s.status === 'completed' ? 'bg-green-100 text-green-700' :
                s.status === 'active' ? 'bg-blue-100 text-blue-700' : 'bg-gray-100 text-gray-700'
              }`}>{s.status}</span>
              <span className="badge-blue">{s.pipeline_status || 'new'}</span>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{s.candidate_name || 'Candidate'}</p>
                <p className="text-xs text-gray-500">{s.jd_title || 'Position'}</p>
              </div>
              <p className="text-xs text-gray-400">{s.duration_mins || 0} min</p>
              <p className="text-xs text-gray-400">{new Date(s.started_at).toLocaleDateString()}</p>
              <button onClick={() => navigate(`/scoring/${s.id}`)} className="btn-primary text-sm">Review</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
