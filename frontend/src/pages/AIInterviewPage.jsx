import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import axios from 'axios';
import {
  Mic, MicOff, Volume2, Square, Play, SkipForward, CheckCircle,
  Brain, Loader2, AlertCircle, ChevronRight, BarChart3,
  MessageSquare, User, Bot, Target, Clock, Sparkles, Star
} from 'lucide-react';
import { aiInterview, tts, jd, resume } from '../utils/api';

const categories = {
  technical_deep_dive: { label: 'Technical', color: 'text-sky-400', bg: 'bg-sky-500/10', border: 'border-sky-500/20', icon: Brain },
  resume_validation: { label: 'Resume', color: 'text-violet-400', bg: 'bg-violet-500/10', border: 'border-violet-500/20', icon: User },
  bluff_detection: { label: 'Bluff Check', color: 'text-amber-400', bg: 'bg-amber-500/10', border: 'border-amber-500/20', icon: AlertCircle },
  behavioral: { label: 'Behavioral', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20', icon: MessageSquare },
};

function CategoryBadge({ cat }) {
  const c = categories[cat] || categories.behavioral;
  const Icon = c.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${c.bg} ${c.color} border ${c.border}`}>
      <Icon size={12} />
      {c.label}
    </span>
  );
}

function WaveformBar({ active }) {
  return (
    <div className="flex items-end gap-0.5 h-8">
      {[1,2,3,4,3,2,1].map((h, i) => (
        <div key={i}
          className={`w-1 rounded-full transition-all duration-300 ${
            active ? 'bg-brand-400 animate-pulse' : 'bg-surface-600'
          }`}
          style={{
            height: `${h * 20}%`,
            animationDelay: active ? `${i * 0.1}s` : '0s',
            animationDuration: active ? '0.8s' : '0s',
          }}
        />
      ))}
    </div>
  );
}

function ScoreRing({ score, size = 56, label }) {
  const r = (size - 8) / 2;
  const circumference = 2 * Math.PI * r;
  const offset = circumference - (score / 10) * circumference;
  return (
    <div className="relative flex flex-col items-center gap-1">
      <svg width={size} height={size} className="transform -rotate-90">
        <circle cx={size/2} cy={size/2} r={r} stroke="currentColor" strokeWidth="3" fill="none" className="text-surface-700" />
        <circle cx={size/2} cy={size/2} r={r} stroke="currentColor" strokeWidth="3" fill="none"
          strokeDasharray={circumference} strokeDashoffset={offset}
          className="text-brand-400 transition-all duration-1000 ease-out"
          strokeLinecap="round"
        />
      </svg>
      <span className="absolute text-sm font-bold text-white" style={{ top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }}>{(score).toFixed(1)}</span>
      {label && <span className="text-[10px] text-surface-400 mt-1">{label}</span>}
    </div>
  );
}

export default function AIInterviewPage() {
  const navigate = useNavigate();
  const { sessionId: paramSessionId } = useParams();

  const [step, setStep] = useState('setup');
  const [jdList, setJdList] = useState([]);
  const [resumeList, setResumeList] = useState([]);
  const [selectedJd, setSelectedJd] = useState('');
  const [selectedResume, setSelectedResume] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [sessionId, setSessionId] = useState(paramSessionId || null);
  const [currentQuestion, setCurrentQuestion] = useState('');
  const [currentCategory, setCurrentCategory] = useState('behavioral');
  const [expectedAnswer, setExpectedAnswer] = useState('');
  const [keywords, setKeywords] = useState([]);
  const [questionNumber, setQuestionNumber] = useState(0);
  const [totalQuestions, setTotalQuestions] = useState(12);
  const [candidateName, setCandidateName] = useState('');
  const [jdTitle, setJdTitle] = useState('');
  const [interviewStatus, setInterviewStatus] = useState('idle');
  const [questionsAsked, setQuestionsAsked] = useState([]);
  const [responses, setResponses] = useState([]);
  const [analyses, setAnalyses] = useState([]);
  const [finalAnalysis, setFinalAnalysis] = useState(null);

  const [isRecording, setIsRecording] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptText, setTranscriptText] = useState('');
  const [responseText, setResponseText] = useState('');
  const [showExpected, setShowExpected] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);

  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const streamRef = useRef(null);
  const audioRef = useRef(new Audio());
  const transcriptTimerRef = useRef(null);

  useEffect(() => {
    if (paramSessionId) {
      loadExistingSession(paramSessionId);
    } else {
      loadSelectOptions();
    }
  }, [paramSessionId]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
      if (transcriptTimerRef.current) clearInterval(transcriptTimerRef.current);
    };
  }, []);

  async function loadSelectOptions() {
    setLoading(true);
    try {
      const [jdResp, resumeResp] = await Promise.all([jd.list(), resume.list()]);
      setJdList(jdResp.data || []);
      setResumeList(resumeResp.data || []);
    } catch (e) {
      setError('Failed to load data');
    }
    setLoading(false);
  }

  async function loadExistingSession(sid) {
    setLoading(true);
    try {
      const resp = await aiInterview.get(sid);
      const d = resp.data;
      setSessionId(sid);
      setCandidateName(d.candidate_name);
      setJdTitle(d.jd_title);
      setInterviewStatus(d.status === 'completed' ? 'completed' : 'in_progress');
      setQuestionsAsked(d.questions_asked || []);
      setResponses(d.responses || []);
      setAnalyses(d.analysis || []);
      setQuestionNumber(d.question_count || 0);
      setTotalQuestions(d.total_questions || 12);
      setFinalAnalysis(d.final_analysis || null);

      if (d.questions_asked && d.questions_asked.length > 0) {
        const last = d.questions_asked[d.questions_asked.length - 1];
        setCurrentQuestion(last.question || '');
        setCurrentCategory(last.category || 'behavioral');
        setExpectedAnswer(last.expected_answer || '');
        setKeywords(last.keywords || []);
      }

      if (d.status === 'completed') {
        setStep('completed');
      } else {
        setStep('interview');
      }
    } catch (e) {
      setError('Failed to load interview session');
    }
    setLoading(false);
  }

  async function startInterview() {
    if (!selectedJd || !selectedResume) {
      setError('Please select both a JD and a Resume');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const resp = await aiInterview.start(selectedJd, selectedResume);
      const d = resp.data;
      setSessionId(d.session_id);
      setCurrentQuestion(d.question);
      setCurrentCategory(d.category);
      setQuestionNumber(d.question_number);
      setTotalQuestions(d.total_questions);
      setCandidateName(d.candidate_name);
      setJdTitle(d.jd_title);
      setQuestionsAsked([{ question: d.question, category: d.category }]);
      setStep('interview');
      setInterviewStatus('in_progress');
      speakQuestion(d.question);
    } catch (e) {
      setError('Failed to start interview');
    }
    setLoading(false);
  }

  async function speakQuestion(text) {
    if (!text) return;
    setIsPlaying(true);
    try {
      const resp = await tts.synthesize(text);
      if (!resp.ok) throw new Error('TTS failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      audioRef.current.src = url;
      audioRef.current.onended = () => {
        setIsPlaying(false);
        URL.revokeObjectURL(url);
      };
      audioRef.current.onerror = () => {
        setIsPlaying(false);
        URL.revokeObjectURL(url);
      };
      audioRef.current.play().catch(() => setIsPlaying(false));
    } catch (e) {
      console.error('TTS error:', e);
      setIsPlaying(false);
    }
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      audioContextRef.current = new AudioContext();
      const source = audioContextRef.current.createMediaStreamSource(stream);
      analyserRef.current = audioContextRef.current.createAnalyser();
      analyserRef.current.fftSize = 256;
      source.connect(analyserRef.current);

      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/ogg';
      const mediaRecorder = new MediaRecorder(stream, { mimeType });
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const mimeType = mediaRecorderRef.current?.mimeType || 'audio/webm';
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        await transcribeAudio(blob);
        if (streamRef.current) {
          streamRef.current.getTracks().forEach(t => t.stop());
          streamRef.current = null;
        }
      };

      mediaRecorder.start();
      setIsRecording(true);

      const updateLevel = () => {
        if (analyserRef.current) {
          const data = new Uint8Array(analyserRef.current.frequencyBinCount);
          analyserRef.current.getByteFrequencyData(data);
          const avg = data.reduce((a, b) => a + b, 0) / data.length;
          setAudioLevel(avg / 255);
        }
      };
      transcriptTimerRef.current = setInterval(updateLevel, 100);
    } catch (e) {
      console.error('Recording error:', e);
      setError('Microphone access denied');
    }
  }

  function stopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
    if (transcriptTimerRef.current) {
      clearInterval(transcriptTimerRef.current);
      transcriptTimerRef.current = null;
    }
    setAudioLevel(0);
  }

  async function transcribeAudio(blob) {
    setIsTranscribing(true);
    try {
      const fd = new FormData();
      const ext = blob.type.includes('ogg') ? 'ogg' : 'webm';
      fd.append('audio', blob, `recording.${ext}`);
      const baseURL = axios.defaults?.baseURL || '/api/v1';
      const resp = await fetch(`${baseURL}/stt/transcribe`, { method: 'POST', body: fd });
      const data = await resp.json();
      setTranscriptText(data.text || '');
      setResponseText(data.text || '');
    } catch (e) {
      console.error('Transcription error:', e);
      setTranscriptText('(Transcription failed)');
    }
    setIsTranscribing(false);
  }

  async function submitResponse() {
    if (!responseText.trim() || !sessionId) return;
    setLoading(true);
    try {
      const resp = await aiInterview.respond(sessionId, responseText);
      const d = resp.data;

      setQuestionsAsked(prev => [...prev, { question: d.next_question, category: d.next_category }]);
      setResponses(prev => [...prev, responseText]);
      setAnalyses(prev => [...prev, d.analysis]);
      setFinalAnalysis(d.final_analysis);

      if (d.status === 'completed') {
        setInterviewStatus('completed');
        setStep('completed');
        setCurrentQuestion('');
      } else {
        setCurrentQuestion(d.next_question);
        setCurrentCategory(d.next_category);
        setExpectedAnswer(d.expected_answer || '');
        setKeywords(d.keywords || []);
        setQuestionNumber(d.question_number);
        setTimeout(() => speakQuestion(d.next_question), 500);
      }

      setResponseText('');
      setTranscriptText('');
    } catch (e) {
      setError('Failed to submit response');
    }
    setLoading(false);
  }

  async function endInterview() {
    if (!sessionId) return;
    setLoading(true);
    try {
      const resp = await aiInterview.end(sessionId);
      setFinalAnalysis(resp.data.final_analysis);
      setInterviewStatus('completed');
      setStep('completed');
    } catch (e) {
      setError('Failed to end interview');
    }
    setLoading(false);
  }

  function retryListening() {
    startRecording();
  }

  if (step === 'setup') {
    return (
      <div className="max-w-4xl mx-auto space-y-8 animate-fade-in">
        <div className="text-center space-y-3 py-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 shadow-lg shadow-brand-500/25 mb-4">
            <Bot size={32} className="text-white" />
          </div>
          <h1 className="page-title">AI-Powered Interview</h1>
          <p className="text-surface-400 max-w-xl mx-auto">
            The AI interviewer will generate questions based on the job description and resume,
            ask them via voice, listen to responses, and analyze answers in real-time.
          </p>
        </div>

        <div className="card p-8 space-y-6">
          <h2 className="section-title flex items-center gap-2">
            <Target size={20} className="text-brand-400" />
            Configure Interview
          </h2>

          <div className="grid grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="input-label">Job Description</label>
              {jdList.length === 0 ? (
                <div className="text-sm text-surface-500 italic p-4 bg-surface-800/30 rounded-xl border border-dashed border-surface-700/30">
                  No JDs available. Upload one first.
                </div>
              ) : (
                <select className="select-field" value={selectedJd} onChange={e => setSelectedJd(e.target.value)}>
                  <option value="">Select JD...</option>
                  {jdList.map(j => <option key={j.id} value={j.id}>{j.title}</option>)}
                </select>
              )}
            </div>
            <div className="space-y-2">
              <label className="input-label">Resume</label>
              {resumeList.length === 0 ? (
                <div className="text-sm text-surface-500 italic p-4 bg-surface-800/30 rounded-xl border border-dashed border-surface-700/30">
                  No resumes available. Upload one first.
                </div>
              ) : (
                <select className="select-field" value={selectedResume} onChange={e => setSelectedResume(e.target.value)}>
                  <option value="">Select Resume...</option>
                  {resumeList.map(r => <option key={r.id} value={r.id}>{r.candidate_name}</option>)}
                </select>
              )}
            </div>
          </div>

          <div className="bg-gradient-to-r from-brand-500/5 to-violet-500/5 rounded-xl p-4 border border-brand-500/10">
            <div className="flex items-start gap-3">
              <Sparkles size={18} className="text-brand-400 mt-0.5 shrink-0" />
              <div className="text-sm text-surface-300">
                <span className="text-white font-medium">How it works:</span> The AI will ask up to <strong>12 questions</strong> across technical, resume validation, bluff detection, and behavioral categories. Each response is analyzed in real-time for quality, depth, and indicators of embellishment.
              </div>
            </div>
          </div>

          {error && (
            <div className="flex items-center gap-2 text-sm text-red-400 bg-red-500/10 rounded-xl px-4 py-3 border border-red-500/20">
              <AlertCircle size={16} /> {error}
            </div>
          )}

          <button className="btn-primary w-full py-3 text-base" onClick={startInterview} disabled={loading || !selectedJd || !selectedResume}>
            {loading ? <><Loader2 size={18} className="animate-spin" /> Starting...</> : <><Play size={18} /> Start AI Interview</>}
          </button>
        </div>
      </div>
    );
  }

  if (step === 'completed' && finalAnalysis) {
    const fa = finalAnalysis;
    const score = fa.overall_score || 0;
    const rec = fa.recommendation || 'N/A';
    const recColor = rec.includes('Strongly') ? 'text-emerald-400' : rec === 'Recommend' ? 'text-sky-400' : rec === 'Borderline' ? 'text-amber-400' : 'text-red-400';
    const recBg = rec.includes('Strongly') ? 'bg-emerald-500/10 border-emerald-500/20' : rec === 'Recommend' ? 'bg-sky-500/10 border-sky-500/20' : rec === 'Borderline' ? 'bg-amber-500/10 border-amber-500/20' : 'bg-red-500/10 border-red-500/20';

    return (
      <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
        <div className="card p-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="page-title">Interview Complete</h1>
              <p className="text-surface-400 mt-1">{candidateName} &mdash; {jdTitle}</p>
            </div>
            <div className={`px-4 py-2 rounded-xl border ${recBg}`}>
              <span className={`text-sm font-bold ${recColor}`}>{rec}</span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4 mb-6">
            <div className="bg-surface-800/40 rounded-xl p-4 text-center border border-surface-700/30">
              <div className="text-2xl font-bold text-white">{fa.overall_score || 0}</div>
              <div className="text-xs text-surface-400 mt-1">Overall Score</div>
            </div>
            <div className="bg-surface-800/40 rounded-xl p-4 text-center border border-surface-700/30">
              <div className="text-2xl font-bold text-white">{fa.confidence || 0}</div>
              <div className="text-xs text-surface-400 mt-1">Confidence</div>
            </div>
            <div className="bg-surface-800/40 rounded-xl p-4 text-center border border-surface-700/30">
              <div className="text-2xl font-bold text-white">{questionsAsked.length}</div>
              <div className="text-xs text-surface-400 mt-1">Questions</div>
            </div>
            <div className="bg-surface-800/40 rounded-xl p-4 text-center border border-surface-700/30">
              <div className="text-2xl font-bold text-white">{responses.length}</div>
              <div className="text-xs text-surface-400 mt-1">Responses</div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="bg-surface-800/30 rounded-xl p-4 border border-surface-700/30">
              <h3 className="text-sm font-semibold text-white mb-2">Final Assessment</h3>
              <p className="text-sm text-surface-300 leading-relaxed">{fa.final_assessment || 'No assessment available.'}</p>
            </div>

            {fa.strengths?.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-emerald-400 mb-2 flex items-center gap-2"><Star size={14} /> Strengths</h3>
                <div className="flex flex-wrap gap-2">
                  {fa.strengths.map((s, i) => (
                    <span key={i} className="px-3 py-1.5 bg-emerald-500/10 text-emerald-300 text-xs rounded-lg border border-emerald-500/20">{s}</span>
                  ))}
                </div>
              </div>
            )}

            {fa.areas_for_improvement?.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-amber-400 mb-2">Areas for Improvement</h3>
                <div className="flex flex-wrap gap-2">
                  {fa.areas_for_improvement.map((a, i) => (
                    <span key={i} className="px-3 py-1.5 bg-amber-500/10 text-amber-300 text-xs rounded-lg border border-amber-500/20">{a}</span>
                  ))}
                </div>
              </div>
            )}

            {fa.key_observations?.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-surface-300 mb-2">Key Observations</h3>
                <ul className="space-y-1.5">
                  {fa.key_observations.map((o, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-surface-400">
                      <ChevronRight size={14} className="text-brand-400 mt-0.5 shrink-0" />
                      {o}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div className="flex gap-3 mt-6 pt-6 border-t border-surface-700/50">
            <button className="btn-secondary" onClick={() => navigate('/pipeline')}>
              View Pipeline
            </button>
            <button className="btn-primary" onClick={() => navigate('/ai-interview')}>
              <Play size={16} /> New Interview
            </button>
          </div>
        </div>
      </div>
    );
  }

  const analysis = analyses[analyses.length - 1] || null;

  return (
    <div className="h-full flex flex-col animate-fade-in">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="page-title">AI Interview</h1>
          <p className="text-surface-400 text-sm mt-1">{candidateName} &mdash; {jdTitle}</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-surface-400">
            <Clock size={14} />
            Question {questionNumber}/{totalQuestions}
          </div>
          <button className="btn-danger" onClick={endInterview} disabled={loading}>
            <Square size={14} /> End Interview
          </button>
        </div>
      </div>

      <div className="flex-1 grid grid-cols-5 gap-6 min-h-0">
        <div className="col-span-3 space-y-4 overflow-y-auto pr-2 scrollbar-hide">
          <div className="card p-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-brand-500 to-violet-600 flex items-center justify-center shrink-0 shadow-lg shadow-brand-500/20">
                <Bot size={24} className="text-white" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-sm font-semibold text-white">AI Interviewer</span>
                  <CategoryBadge cat={currentCategory} />
                </div>
                <p className="text-lg font-medium text-white leading-relaxed">{currentQuestion}</p>
                {keywords.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {keywords.map((kw, i) => (
                      <span key={i} className="text-[11px] px-2 py-0.5 bg-surface-700/40 text-surface-300 rounded-md border border-surface-600/30">{kw}</span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-2 mt-3">
                  <button className="btn-ghost text-xs" onClick={() => speakQuestion(currentQuestion)} disabled={isPlaying}>
                    <Volume2 size={14} className={isPlaying ? 'text-brand-400 animate-pulse' : ''} />
                    {isPlaying ? 'Playing...' : 'Replay'}
                  </button>
                  <button className="btn-ghost text-xs" onClick={() => setShowExpected(!showExpected)}>
                    {showExpected ? 'Hide' : 'Show'} Expected Answer
                  </button>
                </div>
                {showExpected && expectedAnswer && (
                  <div className="mt-3 p-3 bg-brand-500/5 rounded-xl border border-brand-500/10">
                    <p className="text-xs text-surface-400 font-medium mb-1">Expected Answer:</p>
                    <p className="text-sm text-surface-300">{expectedAnswer}</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {analysis && (
            <div className="card p-5 animate-slide-up space-y-3">
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <BarChart3 size={16} className="text-brand-400" />
                Response Analysis
              </h3>
              <div className="flex gap-4">
                <ScoreRing score={analysis.quality_score || 0} size={52} label="Quality" />
                <ScoreRing score={analysis.relevance_score || 0} size={52} label="Relevance" />
                <ScoreRing score={analysis.depth_score || 0} size={52} label="Depth" />
              </div>
              <p className="text-sm text-surface-300">{analysis.overall_assessment}</p>
              {(analysis.strengths?.length > 0 || analysis.weaknesses?.length > 0) && (
                <div className="grid grid-cols-2 gap-3">
                  {analysis.strengths?.length > 0 && (
                    <div>
                      <p className="text-xs text-emerald-400 font-medium mb-1.5">Strengths</p>
                      <ul className="space-y-1">
                        {analysis.strengths.map((s, i) => (
                          <li key={i} className="text-xs text-surface-300 flex items-start gap-1.5">
                            <span className="text-emerald-400 mt-0.5">&#9679;</span> {s}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {analysis.weaknesses?.length > 0 && (
                    <div>
                      <p className="text-xs text-amber-400 font-medium mb-1.5">Weaknesses</p>
                      <ul className="space-y-1">
                        {analysis.weaknesses.map((w, i) => (
                          <li key={i} className="text-xs text-surface-300 flex items-start gap-1.5">
                            <span className="text-amber-400 mt-0.5">&#9679;</span> {w}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
              {analysis.bluff_indicators?.length > 0 && (
                <div className="bg-red-500/5 rounded-lg p-3 border border-red-500/10">
                  <p className="text-xs text-red-400 font-medium mb-1">Potential Bluff Indicators</p>
                  {analysis.bluff_indicators.map((b, i) => (
                    <p key={i} className="text-xs text-red-300/80 flex items-start gap-1.5 mt-1">
                      <AlertCircle size={12} className="text-red-400 mt-0.5 shrink-0" />
                      {b}
                    </p>
                  ))}
                </div>
              )}
              {analysis.probe_further?.length > 0 && (
                <div>
                  <p className="text-xs text-surface-400 font-medium mb-1">Suggested Follow-ups</p>
                  <div className="flex flex-wrap gap-1.5">
                    {analysis.probe_further.map((p, i) => (
                      <span key={i} className="text-xs px-2 py-1 bg-brand-500/10 text-brand-300 rounded-lg border border-brand-500/10">{p}</span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="col-span-2 space-y-4">
          <div className="card p-5">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2 mb-3">
              <Mic size={16} className="text-brand-400" />
              Your Response
            </h3>

            <div className="flex items-center justify-center h-24 bg-surface-800/40 rounded-xl border border-surface-700/30 mb-3">
              {isRecording ? (
                <div className="text-center">
                  <div className="flex items-center justify-center gap-1 mb-2">
                    <WaveformBar active={true} />
                  </div>
                  <p className="text-xs text-surface-400">Listening... Speak clearly</p>
                  <div className="mt-2 w-32 h-1 bg-surface-700/50 rounded-full overflow-hidden mx-auto">
                    <div className="h-full bg-gradient-to-r from-brand-500 to-violet-500 rounded-full transition-all duration-100" style={{ width: `${audioLevel * 100}%` }} />
                  </div>
                </div>
              ) : isTranscribing ? (
                <div className="text-center">
                  <Loader2 size={24} className="animate-spin text-brand-400 mx-auto mb-1" />
                  <p className="text-xs text-surface-400">Transcribing...</p>
                </div>
              ) : (
                <div className="text-center">
                  <Mic size={28} className="text-surface-500 mx-auto mb-1" />
                  <p className="text-xs text-surface-500">Click record to answer</p>
                </div>
              )}
            </div>

            <div className="flex gap-2 mb-3">
              {!isRecording ? (
                <button className="btn-primary flex-1" onClick={startRecording} disabled={isTranscribing}>
                  <Mic size={16} /> Start Recording
                </button>
              ) : (
                <button className="btn-danger flex-1" onClick={stopRecording}>
                  <Square size={16} /> Stop Recording
                </button>
              )}
              {transcriptText && !isRecording && (
                <button className="btn-ghost" onClick={retryListening} title="Record again">
                  <MicOff size={16} />
                </button>
              )}
            </div>

            <textarea
              className="textarea-field text-sm"
              rows={4}
              placeholder="Or type your response here..."
              value={responseText}
              onChange={e => setResponseText(e.target.value)}
            />

            <button className="btn-primary w-full mt-2" onClick={submitResponse} disabled={loading || !responseText.trim() || isRecording}>
              {loading ? <><Loader2 size={16} className="animate-spin" /> Analyzing...</>
                : <><CheckCircle size={16} /> Submit Response &amp; Continue</>}
            </button>
          </div>

          <div className="card p-4">
            <h3 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-3">Progress</h3>
            <div className="space-y-2.5">
              {Object.entries(categories).map(([key, cat]) => {
                const Icon = cat.icon;
                const count = questionsAsked.filter(q => q.category === key).length;
                return (
                  <div key={key} className="flex items-center gap-2.5">
                    <Icon size={14} className={cat.color} />
                    <span className={`text-xs flex-1 ${cat.color}`}>{cat.label}</span>
                    <div className="w-16 h-1.5 bg-surface-700/50 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full transition-all duration-500 ${cat.bg.replace('/10', '/50')}`} style={{ width: `${Math.min(100, (count / 3) * 100)}%` }} />
                    </div>
                    <span className="text-xs text-surface-500 w-4 text-right">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {analyses.length > 0 && (
            <div className="card p-4">
              <h3 className="text-xs font-semibold text-surface-400 uppercase tracking-wider mb-2">Average Scores</h3>
              <div className="space-y-1.5">
                {['quality_score', 'relevance_score', 'depth_score'].map(key => {
                  const valid = analyses.filter(a => a[key] != null);
                  const avg = valid.length > 0 ? valid.reduce((s, a) => s + a[key], 0) / valid.length : 0;
                  return (
                    <div key={key} className="flex items-center gap-2 text-xs">
                      <span className="text-surface-400 w-24 capitalize">{key.replace('_', ' ')}</span>
                      <div className="flex-1 h-1.5 bg-surface-700/50 rounded-full overflow-hidden">
                        <div className="h-full bg-brand-500 rounded-full transition-all duration-500" style={{ width: `${(avg / 10) * 100}%` }} />
                      </div>
                      <span className="text-surface-300 w-6 text-right font-medium">{avg.toFixed(1)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="fixed bottom-6 right-6 flex items-center gap-2 bg-red-500/10 text-red-400 px-4 py-3 rounded-xl border border-red-500/20 shadow-xl backdrop-blur-xl animate-slide-up z-50">
          <AlertCircle size={16} /> {error}
          <button className="ml-2 text-red-300 hover:text-white" onClick={() => setError('')}>&times;</button>
        </div>
      )}
    </div>
  );
}
