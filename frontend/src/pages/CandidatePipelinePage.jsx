import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { candidates } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';
import { Users } from 'lucide-react';

const PIPELINE = ['new', 'screening', 'shortlisted', 'rejected', 'hired'];
const COLORS = {
  new: 'bg-surface-100 text-surface-700 border-surface-300',
  screening: 'bg-blue-50 text-blue-700 border-blue-300',
  shortlisted: 'bg-emerald-50 text-emerald-700 border-emerald-300',
  rejected: 'bg-red-50 text-red-700 border-red-300',
  hired: 'bg-violet-50 text-violet-700 border-violet-300',
};
const DOT_COLORS = {
  new: 'bg-surface-400',
  screening: 'bg-blue-400',
  shortlisted: 'bg-emerald-400',
  rejected: 'bg-red-400',
  hired: 'bg-violet-400',
};
const HEADER_COLORS = {
  new: 'bg-surface-100',
  screening: 'bg-blue-50',
  shortlisted: 'bg-emerald-50',
  rejected: 'bg-red-50',
  hired: 'bg-violet-50',
};

export default function CandidatePipelinePage() {
  const [evals, setEvals] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const { toast } = useToast();

  useEffect(() => {
    candidates.list().then(r => { setEvals(r.data); setLoading(false); }).catch(() => setLoading(false));
  }, []);

  const updateStatus = async (sessionId, status) => {
    try {
      await axios.post(`/api/v1/session/${sessionId}/pipeline`, { session_id: sessionId, status });
      toast(`Status changed to ${status}`, 'success');
      const res = await candidates.list();
      setEvals(res.data);
    } catch (e) { toast('Update failed', 'error'); }
  };

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="animate-spin h-6 w-6 border-2 border-brand-600 border-t-transparent rounded-full" />
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-title">Candidate Pipeline</h1>
        <p className="page-subtitle">Track candidates through the recruitment stages</p>
      </div>

      <div className="grid grid-cols-5 gap-3">
        {PIPELINE.map(p => {
          const items = evals.filter(e => (e.pipeline_status || 'new') === p);
          return (
            <div key={p} className="card p-3">
              <div className={`text-xs font-bold mb-3 capitalize px-3 py-2 rounded-lg text-center ${COLORS[p]} ${HEADER_COLORS[p]}`}>
                {p} <span className="ml-1 opacity-60">({items.length})</span>
              </div>
              <div className="space-y-1.5 min-h-[200px]">
                {items.map(e => (
                  <div key={e.id} className={`p-2.5 rounded-lg border text-xs cursor-pointer hover:shadow-elevated transition-all duration-200 ${COLORS[p]}`}
                    onClick={() => navigate(`/report/${e.session_id}`)}>
                    <p className="font-medium truncate text-surface-900">{e.candidate_name || 'Candidate'}</p>
                    <p className="truncate opacity-70 text-surface-500 text-[11px]">{e.jd_title || ''}</p>
                    <div className="flex gap-1 mt-1.5">
                      {PIPELINE.map(s => (
                        <button key={s} onClick={(ev) => { ev.stopPropagation(); updateStatus(e.session_id, s); }}
                          className={`w-2 h-2 rounded-full ${DOT_COLORS[s]} ${s === (e.pipeline_status || 'new') ? 'ring-2 ring-offset-1 ring-surface-400' : 'opacity-30'} transition-opacity hover:opacity-100`} />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
