import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { scoring, bluff, session as sessionApi } from '../utils/api';
import { BarChart3, AlertTriangle, CheckCircle, FileText, HelpCircle, ShieldAlert, TrendingUp, FileSearch, Mic, Award, GitCompareArrows } from 'lucide-react';

const CATEGORIES = [
  { key: 'technical_knowledge', label: 'Technical Knowledge', color: '#3b82f6', icon: BarChart3 },
  { key: 'practical_experience', label: 'Practical Experience', color: '#10b981', icon: TrendingUp },
  { key: 'communication', label: 'Communication', color: '#8b5cf6', icon: HelpCircle },
  { key: 'problem_solving', label: 'Problem Solving', color: '#f59e0b', icon: BarChart3 },
  { key: 'domain_knowledge', label: 'Domain Knowledge', color: '#ef4444', icon: FileText },
];

const TIERS = [
  { key: 'pre_score', label: 'Pre-Score', subtitle: 'Based on JD + Resume', icon: FileSearch, color: '#8b5cf6', bg: 'bg-violet-50', border: 'border-violet-200' },
  { key: 'interview_score', label: 'Interview Score', subtitle: 'Based on JD + Resume + Transcript', icon: Mic, color: '#3b82f6', bg: 'bg-blue-50', border: 'border-blue-200' },
  { key: 'match_anchor', label: 'JD-Resume Match', subtitle: 'AI match analysis anchor', icon: GitCompareArrows, color: '#f59e0b', bg: 'bg-amber-50', border: 'border-amber-200' },
  { key: 'final', label: 'Final Score', subtitle: 'Weighted: 25% pre + 40% interview + 35% match', icon: Award, color: '#10b981', bg: 'bg-emerald-50', border: 'border-emerald-200' },
];

