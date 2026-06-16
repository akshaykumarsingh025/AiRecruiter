import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { candidates } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';

const PIPELINE = ['new', 'screening', 'shortlisted', 'rejected', 'hired'];
const COLORS = {
  new: 'bg-gray-100 text-gray-700 border-gray-300',
  screening: 'bg-blue-100 text-blue-700 border-blue-300',
  shortlisted: 'bg-green-100 text-green-700 border-green-300',
  rejected: 'bg-red-100 text-red-700 border-red-300',
  hired: 'bg-purple-100 text-purple-700 border-purple-300',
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
      toast(`Status → ${status}`, 'success');
      const res = await candidates.list();
      setEvals(res.data);
    } catch (e) { toast('Update failed', 'error'); }
  };

  if (loading) return <div className="text-center py-12"><div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto" /></div>;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">🏗️ Candidate Pipeline</h1>
      <div className="grid grid-cols-5 gap-3">
        {PIPELINE.map(p => (
          <div key={p} className="card p-3">
            <h3 className={`text-sm font-bold mb-2 capitalize px-2 py-1 rounded text-center ${COLORS[p]}`}>{p}</h3>
            <div className="space-y-2 min-h-[200px]">
              {evals.filter(e => (e.pipeline_status || 'new') === p).map(e => (
                <div key={e.id} className={`p-2 rounded border text-xs cursor-pointer hover:shadow ${COLORS[p]}`} onClick={() => navigate(`/report/${e.session_id}`)}>
                  <p className="font-medium truncate">{e.candidate_name || 'Candidate'}</p>
                  <p className="truncate opacity-70">{e.jd_title || ''}</p>
                  <div className="flex gap-1 mt-1">
                    {PIPELINE.map(s => (
                      <button key={s} onClick={(ev) => { ev.stopPropagation(); updateStatus(e.session_id, s); }}
                        className={`w-2 h-2 rounded-full ${s === (e.pipeline_status || 'new') ? 'ring-2 ring-offset-1 ring-gray-400' : 'opacity-30'} ${s === 'new' ? 'bg-gray-400' : s === 'screening' ? 'bg-blue-400' : s === 'shortlisted' ? 'bg-green-400' : s === 'rejected' ? 'bg-red-400' : 'bg-purple-400'}`} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
