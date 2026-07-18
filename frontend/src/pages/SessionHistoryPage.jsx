import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { session } from '../utils/api';
import axios from 'axios';
import { Clock, Calendar, ArrowRight } from 'lucide-react';

export default function SessionHistoryPage() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    axios.get('/api/v1/sessions').then(r => { setSessions(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="animate-spin h-6 w-6 border-2 border-brand-600 border-t-transparent rounded-full" />
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-title">Session History</h1>
        <p className="page-subtitle">Review all past interview sessions</p>
      </div>
      {sessions.length === 0 ? (
        <div className="text-center py-16 text-surface-400">
          <Clock size={40} className="mx-auto mb-3 opacity-50" />
          <p className="text-sm">No sessions yet</p>
        </div>
      ) : (
        <div className="space-y-2">
          {sessions.map(s => (
            <div key={s.id} className="card-hover p-4 flex items-center gap-4">
              <span className={`badge text-xs font-semibold ${
                s.status === 'completed' ? 'badge-success' :
                s.status === 'active' ? 'badge-info' : 'badge-neutral'
              }`}>{s.status}</span>
              <span className="badge-neutral text-xs">{s.pipeline_status || 'new'}</span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-surface-900 truncate">{s.candidate_name || 'Candidate'}</p>
                <p className="text-xs text-surface-500">{s.jd_title || 'Position'}</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-surface-400">
                <span className="flex items-center gap-1"><Clock size={12} />{s.duration_mins || 0} min</span>
                <span className="flex items-center gap-1"><Calendar size={12} />{new Date(s.started_at).toLocaleDateString()}</span>
              </div>
              <button onClick={() => navigate(`/scoring/${s.id}`)} className="btn-primary text-sm">
                Review
                <ArrowRight size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
