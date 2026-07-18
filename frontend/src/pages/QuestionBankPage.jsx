import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { jd, resume, questions as questionsApi, session as sessionApi } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';
import { HelpCircle, FileText, Search, Brain, ChevronDown, Copy, Play, Plus } from 'lucide-react';

const TABS = [
  { key: 'technical_deep_dive', label: 'Technical Deep Dive', icon: Search },
  { key: 'resume_validation', label: 'Resume Validation', icon: FileText },
  { key: 'bluff_detection', label: 'Bluff Detection', icon: Brain },
  { key: 'behavioral', label: 'Behavioral', icon: HelpCircle },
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
      const res = await sessionApi.start(selectedJd, selectedResume);
      navigate(`/interview/${res.data.session_id}`, { state: { keywords: allKeywords, questions: questionData } });
    } catch (e) { alert('Failed'); }
  };

  const downloadCheatSheet = async () => {
    if (!selectedJd || !selectedResume) return alert('Select JD and resume');
    window.open(`/api/v1/questions/${selectedJd}/${selectedResume}/cheatsheet?difficulty=${difficulty}`, '_blank');
    toast('Cheat sheet downloading...', 'success');
  };

  const ActiveIcon = TABS.find(t => t.key === activeTab)?.icon || HelpCircle;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="page-title">Question Bank</h1>
          <p className="page-subtitle">AI-generated interview questions with keywords and expected answers</p>
        </div>
        {questionData && !loading && (
          <select value={difficulty} onChange={e => setDifficulty(e.target.value)} className="select-field w-36">
            <option value="junior">Junior</option>
            <option value="mid">Mid-Level</option>
            <option value="senior">Senior</option>
          </select>
        )}
      </div>

      {!questionData && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="card p-5">
              <label className="input-label">Select JD</label>
              <select value={selectedJd} onChange={e => setSelectedJd(e.target.value)} className="select-field">
                <option value="">Choose...</option>
                {jds.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
              </select>
            </div>
            <div className="card p-5">
              <label className="input-label">Select Resume</label>
              <select value={selectedResume} onChange={e => setSelectedResume(e.target.value)} className="select-field">
                <option value="">Choose...</option>
                {resumes.map(r => <option key={r.id} value={r.id}>{r.candidate_name}</option>)}
              </select>
            </div>
          </div>
          <button onClick={handleGenerateFromSelection} disabled={loading || !selectedJd || !selectedResume} className="btn-primary">
            {loading ? 'Generating...' : `Generate ${difficulty === 'junior' ? 'Junior' : difficulty === 'mid' ? 'Mid-Level' : 'Senior'} Questions`}
          </button>
        </>
      )}

      {loading && (
        <div className="text-center py-12">
          <div className="animate-spin h-6 w-6 border-2 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
          <p className="text-sm text-surface-500">Generating questions...</p>
        </div>
      )}

      {questionData && !loading && (
        <div className="space-y-4 animate-slide-up">
          <div className="card p-5 bg-brand-50/50 border-brand-100">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <Search size={16} className="text-brand-600" />
                  <h3 className="text-sm font-semibold text-brand-800">Keyword Tracker</h3>
                </div>
                <p className="text-xs text-brand-600">{allKeywords.length} keywords to listen for</p>
              </div>
              <div className="flex gap-2">
                <button onClick={downloadCheatSheet} className="btn-ghost text-sm">
                  <FileText size={14} />
                  PDF
                </button>
                <button onClick={() => navigator.clipboard.writeText(allKeywords.join(', '))} className="btn-ghost text-sm">
                  <Copy size={14} />
                  Copy
                </button>
                <button onClick={startWithKeywords} className="btn-primary text-sm">
                  <Play size={14} />
                  Start Interview
                </button>
              </div>
            </div>
            {allKeywords.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-3">
                {allKeywords.map((kw, i) => (
                  <span key={i} className="badge-info text-[11px]">{kw}</span>
                ))}
              </div>
            )}
          </div>

          <div className="tab-bar">
            {TABS.map(tab => {
              const TabIcon = tab.icon;
              return (
                <button key={tab.key} onClick={() => setActiveTab(tab.key)}
                  className={activeTab === tab.key ? 'tab-active flex items-center gap-1.5' : 'tab flex items-center gap-1.5'}>
                  <TabIcon size={14} />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="card p-6">
            {(questionData[activeTab] || []).length === 0 ? (
              <p className="text-sm text-surface-400 text-center py-8">No questions in this category</p>
            ) : (
              <div className="space-y-3">
                {(questionData[activeTab] || []).map((q, i) => {
                  const qq = typeof q === 'object' ? q : { question: q, keywords: [], expected_answer: '' };
                  return (
                    <div key={i} className="p-4 bg-surface-50 rounded-lg border border-surface-200">
                      <div className="flex items-start gap-3">
                        <span className="w-7 h-7 bg-brand-100 text-brand-700 rounded-full flex items-center justify-center text-sm font-semibold flex-shrink-0">{i + 1}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-surface-900">{qq.question}</p>
                          {qq.keywords?.length > 0 && (
                            <div className="flex flex-wrap gap-1 mt-2">
                              {qq.keywords.map((kw, j) => (
                                <span key={j} className="badge-success text-[11px]">{kw}</span>
                              ))}
                            </div>
                          )}
                          {qq.expected_answer && (
                            <div className="mt-2 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                              <p className="text-xs font-semibold text-blue-700 mb-1 flex items-center gap-1.5">
                                <span className="w-1.5 h-1.5 bg-blue-500 rounded-full" />
                                Ideal Answer
                              </p>
                              <p className="text-sm text-blue-900 leading-relaxed">{qq.expected_answer}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card p-5">
            <div className="flex items-center gap-2 mb-4">
              <Plus size={16} className="text-surface-500" />
              <h3 className="text-sm font-semibold text-surface-900">Add Custom Question</h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select value={customQ.category} onChange={e => setCustomQ({...customQ, category: e.target.value})} className="select-field">
                {TABS.map(t => <option key={t.key} value={t.key}>{t.label}</option>)}
              </select>
              <input value={customQ.question} onChange={e => setCustomQ({...customQ, question: e.target.value})} className="input-field md:col-span-2" placeholder="Question text" />
              <input value={customQ.keywords} onChange={e => setCustomQ({...customQ, keywords: e.target.value})} className="input-field" placeholder="Keywords (comma separated)" />
              <textarea value={customQ.expected_answer} onChange={e => setCustomQ({...customQ, expected_answer: e.target.value})} className="input-field md:col-span-3" placeholder="Expected answer" rows={2} />
              <button onClick={addCustom} className="btn-primary">Add Question</button>
            </div>
          </div>

          <button onClick={() => setQuestionData(null)} className="btn-ghost text-sm">
            Change Selection
          </button>
        </div>
      )}
    </div>
  );
}
