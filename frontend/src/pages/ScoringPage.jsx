import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { scoring, bluff, session as sessionApi } from '../utils/api';

const CATEGORIES = [
  { key: 'technical_knowledge', label: 'Technical Knowledge', color: '#3b82f6', icon: '🔧' },
  { key: 'practical_experience', label: 'Practical Experience', color: '#10b981', icon: '💼' },
  { key: 'communication', label: 'Communication', color: '#8b5cf6', icon: '💬' },
  { key: 'problem_solving', label: 'Problem Solving', color: '#f59e0b', icon: '🧩' },
  { key: 'domain_knowledge', label: 'Domain Knowledge', color: '#ef4444', icon: '📚' },
];

export default function ScoringPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [scores, setScores] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [bluffData, setBluffData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [scoringStep, setScoringStep] = useState('idle');

  useEffect(() => {
    runScoring();
  }, [sessionId]);

  const runScoring = async () => {
    setLoading(true);
    setScoringStep('scoring');
    try {
      const scoreRes = await scoring.calculate(sessionId);
      setScores(scoreRes.data.scores);
      setEvidence(scoreRes.data.scores?.evidence || null);
    } catch (e) {
      console.error('Scoring failed:', e);
    }

    setScoringStep('bluff');
    try {
      const bluffRes = await bluff.analyze(sessionId);
      setBluffData(bluffRes.data.bluff_analysis);
    } catch (e) {
      console.error('Bluff analysis failed:', e);
    }

    setScoringStep('done');
    setLoading(false);
  };

  const avgScore = scores ? Math.round(
    CATEGORIES.reduce((sum, c) => sum + (scores[c.key] || 0), 0) / CATEGORIES.length * 10
  ) / 10 : 0;

  const radarPoints = scores ? CATEGORIES.map((c, i) => {
    const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
    const r = (scores[c.key] || 0) / 10;
    return { x: 50 + 40 * r * Math.cos(angle), y: 50 + 40 * r * Math.sin(angle) };
  }) : [];

  const radarPath = radarPoints.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x},${p.y}`).join(' ') + 'Z';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Candidate Scoring</h1>
          <p className="text-gray-500 mt-1">AI-powered evaluation with evidence-based scoring</p>
        </div>
        {!loading && (
          <button onClick={() => navigate(`/report/${sessionId}`)} className="btn-primary">
            Generate Report →
          </button>
        )}
      </div>

      {loading && (
        <div className="card p-8">
          <div className="text-center">
            <div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-gray-600">
              {scoringStep === 'scoring' ? 'Analyzing candidate scores...' :
               scoringStep === 'bluff' ? 'Running bluff detection...' : 'Processing...'}
            </p>
          </div>
        </div>
      )}

      {!loading && scores && (
        <div className="grid grid-cols-12 gap-6">
          <div className="col-span-4 card p-6">
            <h3 className="text-lg font-semibold mb-4 text-center">Score Overview</h3>
            <div className="flex justify-center mb-4">
              <svg viewBox="0 0 100 100" className="w-48 h-48">
                {[2, 4, 6, 8, 10].map(r => (
                  <polygon
                    key={r}
                    points={CATEGORIES.map((_, i) => {
                      const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
                      return `${50 + (r / 10 * 40) * Math.cos(angle)},${50 + (r / 10 * 40) * Math.sin(angle)}`;
                    }).join(' ')}
                    fill="none"
                    stroke="#e5e7eb"
                    strokeWidth="0.5"
                  />
                ))}
                {CATEGORIES.map((_, i) => {
                  const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
                  return (
                    <line
                      key={i}
                      x1="50" y1="50"
                      x2={50 + 40 * Math.cos(angle)}
                      y2={50 + 40 * Math.sin(angle)}
                      stroke="#e5e7eb"
                      strokeWidth="0.5"
                    />
                  );
                })}
                <polygon points={radarPoints.map(p => `${p.x},${p.y}`).join(' ')} fill="rgba(59,130,246,0.2)" stroke="#3b82f6" strokeWidth="2" />
                {CATEGORIES.map((c, i) => {
                  const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
                  return (
                    <text
                      key={i}
                      x={50 + 48 * Math.cos(angle)}
                      y={50 + 48 * Math.sin(angle)}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      className="text-[4px] fill-gray-500"
                    >
                      {c.label.split(' ')[0]}
                    </text>
                  );
                })}
              </svg>
            </div>
            <div className="text-center">
              <p className="text-3xl font-bold text-brand-600">{avgScore}</p>
              <p className="text-sm text-gray-500">Average Score (out of 10)</p>
            </div>
          </div>

          <div className="col-span-8 space-y-4">
            {CATEGORIES.map(c => (
              <div key={c.key} className="card p-4">
                <div className="flex items-center gap-3 mb-2">
                  <span className="text-xl">{c.icon}</span>
                  <span className="font-medium text-gray-900 flex-1">{c.label}</span>
                  <span className="text-2xl font-bold" style={{ color: c.color }}>
                    {scores[c.key] || 0}<span className="text-sm text-gray-400">/10</span>
                  </span>
                </div>
                <div className="bg-gray-200 rounded-full h-2 mb-2">
                  <div
                    className="h-2 rounded-full transition-all duration-500"
                    style={{ width: `${((scores[c.key] || 0) / 10) * 100}%`, backgroundColor: c.color }}
                  />
                </div>
                {evidence?.[c.key] && (
                  <p className="text-sm text-gray-600 mt-1">{evidence[c.key]}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && bluffData && (
        <div className="card p-6">
          <h3 className="text-lg font-semibold mb-4 flex items-center gap-2">
            🔍 Bluff Detection Analysis
          </h3>
          <div className="grid grid-cols-3 gap-4 mb-4">
            <div className="p-4 rounded-lg bg-gray-50 text-center">
              <p className="text-sm text-gray-500 mb-1">Bluff Risk</p>
              <span className={
                bluffData.bluff_risk === 'Low' ? 'badge-green text-lg' :
                bluffData.bluff_risk === 'Medium' ? 'badge-yellow text-lg' :
                'badge-red text-lg'
              }>
                {bluffData.bluff_risk || 'Low'}
              </span>
            </div>
            <div className="p-4 rounded-lg bg-gray-50 text-center">
              <p className="text-sm text-gray-500 mb-1">Confidence</p>
              <span className="badge-blue text-lg">{bluffData.confidence_in_assessment || 'Medium'}</span>
            </div>
            <div className="p-4 rounded-lg bg-gray-50 text-center">
              <p className="text-sm text-gray-500 mb-1">Inconsistencies</p>
              <span className="text-2xl font-bold text-gray-900">{bluffData.inconsistencies?.length || 0}</span>
            </div>
          </div>

          {bluffData.inconsistencies?.length > 0 && (
            <div className="mt-4">
              <h4 className="text-sm font-medium text-gray-700 mb-2">Inconsistencies Found</h4>
              <div className="space-y-2">
                {bluffData.inconsistencies.map((inc, i) => (
                  <div key={i} className="p-3 bg-red-50 rounded-lg border border-red-100">
                    <p className="font-medium text-sm text-red-800">{inc.claim}</p>
                    <p className="text-sm text-gray-600 mt-1">Evidence: {inc.evidence}</p>
                    <span className={inc.severity === 'High' ? 'badge-red' : 'badge-yellow'}>
                      {inc.severity} Severity
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {bluffData.vague_answers?.length > 0 && (
            <div className="mt-4">
              <h4 className="text-sm font-medium text-gray-700 mb-2">Vague Answers</h4>
              <div className="space-y-2">
                {bluffData.vague_answers.map((v, i) => (
                  <div key={i} className="p-3 bg-yellow-50 rounded-lg border border-yellow-100">
                    <p className="font-medium text-sm text-yellow-800">{v.topic}</p>
                    <p className="text-sm text-gray-600 mt-1">Missing: {v.what_was_missing}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {bluffData.supporting_evidence?.length > 0 && (
            <div className="mt-4">
              <h4 className="text-sm font-medium text-gray-700 mb-2">Supporting Evidence</h4>
              <ul className="space-y-1">
                {bluffData.supporting_evidence.map((e, i) => (
                  <li key={i} className="text-sm text-gray-600 flex items-start gap-2">
                    <span className="text-green-500">✓</span> {e}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
