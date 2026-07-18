import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { jd, resume, match as matchApi, session, questions as questionsApi } from '../utils/api';
import { GitCompareArrows, ArrowRight, HelpCircle, CheckCircle, XCircle, AlertTriangle, Search, Loader2, Save } from 'lucide-react';

export default function MatchAnalysisPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [jds, setJds] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedJd, setSelectedJd] = useState(location.state?.jdId || '');
  const [selectedResume, setSelectedResume] = useState(location.state?.resumeId || '');
  const [matchData, setMatchData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [savedMatch, setSavedMatch] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    Promise.all([
      jd.list().then(r => setJds(r.data)),
      resume.list().then(r => setResumes(r.data)),
    ]).catch(() => {});
  }, []);

  useEffect(() => {
    if (location.state?.jdId) setSelectedJd(location.state.jdId);
    if (location.state?.resumeId) setSelectedResume(location.state.resumeId);
  }, [location.state]);

  useEffect(() => {
    if (selectedJd && selectedResume) {
      matchApi.getSaved(selectedJd, selectedResume).then(r => {
        if (r.data.found) {
          setSavedMatch(r.data);
          setMatchData(r.data.match_data);
        }
      }).catch(() => {});
    } else {
      setSavedMatch(null);
    }
  }, [selectedJd, selectedResume]);

  const handleAnalyze = async () => {
    if (!selectedJd || !selectedResume) {
      alert('Please select both a JD and a resume');
      return;
    }
    setLoading(true);
    try {
      const jdItem = jds.find(j => j.id === selectedJd);
      const resumeItem = resumes.find(r => r.id === selectedResume);
      const res = await matchApi.analyze(jdItem.raw_text, resumeItem.raw_text);
      setMatchData(res.data);
      setSaving(true);
      try {
        await matchApi.save(selectedJd, selectedResume, res.data);
        setSavedMatch({ found: true, match_data: res.data, ...res.data });
      } catch (e) { console.error('Failed to save match:', e); }
      setSaving(false);
    } catch (e) {
      alert('Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const [preparingInterview, setPreparingInterview] = useState(false);

  const startInterview = async () => {
    setPreparingInterview(true);
    try {
      const jdItem = jds.find(j => j.id === selectedJd);
      const resumeItem = resumes.find(r => r.id === selectedResume);
      const jt = jdItem?.raw_text || '';
      const rt = resumeItem?.raw_text || '';

      const [sessionRes, questionsRes] = await Promise.all([
        session.start(selectedJd, selectedResume),
        jt ? questionsApi.generate(jt, rt).catch(() => ({ data: null })) : Promise.resolve({ data: null })
      ]);

      const qData = questionsRes?.data || null;
      const keywords = qData ? [...new Set(Object.values(qData).flatMap(cat =>
        Array.isArray(cat) ? cat.flatMap(q => (typeof q === 'object' ? q.keywords || [] : [])) : []
      ))] : [];

      navigate(`/interview/${sessionRes.data.session_id}`, {
        state: { keywords, questions: qData }
      });
    } catch (e) {
      alert('Failed to start session');
      setPreparingInterview(false);
    }
  };

  const metrics = matchData ? [
    { label: 'Overall Match', value: matchData.overall_match_pct, color: 'bg-brand-500' },
    { label: 'Skill Match', value: matchData.skill_match_pct, color: 'bg-blue-500' },
    { label: 'Experience Match', value: matchData.experience_match_pct, color: 'bg-emerald-500' },
    { label: 'Domain Match', value: matchData.domain_match_pct, color: 'bg-violet-500' },
  ] : [];

  return (
    <div className="space-y-6 animate-fade-in">
      {preparingInterview && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-8 max-w-sm w-full mx-4 shadow-modal text-center animate-scale-in">
            <Loader2 size={36} className="animate-spin text-brand-600 mx-auto mb-4" />
            <h3 className="text-base font-semibold text-surface-900 mb-1">Preparing Interview</h3>
            <p className="text-sm text-surface-500">Generating questions and setting up session...</p>
          </div>
        </div>
      )}
      <div>
        <h1 className="page-title">Match Analysis</h1>
        <p className="page-subtitle">Compare job description requirements against candidate resume</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-5">
          <label className="input-label">Select Job Description</label>
          <select value={selectedJd} onChange={(e) => { setSelectedJd(e.target.value); setMatchData(null); }} className="select-field">
            <option value="">Choose a JD...</option>
            {jds.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
        </div>
        <div className="card p-5">
          <label className="input-label">Select Resume</label>
          <select value={selectedResume} onChange={(e) => { setSelectedResume(e.target.value); setMatchData(null); }} className="select-field">
            <option value="">Choose a resume...</option>
            {resumes.map(r => <option key={r.id} value={r.id}>{r.candidate_name}</option>)}
          </select>
        </div>
      </div>

      {savedMatch?.found && !matchData && (
        <div className="card p-4 border-emerald-200 bg-emerald-50/50 flex items-center gap-3 animate-slide-up">
          <Save size={18} className="text-emerald-600" />
          <div className="flex-1">
            <p className="text-sm font-medium text-emerald-800">Previously saved match found</p>
            <p className="text-xs text-emerald-600">Overall: {savedMatch.overall_match_pct}% • Skill: {savedMatch.skill_match_pct}% • Exp: {savedMatch.experience_match_pct}%</p>
          </div>
          <button onClick={() => setMatchData(savedMatch.match_data)} className="btn-ghost text-sm text-emerald-700">
            Load Saved
          </button>
        </div>
      )}

      <button
        onClick={handleAnalyze}
        disabled={loading || !selectedJd || !selectedResume}
        className="btn-primary"
      >
        {loading ? (
          <span className="flex items-center gap-2">
            <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" fill="none" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            Analyzing...
          </span>
        ) : (
          <>
            <GitCompareArrows size={18} />
            Run AI Match Analysis
          </>
        )}
      </button>

      {matchData && (
        <div className="space-y-6 animate-slide-up">
          {saving && (
            <div className="card p-3 border-blue-200 bg-blue-50/50 flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-blue-600" />
              <span className="text-xs text-blue-700">Saving match score...</span>
            </div>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {metrics.map(m => (
              <div key={m.label} className="card p-5 text-center group hover:shadow-elevated transition-shadow">
                <p className="text-3xl font-bold text-surface-900 mb-1">{m.value}%</p>
                <p className="text-sm text-surface-500">{m.label}</p>
                <div className="mt-3 progress-bar">
                  <div className={`progress-fill ${m.color} transition-all duration-700`} style={{ width: `${m.value}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {matchData.strengths?.length > 0 && (
              <div className="card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <CheckCircle size={18} className="text-emerald-600" />
                  <h3 className="text-sm font-semibold text-emerald-800">Strengths</h3>
                </div>
                <ul className="space-y-2">
                  {matchData.strengths.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-surface-700">
                      <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full mt-1.5 flex-shrink-0" />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {matchData.missing_skills?.length > 0 && (
              <div className="card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <XCircle size={18} className="text-red-600" />
                  <h3 className="text-sm font-semibold text-red-800">Missing Skills</h3>
                </div>
                <ul className="space-y-2">
                  {matchData.missing_skills.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-surface-700">
                      <span className="w-1.5 h-1.5 bg-red-400 rounded-full mt-1.5 flex-shrink-0" />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {matchData.potential_concerns?.length > 0 && (
              <div className="card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <AlertTriangle size={18} className="text-amber-600" />
                  <h3 className="text-sm font-semibold text-amber-800">Concerns</h3>
                </div>
                <ul className="space-y-2">
                  {matchData.potential_concerns.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-surface-700">
                      <span className="w-1.5 h-1.5 bg-amber-400 rounded-full mt-1.5 flex-shrink-0" />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {matchData.recommended_probe_areas?.length > 0 && (
              <div className="card p-5">
                <div className="flex items-center gap-2 mb-3">
                  <Search size={18} className="text-blue-600" />
                  <h3 className="text-sm font-semibold text-blue-800">Probe Areas</h3>
                </div>
                <ul className="space-y-2">
                  {matchData.recommended_probe_areas.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-surface-700">
                      <span className="w-1.5 h-1.5 bg-blue-400 rounded-full mt-1.5 flex-shrink-0" />
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex gap-3">
            <button onClick={startInterview} className="btn-primary">
              Start Live Interview
              <ArrowRight size={16} />
            </button>
            <button onClick={() => navigate('/questions', { state: { jdText: jds.find(j => j.id === selectedJd)?.raw_text, resumeText: resumes.find(r => r.id === selectedResume)?.raw_text } })} className="btn-secondary">
              <HelpCircle size={16} />
              Generate Questions
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
