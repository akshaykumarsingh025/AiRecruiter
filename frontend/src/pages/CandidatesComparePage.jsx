import React, { useState, useEffect } from 'react';
import { candidates } from '../utils/api';
import axios from 'axios';
import { Scale, GitCompareArrows } from 'lucide-react';

export default function CandidatesComparePage() {
  const [evals, setEvals] = useState([]);
  const [sel, setSel] = useState([]);
  const [result, setResult] = useState(null);

  useEffect(() => {
    candidates.list().then(r => setEvals(r.data)).catch(() => {});
  }, []);

  const toggle = (id) => {
    if (sel.includes(id)) setSel(sel.filter(s => s !== id));
    else if (sel.length < 2) setSel([...sel, id]);
  };

  const compare = async () => {
    if (sel.length !== 2) return alert('Select exactly 2 candidates');
    try {
      const res = await axios.post('/api/v1/candidates/compare', { session_ids: sel });
      setResult(res.data.candidates);
    } catch (e) { alert('Compare failed'); }
  };

  const recClass = (rec) => {
    if (rec === 'Strongly Recommend') return 'text-emerald-700';
    if (rec === 'Recommend') return 'text-blue-700';
    if (rec === 'Borderline') return 'text-amber-700';
    return 'text-red-700';
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-title">Candidate Comparison</h1>
        <p className="page-subtitle">Compare two candidates side by side</p>
      </div>

      <div className="card p-5">
        <h3 className="text-sm font-semibold text-surface-900 mb-3">Select 2 Candidates</h3>
        <div className="space-y-1.5 max-h-72 overflow-y-auto">
          {evals.length === 0 ? (
            <div className="text-center py-8 text-surface-400">
              <Scale size={32} className="mx-auto mb-2 opacity-50" />
              <p className="text-sm">No evaluated candidates yet</p>
            </div>
          ) : evals.map(e => (
            <button key={e.session_id} onClick={() => toggle(e.session_id)}
              className={`w-full p-2.5 rounded text-left text-sm border transition-all duration-200 ${
                sel.includes(e.session_id) ? 'border-brand-500 bg-brand-50 text-surface-900 shadow-sm' : 'border-surface-200 text-surface-700 hover:bg-surface-50'
              }`}>
              {e.candidate_name || 'Candidate'} — {e.jd_title || ''}
            </button>
          ))}
        </div>
        <button onClick={compare} disabled={sel.length !== 2} className="btn-primary mt-4 w-full justify-center">
          <GitCompareArrows size={16} />
          Compare
        </button>
      </div>

      {result && result.length === 2 && (
        <div className="grid grid-cols-2 gap-6">
          {result.map((c, i) => (
            <div key={i} className="card p-5 animate-slide-up">
              <h3 className={`text-base font-bold mb-3 ${recClass(c.recommendation)}`}>
                {c.candidate_name || `Candidate ${i + 1}`}
              </h3>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1.5 border-b border-surface-100">
                  <span className="text-surface-500">Position</span>
                  <span className="font-medium text-surface-900">{c.jd_title || 'N/A'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-surface-100">
                  <span className="text-surface-500">Recommendation</span>
                  <span className={`font-medium ${recClass(c.recommendation)}`}>{c.recommendation || 'N/A'}</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-surface-100">
                  <span className="text-surface-500">Confidence</span>
                  <span className="font-medium text-surface-900">{c.confidence_score || 0}/100</span>
                </div>
                <div className="flex justify-between py-1.5 border-b border-surface-100">
                  <span className="text-surface-500">Pipeline</span>
                  <span className="badge-neutral text-xs">{c.pipeline_status || 'new'}</span>
                </div>
                {c.scores && (
                  <div className="pt-2">
                    <p className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2">Scores</p>
                    {Object.entries(c.scores).filter(([k]) => !['evidence', 'pre_score', 'interview_score', 'match_anchor', 'match_data', 'flags'].includes(k)).map(([k, v]) => (
                      <div key={k} className="flex items-center gap-2 py-1">
                        <span className="text-xs text-surface-600 w-28 capitalize">{k.replace(/_/g, ' ')}:</span>
                        <div className="flex-1 progress-bar">
                          <div className="progress-fill bg-brand-500" style={{ width: `${(v / 10) * 100}%` }} />
                        </div>
                        <span className="text-xs font-semibold text-surface-900">{v}/10</span>
                      </div>
                    ))}
                  </div>
                )}
                {c.bluff_analysis && (
                  <div className="flex justify-between py-1.5">
                    <span className="text-surface-500">Bluff Risk</span>
                    <span className={`badge text-xs ${
                      c.bluff_analysis.bluff_risk === 'Low' ? 'badge-success' :
                      c.bluff_analysis.bluff_risk === 'Medium' ? 'badge-warning' : 'badge-danger'
                    }`}>{c.bluff_analysis.bluff_risk || 'N/A'}</span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
