import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import axios from 'axios';
import { session as sessionApi, questions as questionsApi, jd, resume } from '../utils/api';
import { Mic, Monitor, Keyboard, StopCircle, Clock, MessageSquare, HelpCircle, ArrowRight, Radio, Loader2, Plus, Trash2 } from 'lucide-react';

export default function LiveInterviewPage() {
  const { sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initialKeywords = location.state?.keywords || [];
  const initialQuestions = location.state?.questions || null;

  const [transcript, setTranscript] = useState('');
  const [newChunk, setNewChunk] = useState('');
  const [isCapturing, setIsCapturing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [activeTab, setActiveTab] = useState('transcript');
  const [showCaptureDialog, setShowCaptureDialog] = useState(false);
  const [keywords, setKeywords] = useState(initialKeywords);
  const [matchedKeywords, setMatchedKeywords] = useState(new Set());
  const [interviewMode, setInterviewMode] = useState(null);
  const [questions, setQuestions] = useState(initialQuestions);
  const [activeQuestionIdx, setActiveQuestionIdx] = useState(null);
  const [transcribing, setTranscribing] = useState(false);
  const [personalQuestions, setPersonalQuestions] = useState([]);
  const [newPersonalQ, setNewPersonalQ] = useState('');

  const transcriptEndRef = useRef(null);
  const timerRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const mediaChunksRef = useRef([]);

  useEffect(() => {
    sessionApi.get(sessionId).then(r => {
      setTranscript(r.data.transcript || '');
      if (!initialQuestions && r.data.jd_id && r.data.resume_id) {
        loadQuestions(r.data.jd_id, r.data.resume_id);
      }
    }).catch(() => alert('Session not found'));
  }, [sessionId]);

  const loadQuestions = async (jdId, resumeId) => {
    try {
      const [jdRes, allResumes] = await Promise.all([jd.get(jdId), resume.list()]);
      const resumeRes = (allResumes.data || []).find(x => x.id === resumeId);
      const jt = jdRes.data?.raw_text || '';
      const rt = resumeRes?.raw_text || '';
      if (jt) {
        const qRes = await questionsApi.generate(jt, rt);
        setQuestions(qRes.data);
      }
    } catch (e) { console.error('Failed to load questions', e); }
  };

  useEffect(() => {
    if (questions) {
      const kws = [];
      Object.values(questions).forEach(cat => { if (Array.isArray(cat)) cat.forEach(q => { if (q.keywords) kws.push(...q.keywords); }); });
      setKeywords(prev => prev.length ? prev : [...new Set(kws)]);
    }
  }, [questions]);

  useEffect(() => { transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [transcript]);

  useEffect(() => {
    if (isCapturing) timerRef.current = setInterval(() => setElapsed(prev => prev + 1), 1000);
    else clearInterval(timerRef.current);
    return () => clearInterval(timerRef.current);
  }, [isCapturing]);

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const transcribeFullAudio = async (blob) => {
    setTranscribing(true);
    try {
      const formData = new FormData();
      formData.append('audio', blob, `recording-${Date.now()}.webm`);
      const baseURL = axios.defaults?.baseURL || '/api/v1';
      const res = await fetch(`${baseURL}/stt/transcribe`, { method: 'POST', body: formData });
      const data = await res.json();
      if (data.text && data.text.trim()) {
        await sessionApi.addTranscript(sessionId, data.text);
        setTranscript(prev => (prev + '\n\n' + data.text).trim());
      }
    } catch (e) { console.error('Transcription failed:', e); }
    finally { setTranscribing(false); }
  };

  const stopAndTranscribe = useCallback(async () => {
    if (recorderRef.current?.state === 'recording') {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setIsCapturing(false);
    setInterviewMode(null);

    await new Promise(resolve => setTimeout(resolve, 500));

    if (mediaChunksRef.current.length > 0) {
      const mimeType = recorderRef.current?.mimeType || 'audio/webm';
      const blob = new Blob(mediaChunksRef.current, { type: mimeType });
      await transcribeFullAudio(blob);
    }
  }, [sessionId]);

  const startMicCapture = async () => {
    try {
      setShowCaptureDialog(false);
      setInterviewMode('mic');
      mediaChunksRef.current = [];

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      setIsCapturing(true);

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '';
      const options = mimeType ? { mimeType } : {};

      const recorder = new MediaRecorder(stream, options);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          mediaChunksRef.current.push(e.data);
        }
      };

      recorder.onerror = () => { console.error('MediaRecorder error'); stopAndTranscribe(); };
      recorder.start();
    } catch (err) {
      console.error('Mic error:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') alert('Microphone access denied.');
      else if (err.name === 'NotFoundError') alert('No microphone found.');
      else alert('Could not start microphone: ' + err.message);
    }
  };

  const startDisplayCapture = async (preferTab) => {
    try {
      setShowCaptureDialog(false);
      setInterviewMode('display');
      mediaChunksRef.current = [];

      const displayOptions = preferTab
        ? { video: { displaySurface: 'browser' }, audio: { suppressLocalAudioPlayback: false } }
        : { video: true, audio: true };

      const stream = await navigator.mediaDevices.getDisplayMedia(displayOptions);
      streamRef.current = stream;

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach(t => t.stop());
        return;
      }

      setIsCapturing(true);
      const audioOnlyStream = new MediaStream(audioTracks);

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const options = mimeType ? { mimeType } : {};

      const recorder = new MediaRecorder(audioOnlyStream, options);
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) mediaChunksRef.current.push(e.data);
      };

      recorder.onerror = () => { console.error('MediaRecorder error'); stopAndTranscribe(); };
      recorder.start();

      stream.getVideoTracks()[0].onended = () => stopAndTranscribe();
    } catch (err) {
      console.error('Display media error:', err);
      if (err.name !== 'AbortError') alert(err.name === 'NotAllowedError' ? 'Share was denied.' : 'Could not start capture: ' + err.message);
    }
  };

  const addManualChunk = async () => {
    if (!newChunk.trim()) return;
    try {
      await sessionApi.addTranscript(sessionId, newChunk);
      setTranscript(prev => (prev + '\n\n' + newChunk).trim());
      const matched = [];
      keywords.forEach(kw => {
        if (newChunk.toLowerCase().includes(kw.toLowerCase())) matched.push(kw);
      });
      if (matched.length > 0) {
        setMatchedKeywords(prev => {
          const next = new Set(prev);
          matched.forEach(kw => next.add(kw));
          return next;
        });
      }
      setNewChunk('');
    } catch (e) { console.error('Failed to add transcript:', e); }
  };

  const endSession = async () => {
    if (isCapturing) {
      await stopAndTranscribe();
    }
    try {
      await sessionApi.end(sessionId);
      navigate(`/scoring/${sessionId}`);
    } catch (e) {
      alert('Failed to end session');
    }
  };

  const allQuestions = questions ? Object.entries(questions).flatMap(([cat, qs]) =>
    (Array.isArray(qs) ? qs : []).map(q => ({ ...(typeof q === 'object' ? q : { question: q }), category: cat }))
  ) : [];

  const keywordProgress = keywords.length > 0 ? Math.round((matchedKeywords.size / keywords.length) * 100) : 0;
  const transcriptLines = transcript ? transcript.split('\n\n').filter(Boolean) : [];

  return (
    <div className="h-full flex flex-col space-y-4 animate-fade-in">
      {showCaptureDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full mx-4 shadow-modal animate-scale-in">
            <h2 className="text-lg font-semibold text-surface-900 mb-1">Capture Interview Audio</h2>
            <p className="text-sm text-surface-500 mb-5">Choose how to capture the candidate's responses.</p>
            <div className="space-y-2.5 mb-5">
              <button onClick={startMicCapture} className="w-full p-4 text-left border border-surface-200 rounded-xl hover:border-brand-300 hover:bg-brand-50/50 transition-all">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-50 rounded-lg flex items-center justify-center"><Mic size={20} className="text-emerald-600" /></div>
                  <div>
                    <p className="text-sm font-semibold text-surface-900">Microphone</p>
                    <p className="text-xs text-surface-500">Best for in-person or phone interviews.</p>
                  </div>
                </div>
              </button>
              <button onClick={() => startDisplayCapture(true)} className="w-full p-4 text-left border border-surface-200 rounded-xl hover:border-brand-300 hover:bg-brand-50/50 transition-all">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-blue-50 rounded-lg flex items-center justify-center"><Monitor size={20} className="text-blue-600" /></div>
                  <div>
                    <p className="text-sm font-semibold text-surface-900">Share Browser Tab</p>
                    <p className="text-xs text-surface-500">For Google Meet, Zoom web, Teams web.</p>
                  </div>
                </div>
              </button>
              <button onClick={() => startDisplayCapture(false)} className="w-full p-4 text-left border border-surface-200 rounded-xl hover:border-surface-400 hover:bg-surface-50 transition-all">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-surface-100 rounded-lg flex items-center justify-center"><Monitor size={20} className="text-surface-600" /></div>
                  <div>
                    <p className="text-sm font-semibold text-surface-900">Share Entire Screen</p>
                    <p className="text-xs text-surface-500">For Zoom/Teams desktop app.</p>
                  </div>
                </div>
              </button>
              <button onClick={() => { setShowCaptureDialog(false); setActiveTab('input'); setInterviewMode('manual'); }} className="w-full p-4 text-left border border-surface-200 rounded-xl hover:border-surface-400 hover:bg-surface-50 transition-all">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-surface-100 rounded-lg flex items-center justify-center"><Keyboard size={20} className="text-surface-600" /></div>
                  <div>
                    <p className="text-sm font-semibold text-surface-900">Type Manually</p>
                    <p className="text-xs text-surface-500">Skip audio. Type or paste responses.</p>
                  </div>
                </div>
              </button>
            </div>
            <button onClick={() => setShowCaptureDialog(false)} className="w-full btn-secondary justify-center">Cancel</button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-surface-900">Live Interview</h1>
          <p className="text-xs text-surface-500 mt-0.5">
            Session: {sessionId.slice(0, 8)}...
            {interviewMode && (
              <span className="ml-2 inline-flex items-center gap-1 text-surface-600">
                <Radio size={12} />
                {interviewMode === 'mic' ? 'Microphone' : interviewMode === 'display' ? 'Screen Capture' : 'Manual Input'}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 px-3 py-1.5 bg-surface-100 rounded-lg">
            <Clock size={14} className="text-surface-500" />
            <span className="text-base font-mono font-semibold text-surface-900">{formatTime(elapsed)}</span>
          </div>
          {isCapturing ? (
            <button onClick={stopAndTranscribe} className="btn-danger text-sm">
              <StopCircle size={16} />
              Stop Recording
            </button>
          ) : (
            <button onClick={() => setShowCaptureDialog(true)} className="btn-primary text-sm">
              <Mic size={16} />
              Start Recording
            </button>
          )}
          <button onClick={endSession} className="btn-secondary text-sm" disabled={transcribing}>
            {transcribing ? (
              <><Loader2 size={14} className="animate-spin" /> Transcribing...</>
            ) : (
              <><ArrowRight size={14} /> End Session</>
            )}
          </button>
        </div>
      </div>

      {isCapturing && (
        <div className="card p-3 border-brand-200 bg-brand-50/50 flex items-center gap-3">
          <span className="relative flex h-2.5 w-2.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500" />
          </span>
          <span className="text-xs text-brand-700 font-medium">Recording — full audio will be transcribed when you stop</span>
        </div>
      )}

      {transcribing && (
        <div className="card p-4 border-blue-200 bg-blue-50/50 flex items-center gap-3">
          <Loader2 size={18} className="animate-spin text-blue-600" />
          <div>
            <p className="text-sm font-medium text-blue-800">Transcribing audio with Whisper medium...</p>
            <p className="text-xs text-blue-600">This may take a moment for longer recordings.</p>
          </div>
        </div>
      )}

      <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
        <div className="col-span-3 flex flex-col gap-4 min-h-0">
          <div className="card p-4 overflow-y-auto flex-1">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider">Keywords</h3>
              <span className="text-xs text-surface-400">{matchedKeywords.size}/{keywords.length}</span>
            </div>
            <div className="progress-bar mb-3">
              <div className="progress-fill bg-brand-500" style={{ width: `${keywordProgress}%` }} />
            </div>
            <div className="flex flex-wrap gap-1">
              {keywords.map((kw, i) => (
                <span key={i} className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                  matchedKeywords.has(kw) ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-surface-100 text-surface-500'
                }`}>
                  {matchedKeywords.has(kw) && <span className="inline-block mr-0.5">&#10003;</span>}
                  {kw}
                </span>
              ))}
            </div>
          </div>

          {allQuestions.length > 0 && (
            <div className="card p-4 overflow-y-auto flex-1">
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-3">Interview Questions</h3>
              <div className="space-y-1.5">
                {allQuestions.map((q, i) => (
                  <button key={i} onClick={() => setActiveQuestionIdx(activeQuestionIdx === i ? null : i)}
                    className={`w-full text-left p-2.5 rounded-lg text-xs border transition-colors ${
                      activeQuestionIdx === i ? 'bg-brand-50 border-brand-300' : 'bg-surface-50 border-surface-200 hover:border-surface-300'
                    }`}>
                    <p className="font-medium text-surface-900 leading-snug">{q.question || q}</p>
                    {activeQuestionIdx === i && q.expected_answer && (
                      <div className="mt-2 p-2 bg-blue-50 border border-blue-100 rounded">
                        <p className="text-[11px] font-semibold text-blue-700 mb-0.5">Ideal Answer</p>
                        <p className="text-[11px] text-blue-900 leading-relaxed">{q.expected_answer}</p>
                      </div>
                    )}
                    <span className="text-[10px] text-surface-400 mt-1 block capitalize">
                      {q.category?.replace(/_/g, ' ') || ''}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="col-span-6 card flex flex-col overflow-hidden">
          <div className="px-4 py-3 border-b border-surface-100">
            <div className="tab-bar">
              {['transcript', 'input', 'questions'].map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)}
                  className={activeTab === tab ? 'tab-active flex items-center gap-1.5 text-xs' : 'tab flex items-center gap-1.5 text-xs'}>
                  {tab === 'transcript' ? <MessageSquare size={14} /> : tab === 'input' ? <Keyboard size={14} /> : <HelpCircle size={14} />}
                  {tab === 'transcript' ? 'Transcript' : tab === 'input' ? 'Manual Input' : 'Questions & Answers'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeTab === 'transcript' && (
              <div className="space-y-3">
                {transcriptLines.length === 0 ? (
                  <div className="text-center py-16 text-surface-400">
                    <MessageSquare size={32} className="mx-auto mb-3 opacity-50" />
                    <p className="text-sm">Record audio or type manually to build the transcript.</p>
                    <p className="text-xs text-surface-300 mt-1">Transcript is processed once when you end the session.</p>
                  </div>
                ) : transcriptLines.map((line, i) => {
                  let highlighted = line;
                  keywords.forEach(kw => {
                    const regex = new RegExp(`(${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
                    highlighted = highlighted.replace(regex, '\u0001$1\u0002');
                  });
                  return (
                    <div key={i} className="p-3 bg-surface-50 rounded-lg border border-surface-100">
                      <p className="text-sm text-surface-800 whitespace-pre-wrap leading-relaxed">
                        {highlighted.split(/(\u0001[^\u0002]+\u0002)/).map((part, j) => {
                          if (part.startsWith('\u0001') && part.endsWith('\u0002')) {
                            return <span key={j} className="bg-emerald-100 text-emerald-800 px-1 rounded font-medium">{part.slice(1, -1)}</span>;
                          }
                          return <span key={j}>{part}</span>;
                        })}
                      </p>
                    </div>
                  );
                })}
                <div ref={transcriptEndRef} />
              </div>
            )}

            {activeTab === 'input' && (
              <div className="space-y-3">
                <textarea value={newChunk} onChange={(e) => setNewChunk(e.target.value)}
                  className="input-field h-40 resize-none" placeholder="Type or paste what the candidate said..." />
                <button onClick={addManualChunk} disabled={!newChunk.trim()} className="btn-primary justify-center w-full">
                  Add to Transcript
                </button>
              </div>
            )}

            {activeTab === 'questions' && (
              <div className="space-y-4">
                {allQuestions.length === 0 ? (
                  <div className="text-center py-16 text-surface-400">
                    <HelpCircle size={32} className="mx-auto mb-3 opacity-50" />
                    <p className="text-sm">No questions loaded. Generate questions from the Question Bank page first.</p>
                  </div>
                ) : (
                  ['technical_deep_dive', 'resume_validation', 'bluff_detection', 'behavioral'].map(cat => {
                    const catQuestions = allQuestions.filter(q => q.category === cat);
                    if (!catQuestions.length) return null;
                    return (
                      <div key={cat}>
                        <h4 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2">
                          {cat.replace(/_/g, ' ')}
                        </h4>
                        <div className="space-y-2">
                          {catQuestions.map((q, i) => (
                            <div key={i} className="p-3 bg-surface-50 rounded-lg border border-surface-200">
                              <p className="text-sm font-medium text-surface-900 mb-2">{q.question || q}</p>
                              {q.expected_answer && (
                                <div className="p-2.5 bg-blue-50 border border-blue-100 rounded-lg">
                                  <p className="text-xs font-semibold text-blue-700 mb-0.5">Ideal Answer</p>
                                  <p className="text-sm text-blue-900 leading-relaxed">{q.expected_answer}</p>
                                </div>
                              )}
                              {q.keywords?.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-2">
                                  {q.keywords.map((kw, j) => (
                                    <span key={j} className="text-[11px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded-full ring-1 ring-emerald-200">{kw}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>

        <div className="col-span-3 card p-4 overflow-y-auto flex flex-col">
          <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-3">Personal Questions</h3>

          <div className="flex gap-2 mb-3">
            <input
              value={newPersonalQ}
              onChange={(e) => setNewPersonalQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newPersonalQ.trim()) {
                  setPersonalQuestions(prev => [...prev, { id: Date.now(), text: newPersonalQ.trim(), done: false }]);
                  setNewPersonalQ('');
                }
              }}
              className="input-field text-sm flex-1"
              placeholder="Add your own question..."
            />
            <button
              onClick={() => {
                if (newPersonalQ.trim()) {
                  setPersonalQuestions(prev => [...prev, { id: Date.now(), text: newPersonalQ.trim(), done: false }]);
                  setNewPersonalQ('');
                }
              }}
              disabled={!newPersonalQ.trim()}
              className="btn-primary text-sm px-3"
            >
              <Plus size={16} />
            </button>
          </div>

          <div className="flex-1 space-y-1.5 overflow-y-auto">
            {personalQuestions.length === 0 ? (
              <div className="text-center py-6">
                <HelpCircle size={24} className="mx-auto mb-2 text-surface-300" />
                <p className="text-xs text-surface-400">Add your own questions to ask during the interview.</p>
              </div>
            ) : (
              personalQuestions.map(q => (
                <div key={q.id}
                  className={`flex items-start gap-2 p-2.5 rounded-lg border text-sm transition-colors cursor-pointer ${
                    q.done ? 'bg-emerald-50 border-emerald-200 line-through text-surface-400' : 'bg-surface-50 border-surface-200 hover:border-surface-300 text-surface-800'
                  }`}
                  onClick={() => setPersonalQuestions(prev =>
                    prev.map(p => p.id === q.id ? { ...p, done: !p.done } : p)
                  )}
                >
                  <span className="flex-1">{q.text}</span>
                  <button
                    onClick={(e) => { e.stopPropagation(); setPersonalQuestions(prev => prev.filter(p => p.id !== q.id)); }}
                    className="text-surface-400 hover:text-red-500 transition-colors flex-shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
