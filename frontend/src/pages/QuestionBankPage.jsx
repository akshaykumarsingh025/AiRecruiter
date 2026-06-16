import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { jd, resume, questions as questionsApi } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';

const TABS = [
  { key: 'technical_deep_dive', label: 'Technical Deep Dive', icon: '🔬' },
  { key: 'resume_validation', label: 'Resume Validation', icon: '📋' },
  { key: 'bluff_detection', label: 'Bluff Detection', icon: '🔍' },
  { key: 'behavioral', label: 'Behavioral', icon: '🧠' },
];

export default function QuestionBankPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [jds, setJds] = useState([]);
  const [resumes, setResumes] = useState([]);
  const [selectedJd, setSelectedJd] = useState('');
  const [selectedResume, setSelectedResume] = useState('');
  const [questionData, setQuestionData] = useState(null);
  const [activeTab, setActiveTab] = useState('technical_deep_dive');
  const [loading, setLoading] = useState(false);
  const [difficulty, setDifficulty] = useState('mid');
  const [allKeywords, setAllKeywords] = useState([]);
  const [customQ, setCustomQ] = useState({ category: 'technical_deep_dive', question: '', keywords: '', expected_answer: '' });

  useEffect(() => {
    Promise.all([jd.list().then(r => setJds(r.data)), resume.list().then(r => setResumes(r.data))]).catch(() => {});
  }, []);

  useEffect(() => {
    if (location.state?.jdText && location.state?.resumeText) handleGenerate(location.state.jdText, location.state.resumeText);
  }, [location.state]);

  useEffect(() => {
    if (questionData) {
      const kws = [];
      Object.values(questionData).forEach(cat => { if (Array.isArray(cat)) cat.forEach(q => { if (q.keywords) kws.push(...q.keywords); }); });
      setAllKeywords([...new Set(kws)]);
    }
  }, [questionData]);

  const handleGenerate = async (jdText, resumeText) => {
    setLoading(true);
    try {
      const res = await questionsApi.generate(jdText || '', resumeText || '');
      setQuestionData(res.data);
      toast('Questions generated!', 'success');
    } catch (e) { toast('Failed to generate', 'error'); }
    finally { setLoading(false); }
  };

  const handleGenerateFromSelection = async () => {
    if (!selectedJd || !selectedResume) return alert('Select JD and resume');
    const j = jds.find(x => x.id === selectedJd);
    const r = resumes.find(x => x.id === selectedResume);
    await handleGenerate(j?.raw_text || '', r?.raw_text || '');
  };

  const addCustom = async () => {
    if (!customQ.question.trim() || !selectedJd) return alert('Need question and JD');
    try {
      await axios.post('/api/v1/questions/custom', {
        jd_id: selectedJd, category: customQ.category,
        question: customQ.question,
        keywords: customQ.keywords.split(',').map(k => k.trim()).filter(Boolean),
        expected_answer: customQ.expected_answer
      });
      toast('Custom question added!', 'success');
      setCustomQ({ category: 'technical_deep_dive', question: '', keywords: '', expected_answer: '' });
    } catch (e) { toast('Failed', 'error'); }
  };

  const startWithKeywords = async () => {
    if (!selectedJd || !selectedResume) return alert('Select JD and resume');
    try {
      const { session: sessionApi } = await import('../utils/api');
      const res = await sessionApi.start(selectedJd, selectedResume);
      navigate(`/interview/${res.data.session_id}`, { state: { keywords: allKeywords } });
    } catch (e) { alert('Failed'); }
  };

  const downloadCheatSheet = async () => {
    if (!selectedJd || !selectedResume) return alert('Select JD and resume');
    window.open(`/api/v1/questions/${selectedJd}/${selectedResume}/cheatsheet?difficulty=${difficulty}`, '_blank');
    toast('Cheat sheet downloading...', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">❓ Question Bank</h1>
          <p className="text-gray-500 text-sm">With keywords, expected answers, and difficulty selector</p>
        </div>
        <select value={difficulty} onChange={e => setDifficulty(e.target.value)} className="input-field w-40">
          <option value="junior">🌱 Junior</option>
          <option value="mid">🌿 Mid-Level</option>
          <option value="senior">🌳 Senior</option>
        </select>
      </div>

      {!questionData && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card p-5">
              <label className="label">Select JD</label>
              <select value={selectedJd} onChange={e => setSelectedJd(e.target.value)} className="input-field">
                <option value="">Choose...</option>
                {jds.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
              </select>
            </div>
            <div className="card p-5">
              <label className="label">Select Resume</label>
              <select value={selectedResume} onChange={e => setSelectedResume(e.target.value)} className="input-field">
                <option value="">Choose...</option>
                {resumes.map(r => <option key={r.id} value={r.id}>{r.candidate_name}</option>)}
              </select>
            </div>
          </div>
          <button onClick={handleGenerateFromSelection} disabled={loading || !selectedJd || !selectedResume} className="btn-primary">
            {loading ? 'Generating...' : `Generate ${difficulty === 'junior' ? '🌱' : difficulty === 'mid' ? '🌿' : '🌳'} Questions`}
          </button>
        </>
      )}

      {loading && <div className="text-center py-12"><div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" /><p className="text-gray-500">Generating questions...</p></div>}

      {questionData && !loading && (
        <div className="space-y-4">
          <div className="card p-4 bg-brand-50 border-brand-200">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-brand-800">🎯 Keyword Tracker</h3>
                <p className="text-sm text-brand-600">{allKeywords.length} keywords to listen for</p>
              </div>
              <div className="flex gap-2">
                <button onClick={downloadCheatSheet} className="btn-primary text-sm">📄 Cheat Sheet PDF</button>
                <button onClick={() => navigator.clipboard.writeText(allKeywords.join(', '))} className="btn-secondary text-sm">📋 Copy Keywords</button>
                <button onClick={startWithKeywords} className="btn-primary text-sm">🎙 Start Interview</button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-3">
              {allKeywords.map((kw, i) => <span key={i} className="text-xs bg-white border border-brand-200 text-brand-700 px-2 py-1 rounded-full">{kw}</span>)}
            </div>
          </div>

          <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
            {TABS.map(tab => (
              <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                className={`px-4 py-2 rounded-md text-sm font-medium transition-colors ${activeTab === tab.key ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500'}`}>
                {tab.icon} {tab.label}
              </button>
            ))}
          </div>

          <div className="card p-6">
            {(questionData[activeTab] || []).length === 0 ? <p className="text-gray-400">No questions</p> : (
              <div className="space-y-4">
                {(questionData[activeTab] || []).map((q, i) => {
                  const qq = typeof q === 'object' ? q : { question: q, keywords: [], expected_answer: '' };
                  return (
                    <div key={i} className="p-4 bg-gray-50 rounded-lg border">
                      <div className="flex items-start gap-3">
                        <span className="w-7 h-7 bg-brand-100 text-brand-700 rounded-full flex items-center justify-center text-sm font-bold flex-shrink-0">{i+1}</span>
                        <div className="flex-1">
                          <p className="font-medium">{qq.question}</p>
                          {qq.keywords?.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{qq.keywords.map((kw, j) => <span key={j} className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full font-medium">🎯 {kw}</span>)}</div>}
                          {qq.expected_answer && <div className="mt-2 p-2 bg-blue-50 rounded border border-blue-100"><p className="text-xs text-blue-600">Expected:</p><p className="text-sm text-blue-800">{qq.expected_answer}</p></div>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card p-5">
            <h3 className="font-semibold mb-3">✏️ Add Custom Question</h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select value={customQ.category} onChange={e => setCustomQ({...customQ, category: e.target.value})} className="input-field">
                {TABS.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
              <input value={customQ.question} onChange={e => setCustomQ({...customQ, question: e.target.value})} className="input-field col-span-2" placeholder="Question text" />
              <input value={customQ.keywords} onChange={e => setCustomQ({...customQ, keywords: e.target.value})} className="input-field" placeholder="Keywords (comma separated)" />
              <textarea value={customQ.expected_answer} onChange={e => setCustomQ({...customQ, expected_answer: e.target.value})} className="input-field col-span-3" placeholder="Expected answer" rows={2} />
              <button onClick={addCustom} className="btn-primary col-span-1">Add Question</button>
            </div>
          </div>

          <button onClick={() => setQuestionData(null)} className="btn-secondary">← Change Selection</button>
        </div>
      )}
    </div>
  );
}