export default function ScoringPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('final');
  const [scores, setScores] = useState(null);
  const [preScore, setPreScore] = useState(null);
  const [interviewScore, setInterviewScore] = useState(null);
  const [evidence, setEvidence] = useState(null);
  const [bluffData, setBluffData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [scoringStep, setScoringStep] = useState('idle');

  useEffect(() => { runScoring(); }, [sessionId]);

  const runScoring = async () => {
    setLoading(true);
    setScoringStep('pre_score');
    try {
      const scoreRes = await scoring.calculate(sessionId);
      setScores(scoreRes.data.scores);
      setPreScore(scoreRes.data.pre_score);
      setInterviewScore(scoreRes.data.interview_score);
      setEvidence(scoreRes.data.scores?.evidence || null);
    } catch (e) { console.error('Scoring failed:', e); }
    setScoringStep('bluff');
    try {
      const bluffRes = await bluff.analyze(sessionId);
      setBluffData(bluffRes.data.bluff_analysis);
    } catch (e) { console.error('Bluff analysis failed:', e); }
    setScoringStep('done');
    setLoading(false);
  };

  const displayScores = activeTab === 'pre_score' ? preScore : activeTab === 'interview_score' ? interviewScore : activeTab === 'match_anchor' ? scores?.match_anchor : scores;
  const displayEvidence = activeTab === 'final' ? evidence : (displayScores?.evidence || null);
  const avgScore = displayScores ? Math.round(CATEGORIES.reduce((sum, c) => sum + (displayScores[c.key] || 0), 0) / CATEGORIES.length * 10) / 10 : 0;

  const radarPoints = displayScores ? CATEGORIES.map((c, i) => {
    const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
    const r = (displayScores[c.key] || 0) / 10;
    return { x: 50 + 40 * r * Math.cos(angle), y: 50 + 40 * r * Math.sin(angle) };
  }) : [];

  const ActiveTabIcon = TIERS.find(t => t.key === activeTab)?.icon || Award;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Candidate Scoring</h1>
          <p className="page-subtitle">Three-tier AI evaluation: pre-score, interview score, final score</p>
        </div>
        {!loading && (
          <button onClick={() => navigate(`/report/${sessionId}`)} className="btn-primary">
            <FileText size={16} />
            Generate Report
            <TrendingUp size={16} />
          </button>
        )}
      </div>

      {loading && (
        <div className="card p-8">
          <div className="text-center">
            <div className="animate-spin h-6 w-6 border-2 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-sm text-surface-600">
              {scoringStep === 'pre_score' ? 'Computing pre-score from JD + Resume...' :
               scoringStep === 'scoring' ? 'Scoring interview transcript...' :
               scoringStep === 'bluff' ? 'Running bluff detection...' : 'Processing...'}
            </p>
          </div>
        </div>
      )}

      {!loading && displayScores && (
        <>
          <div className="tab-bar">
            {TIERS.map(tier => {
              const TierIcon = tier.icon;
              return (
                <button key={tier.key} onClick={() => setActiveTab(tier.key)}
                  className={activeTab === tier.key ? 'tab-active flex items-center gap-1.5' : 'tab flex items-center gap-1.5'}>
                  <TierIcon size={14} />
                  {tier.label}
                </button>
              );
            })}
          </div>

          <div className={`card p-5 ${TIERS.find(t => t.key === activeTab)?.bg} ${TIERS.find(t => t.key === activeTab)?.border} border`}>
            <div className="flex items-center gap-2 mb-1">
              <ActiveTabIcon size={16} style={{ color: TIERS.find(t => t.key === activeTab)?.color }} />
              <h3 className="text-sm font-semibold text-surface-900">{TIERS.find(t => t.key === activeTab)?.label}</h3>
              <span className="text-xs text-surface-500 ml-1">— {TIERS.find(t => t.key === activeTab)?.subtitle}</span>
            </div>

            <div className="grid grid-cols-12 gap-6 mt-4">
              <div className="col-span-4">
                <div className="flex justify-center mb-4">
                  <svg viewBox="0 0 100 100" className="w-48 h-48">
                    {[2, 4, 6, 8, 10].map(r => (
                      <polygon key={r}
                        points={CATEGORIES.map((_, i) => {
                          const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
                          return `${50 + (r / 10 * 40) * Math.cos(angle)},${50 + (r / 10 * 40) * Math.sin(angle)}`;
                        }).join(' ')}
                        fill="none" stroke="#e5e7eb" strokeWidth="0.5" />
                    ))}
                    {CATEGORIES.map((_, i) => {
                      const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
                      return (<line key={i} x1="50" y1="50" x2={50 + 40 * Math.cos(angle)} y2={50 + 40 * Math.sin(angle)} stroke="#e5e7eb" strokeWidth="0.5" />);
                    })}
                    <polygon points={radarPoints.map(p => `${p.x},${p.y}`).join(' ')} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeWidth="2" />
                    {CATEGORIES.map((c, i) => {
                      const angle = (Math.PI * 2 * i) / CATEGORIES.length - Math.PI / 2;
                      return (
                        <text key={i} x={50 + 48 * Math.cos(angle)} y={50 + 48 * Math.sin(angle)}
                          textAnchor="middle" dominantBaseline="middle" className="text-[3.5px] fill-surface-500">
                          {c.label.split(' ')[0]}
                        </text>
                      );
                    })}
                  </svg>
                </div>
                <div className="text-center">
                  <p className="text-3xl font-bold text-brand-600">{avgScore}</p>
                  <p className="text-xs text-surface-500">Average Score (out of 10)</p>
                </div>
              </div>

              <div className="col-span-8 space-y-3">
                {CATEGORIES.map(c => {
                  const Icon = c.icon;
                  return (
                    <div key={c.key} className="card p-3">
                      <div className="flex items-center gap-3 mb-2">
                        <Icon size={16} style={{ color: c.color }} />
                        <span className="text-sm font-medium text-surface-900 flex-1">{c.label}</span>
                        <span className="text-lg font-bold" style={{ color: c.color }}>
                          {displayScores[c.key] || 0}<span className="text-xs text-surface-400 font-normal">/10</span>
                        </span>
                      </div>
                      <div className="progress-bar">
                        <div className="progress-fill" style={{ width: `${((displayScores[c.key] || 0) / 10) * 100}%`, backgroundColor: c.color }} />
                      </div>
                      {displayEvidence?.[c.key] && (
                        <p className="text-xs text-surface-500 mt-1.5">{displayEvidence[c.key]}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {activeTab === 'final' && preScore && interviewScore && (
            <div className="card p-5">
              <h3 className="text-sm font-semibold text-surface-900 mb-4">Score Breakdown</h3>
              <div className="space-y-3">
                {CATEGORIES.map(c => {
                  const pre = preScore[c.key] || 0;
                  const intv = interviewScore[c.key] || 0;
                  const matchA = scores?.match_anchor?.[c.key] || 0;
                  const final = scores[c.key] || 0;
                  const maxVal = Math.max(pre, intv, matchA, final, 1);
                  return (
                    <div key={c.key}>
                      <div className="flex justify-between text-xs text-surface-600 mb-1">
                        <span className="font-medium">{c.label}</span>
                        <div className="flex gap-3">
                          <span className="text-violet-600">Pre: {pre}</span>
                          <span className="text-blue-600">Int: {intv}</span>
                          <span className="text-amber-600">Match: {matchA}</span>
                          <span className="text-emerald-600 font-semibold">Final: {final}</span>
                        </div>
                      </div>
                      <div className="progress-bar h-3 relative flex">
                        <div className="h-full bg-violet-300 transition-all rounded-l-full" style={{ width: `${(pre / maxVal) * 25}%` }} />
                        <div className="h-full bg-blue-400 transition-all" style={{ width: `${(intv / maxVal) * 25}%` }} />
                        <div className="h-full bg-amber-400 transition-all" style={{ width: `${(matchA / maxVal) * 25}%` }} />
                        <div className="h-full bg-emerald-500 transition-all rounded-r-full" style={{ width: `${(final / maxVal) * 25}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex gap-4 mt-3 text-xs text-surface-500 flex-wrap">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-violet-300" /> Pre-Score (25%)</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-blue-400" /> Interview (40%)</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-amber-400" /> JD-Resume Match (35%)</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded bg-emerald-500" /> Final</span>
              </div>
            </div>
          )}
        </>
      )}

      {!loading && bluffData && (
        <div className="card p-6 space-y-5">
          <div className="flex items-center gap-2">
            <ShieldAlert size={18} className="text-surface-600" />
            <h3 className="text-sm font-semibold text-surface-900">Bluff Detection Analysis</h3>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="p-4 bg-surface-50 rounded-lg text-center">
              <p className="text-xs text-surface-500 mb-1">Bluff Risk</p>
              <span className={`badge text-sm font-semibold ${
                bluffData.bluff_risk === 'Low' ? 'badge-success' :
                bluffData.bluff_risk === 'Medium' ? 'badge-warning' : 'badge-danger'
              }`}>{bluffData.bluff_risk || 'Low'}</span>
            </div>
            <div className="p-4 bg-surface-50 rounded-lg text-center">
              <p className="text-xs text-surface-500 mb-1">Confidence</p>
              <span className="badge-info text-sm">{bluffData.confidence_in_assessment || 'Medium'}</span>
            </div>
            <div className="p-4 bg-surface-50 rounded-lg text-center">
              <p className="text-xs text-surface-500 mb-1">Inconsistencies</p>
              <p className="text-xl font-bold text-surface-900">{bluffData.inconsistencies?.length || 0}</p>
            </div>
          </div>

          {bluffData.inconsistencies?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Inconsistencies Found</h4>
              <div className="space-y-2">
                {bluffData.inconsistencies.map((inc, i) => (
                  <div key={i} className="p-3 bg-red-50 rounded-lg border border-red-100">
                    <p className="text-sm font-medium text-red-800">{inc.claim}</p>
                    <p className="text-xs text-surface-600 mt-0.5">Evidence: {inc.evidence}</p>
                    <span className={inc.severity === 'High' ? 'badge-danger mt-1' : 'badge-warning mt-1'}>{inc.severity} Severity</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {bluffData.numerical_inconsistencies?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Numerical Mismatches</h4>
              <div className="space-y-2">
                {bluffData.numerical_inconsistencies.map((n, i) => (
                  <div key={i} className="p-3 bg-orange-50 rounded-lg border border-orange-200">
                    <p className="text-sm font-medium text-orange-800">Resume: {n.resume_claim}</p>
                    <p className="text-xs text-surface-600">Transcript: {n.transcript_claim}</p>
                    {n.detail && <p className="text-xs text-surface-500 mt-0.5">{n.detail}</p>}
                    <span className={n.severity === 'High' ? 'badge-danger mt-1' : n.severity === 'Medium' ? 'badge-warning mt-1' : 'badge-info mt-1'}>{n.severity || 'Low'} Severity</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {bluffData.vague_answers?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Vague Answers</h4>
              <div className="space-y-2">
                {bluffData.vague_answers.map((v, i) => (
                  <div key={i} className="p-3 bg-amber-50 rounded-lg border border-amber-100">
                    <p className="text-sm font-medium text-amber-800">{v.topic}</p>
                    <p className="text-xs text-surface-600 mt-0.5">Missing: {v.what_was_missing}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {bluffData.supporting_evidence?.length > 0 && (
            <div>
              <h4 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Supporting Evidence</h4>
              <ul className="space-y-1">
                {bluffData.supporting_evidence.map((e, i) => (
                  <li key={i} className="text-sm text-surface-600 flex items-start gap-2">
                    <CheckCircle size={14} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                    {e}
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
