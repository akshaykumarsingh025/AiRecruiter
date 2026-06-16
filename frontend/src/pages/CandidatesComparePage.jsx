import React, { useState, useEffect } from 'react';
import { candidates } from '../utils/api';
import axios from 'axios';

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

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">⚖️ Candidate Comparison</h1>

      <div className="grid grid-cols-2 gap-4">
        <div className="card p-4">
          <h3 className="font-semibold mb-3">Select 2 Candidates</h3>
          <div className="space-y-2 max-h-64 overflow-y-auto">
            {evals.map(e => (
              <button key={e.session_id} onClick={() => toggle(e.session_id)}
                className={`w-full p-2 rounded text-left text-sm border transition-colors ${sel.includes(e.session_id) ? 'border-brand-500 bg-brand-50' : 'border-gray-200'}`}>
                {e.candidate_name || 'Candidate'} - {e.jd_title || ''}
              </button>
            ))}
          </div>
          <button onClick={compare} disabled={sel.length !== 2} className="btn-primary mt-3 w-full">Compare</button>
        </div>

        {result && result.map((c, i) => (
          <div key={i} className="card p-4">
            <h3 className={`font-bold text-lg mb-2 ${c.recommendation === 'Strongly Recommend' ? 'text-green-700' : c.recommendation === 'Recommend' ? 'text-blue-700' : c.recommendation === 'Borderline' ? 'text-yellow-700' : 'text-red-700'}`}>
              {c.candidate_name || `Candidate ${i+1}`}
            </h3>
            <div className="space-y-2 text-sm">
              <p><strong>Position:</strong> {c.jd_title || 'N/A'}</p>
              <p><strong>Recommendation:</strong> {c.recommendation || 'N/A'}</p>
              <p><strong>Confidence:</strong> {c.confidence_score || 0}/100</p>
              <p><strong>Pipeline:</strong> {c.pipeline_status || 'new'}</p>
              {c.scores && (
                <div>
                  <p className="font-medium mt-2">Scores:</p>
                  <div className="space-y-1 ml-2">
                    {Object.entries(c.scores).filter(([k]) => k !== 'evidence').map(([k, v]) => (
                      <div key={k} className="flex items-center gap-2">
                        <span className="w-36 capitalize">{k.replace('_', ' ')}:</span>
                        <div className="flex-1 bg-gray-200 rounded-full h-2">
                          <div className="bg-brand-600 h-2 rounded-full" style={{ width: `${(v / 10) * 100}%` }} />
                        </div>
                        <span className="font-bold">{v}/10</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {c.bluff_analysis && (
                <p><strong>Bluff Risk:</strong> <span className={c.bluff_analysis.bluff_risk === 'Low' ? 'badge-green' : c.bluff_analysis.bluff_risk === 'Medium' ? 'badge-yellow' : 'badge-red'}>{c.bluff_analysis.bluff_risk || 'N/A'}</span></p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
