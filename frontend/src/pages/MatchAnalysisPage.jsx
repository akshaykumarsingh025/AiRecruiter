import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { jd, resume, match as matchApi, session } from '../utils/api';

export default function MatchAnalysisPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [jds, setJds] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedJd, setSelectedJd] = useState(location.state?.jdId || '');
  const [selectedResume, setSelectedResume] = useState(location.state?.resumeId || '');
  const [matchData, setMatchData] = useState(null);
  const [loading, setLoading] = useState(false);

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
    } catch (e) {
      alert('Analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const startInterview = async () => {
    try {
      const res = await session.start(selectedJd, selectedResume);
      navigate(`/interview/${res.data.session_id}`);
    } catch (e) {
      alert('Failed to start session');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Match Analysis</h1>
        <p className="text-gray-500 mt-1">Compare job description requirements against candidate resume</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="card p-5">
          <label className="label">Select Job Description</label>
          <select value={selectedJd} onChange={(e) => setSelectedJd(e.target.value)} className="input-field">
            <option value="">Choose a JD...</option>
            {jds.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
          </select>
        </div>
        <div className="card p-5">
          <label className="label">Select Resume</label>
          <select value={selectedResume} onChange={(e) => setSelectedResume(e.target.value)} className="input-field">
            <option value="">Choose a resume...</option>
            {resumes.map(r => <option key={r.id} value={r.id}>{r.candidate_name}</option>)}
          </select>
        </div>
      </div>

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
        ) : 'Run AI Match Analysis'}
      </button>

      {matchData && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Overall Match', value: matchData.overall_match_pct, color: 'brand' },
              { label: 'Skill Match', value: matchData.skill_match_pct, color: 'blue' },
              { label: 'Experience Match', value: matchData.experience_match_pct, color: 'green' },
              { label: 'Domain Match', value: matchData.domain_match_pct, color: 'purple' },
            ].map(m => (
              <div key={m.label} className="card p-5 text-center">
                <div className="text-3xl font-bold text-gray-900 mb-1">{m.value}%</div>
                <p className="text-sm text-gray-500">{m.label}</p>
                <div className="mt-2 bg-gray-200 rounded-full h-2">
                  <div className={`bg-${m.color}-500 h-2 rounded-full`} style={{ width: `${m.value}%` }} />
                </div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {matchData.strengths?.length > 0 && (
              <div className="card p-5">
                <h3 className="text-lg font-semibold text-green-700 mb-3">✓ Strengths</h3>
                <ul className="space-y-2">
                  {matchData.strengths.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <span className="text-green-500 mt-0.5">•</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {matchData.missing_skills?.length > 0 && (
              <div className="card p-5">
                <h3 className="text-lg font-semibold text-red-700 mb-3">✗ Missing Skills</h3>
                <ul className="space-y-2">
                  {matchData.missing_skills.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <span className="text-red-500 mt-0.5">•</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {matchData.potential_concerns?.length > 0 && (
              <div className="card p-5">
                <h3 className="text-lg font-semibold text-amber-700 mb-3">⚠ Concerns</h3>
                <ul className="space-y-2">
                  {matchData.potential_concerns.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <span className="text-amber-500 mt-0.5">•</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {matchData.recommended_probe_areas?.length > 0 && (
              <div className="card p-5">
                <h3 className="text-lg font-semibold text-blue-700 mb-3">🔍 Probe Areas</h3>
                <ul className="space-y-2">
                  {matchData.recommended_probe_areas.map((s, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                      <span className="text-blue-500 mt-0.5">•</span>
                      {s}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex gap-3">
            <button onClick={startInterview} className="btn-primary">
              Start Live Interview →
            </button>
            <button onClick={() => navigate('/questions', { state: { jdText: jds.find(j => j.id === selectedJd)?.raw_text, resumeText: resumes.find(r => r.id === selectedResume)?.raw_text } })} className="btn-secondary">
              Generate Questions
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
