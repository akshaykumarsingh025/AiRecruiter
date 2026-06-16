import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { session as sessionApi } from '../utils/api';

const CHUNK_INTERVAL_MS = 5000;

export default function LiveInterviewPage() {
  const { sessionId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const initialKeywords = location.state?.keywords || [];

  const [sessionData, setSessionData] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [newChunk, setNewChunk] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [isCapturing, setIsCapturing] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [activeTab, setActiveTab] = useState('transcript');
  const [audioStatus, setAudioStatus] = useState('idle');
  const [showCaptureDialog, setShowCaptureDialog] = useState(false);
  const [keywords, setKeywords] = useState(initialKeywords);
  const [matchedKeywords, setMatchedKeywords] = useState(new Set());
  const [audioChunks, setAudioChunks] = useState([]);
  const [audioBlob, setAudioBlob] = useState(null);
  const [showPlayback, setShowPlayback] = useState(false);
  const audioRef = useRef(null);
  const wsRef = useRef(null);
  const timerRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunkTimerRef = useRef(null);
  const chunksRef = useRef([]);

  useEffect(() => {
    sessionApi.get(sessionId).then(r => {
      setSessionData(r.data);
      setTranscript(r.data.transcript || '');
    }).catch(() => alert('Session not found'));
  }, [sessionId]);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/session/${sessionId}/stream`);
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'suggestion') {
        setSuggestions(prev => [msg.data, ...prev].slice(0, 20));
        if (msg.data.matched_keywords) {
          setMatchedKeywords(prev => {
            const next = new Set(prev);
            msg.data.matched_keywords.forEach(kw => next.add(kw));
            return next;
          });
        }
      }
    };
    wsRef.current = ws;
    return () => ws.close();
  }, [sessionId]);

  useEffect(() => {
    if (isCapturing) {
      timerRef.current = setInterval(() => setElapsed(prev => prev + 1), 1000);
    } else {
      clearInterval(timerRef.current);
    }
    return () => clearInterval(timerRef.current);
  }, [isCapturing]);

  const formatTime = (s) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m.toString().padStart(2, '0')}:${sec.toString().padStart(2, '0')}`;
  };

  const sendAudioChunk = async (blob) => {
    try {
      const formData = new FormData();
      formData.append('audio', blob, `chunk-${Date.now()}.webm`);
      const res = await fetch('/api/v1/stt/transcribe', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.text && data.text.trim()) {
        addChunkToSession(data.text);
      }
      const storeForm = new FormData();
      storeForm.append('audio', blob, `chunk-${Date.now()}.webm`);
      await fetch(`/api/v1/session/${sessionId}/audio`, { method: 'POST', body: storeForm });
      setAudioChunks(prev => [...prev, { url: '', time: new Date().toISOString(), text: data.text }]);
    } catch (e) {
      console.error('STT failed:', e);
    }
  };

  const addChunkToSession = async (text) => {
    if (!text.trim()) return;
    try {
      await sessionApi.addTranscript(sessionId, text);
      setTranscript(prev => (prev + '\n\n' + text).trim());

      const matched = [];
      keywords.forEach(kw => {
        if (text.toLowerCase().includes(kw.toLowerCase())) {
          matched.push(kw);
        }
      });
      if (matched.length > 0) {
        setMatchedKeywords(prev => {
          const next = new Set(prev);
          matched.forEach(kw => next.add(kw));
          return next;
        });
      }

      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ text, keywords }));
      }
    } catch (e) {
      console.error('Failed to add transcript:', e);
    }
  };

  const startCapture = async (preferTab) => {
    try {
      setAudioStatus('requesting');
      setShowCaptureDialog(false);

      const displayOptions = preferTab
        ? { video: { displaySurface: 'browser' }, audio: { suppressLocalAudioPlayback: false } }
        : { video: true, audio: true };

      const stream = await navigator.mediaDevices.getDisplayMedia(displayOptions);
      streamRef.current = stream;

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        setAudioStatus('no-audio');
        stream.getTracks().forEach(t => t.stop());
        setAudioStatus('idle');
        return;
      }

      setAudioStatus('capturing');
      setIsCapturing(true);
      chunksRef.current = [];

      const recorder = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = () => {
        if (chunksRef.current.length > 0) {
          const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
          sendAudioChunk(blob);
          chunksRef.current = [];
        }
      };

      recorder.start();
      chunkTimerRef.current = setInterval(() => {
        if (recorder.state === 'recording') {
          recorder.stop();
          recorder.start();
        }
      }, CHUNK_INTERVAL_MS);

      stream.getVideoTracks()[0].onended = () => stopCapture();
    } catch (err) {
      console.error('Display media error:', err);
      setAudioStatus('error');
      setAudioStatus('idle');
      if (err.name !== 'AbortError') {
        alert(err.name === 'NotAllowedError'
          ? 'Share was denied. Please enable "Share audio" in the dialog.'
          : 'Could not start capture: ' + err.message);
      }
    }
  };

  const stopCapture = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
    if (chunkTimerRef.current) clearInterval(chunkTimerRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
      streamRef.current = null;
    }
    setIsCapturing(false);
    setAudioStatus('idle');
  };

  const addManualChunk = async () => {
    if (!newChunk.trim()) return;
    await addChunkToSession(newChunk);
    setNewChunk('');
  };

  const endSession = async () => {
    stopCapture();
    try {
      await sessionApi.end(sessionId);
      navigate(`/scoring/${sessionId}`);
    } catch (e) {
      alert('Failed to end session');
    }
  };

  const keywordProgress = keywords.length > 0 ? Math.round((matchedKeywords.size / keywords.length) * 100) : 0;

  return (
    <div className="h-full flex flex-col space-y-4">
      {showCaptureDialog && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full mx-4 shadow-2xl">
            <h2 className="text-xl font-bold text-gray-900 mb-2">🔊 How to Capture Interview Audio</h2>
            <p className="text-sm text-gray-500 mb-5">Choose how the candidate's audio reaches the transcription engine.</p>

            <div className="space-y-3 mb-5">
              <button
                onClick={() => startCapture(true)}
                className="w-full p-4 text-left border-2 border-brand-200 rounded-xl hover:border-brand-500 hover:bg-brand-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">🌐</span>
                  <div>
                    <p className="font-semibold text-gray-900">Share Browser Tab (Recommended)</p>
                    <p className="text-sm text-gray-500 mt-1">
                      Best for Google Meet, Zoom web, Teams web, or any browser-based call.
                      <br /><strong>Works with headphones</strong> — captures the tab's audio directly.
                    </p>
                  </div>
                </div>
              </button>

              <button
                onClick={() => startCapture(false)}
                className="w-full p-4 text-left border-2 border-gray-200 rounded-xl hover:border-brand-500 hover:bg-brand-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">🖥️</span>
                  <div>
                    <p className="font-semibold text-gray-900">Share Entire Screen</p>
                    <p className="text-sm text-gray-500 mt-1">
                      For Zoom desktop app, Teams desktop app, or any non-browser call.
                      <br /><strong>Requires speakers</strong> (not headphones) or loopback audio.
                    </p>
                  </div>
                </div>
              </button>

              <button
                onClick={() => { setShowCaptureDialog(false); setActiveTab('input'); }}
                className="w-full p-4 text-left border-2 border-gray-200 rounded-xl hover:border-gray-400 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className="text-2xl">⌨️</span>
                  <div>
                    <p className="font-semibold text-gray-900">Type Manually</p>
                    <p className="text-sm text-gray-500 mt-1">
                      Skip audio capture. Type or paste what the candidate says.
                    </p>
                  </div>
                </div>
              </button>
            </div>

            <button onClick={() => setShowCaptureDialog(false)} className="w-full btn-secondary text-sm">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Live Interview</h1>
          <p className="text-gray-500 text-sm">Session: {sessionId.slice(0, 8)}...</p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-2xl font-mono font-bold text-gray-900 bg-gray-100 px-4 py-2 rounded-lg">
            {formatTime(elapsed)}
          </div>
          {isCapturing ? (
            <button onClick={stopCapture} className="btn-danger">⏹ Stop Capture</button>
          ) : (
            <button onClick={() => setShowCaptureDialog(true)} className="btn-primary">🎙 Start Audio Capture</button>
          )}
          <button onClick={endSession} className="btn-secondary">End Session →</button>
        </div>
      </div>

      {isCapturing && (
        <div className="card p-3 border-green-200 bg-green-50 flex items-center gap-3">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-green-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-3 w-3 bg-green-500"></span>
          </span>
          <span className="text-sm text-green-700 font-medium">
            Listening — transcribing every {CHUNK_INTERVAL_MS / 1000}s
          </span>
        </div>
      )}

      {audioChunks.length > 0 && (
        <div className="card p-3">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold text-sm">🔊 Recorded Audio ({audioChunks.length} chunks)</h3>
            <button onClick={() => setShowPlayback(!showPlayback)} className="text-sm btn-secondary">
              {showPlayback ? 'Hide' : 'Playback'}
            </button>
          </div>
          {showPlayback && audioChunks.map((c, i) => (
            <div key={i} className="flex items-center gap-2 text-xs text-gray-600 mt-1">
              <span>Chunk {i+1}</span>
              <span className="text-gray-400">—</span>
              <span>{(c.text || '').slice(0, 50)}...</span>
            </div>
          ))}
        </div>
      )}

      {keywords.length > 0 && (
        <div className="card p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-gray-900">🎯 Keyword Coverage</h3>
            <span className="text-sm font-bold text-brand-600">{matchedKeywords.size}/{keywords.length} ({keywordProgress}%)</span>
          </div>
          <div className="bg-gray-200 rounded-full h-2.5 mb-3">
            <div className="bg-brand-600 h-2.5 rounded-full transition-all duration-500" style={{ width: `${keywordProgress}%` }} />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {keywords.map((kw, i) => (
              <span key={i} className={`text-xs px-2.5 py-1 rounded-full font-medium transition-all ${
                matchedKeywords.has(kw)
                  ? 'bg-green-100 text-green-700 border border-green-300'
                  : 'bg-gray-100 text-gray-500 border border-gray-200'
              }`}>
                {matchedKeywords.has(kw) ? '✓ ' : ''}{kw}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1 grid grid-cols-12 gap-4 min-h-0">
        <div className="col-span-3 card p-4 overflow-y-auto">
          <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <span className="text-green-500">●</span> JD Coverage
          </h3>
          <div className="space-y-2">
            {['Python', 'FastAPI', 'React', 'Docker', 'AWS'].map((skill, i) => {
              const statuses = ['verified', 'partial', 'not_covered'];
              const status = statuses[i % 3];
              return (
                <div key={skill} className="flex items-center justify-between p-2 rounded bg-gray-50">
                  <span className="text-sm text-gray-700">{skill}</span>
                  <span className={`text-xs px-2 py-0.5 rounded ${
                    status === 'verified' ? 'bg-green-100 text-green-700' :
                    status === 'partial' ? 'bg-yellow-100 text-yellow-700' :
                    'bg-red-100 text-red-700'
                  }`}>
                    {status === 'verified' ? '✓ Verified' : status === 'partial' ? '~ Partial' : '✗ Not Yet'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="col-span-6 card flex flex-col overflow-hidden">
          <div className="p-4 border-b border-gray-100">
            <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
              {['transcript', 'input'].map(tab => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium transition-colors ${
                    activeTab === tab ? 'bg-white text-brand-700 shadow-sm' : 'text-gray-500'
                  }`}
                >
                  {tab === 'transcript' ? '📝 Transcript' : '⌨️ Manual Input'}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {activeTab === 'transcript' ? (
              <div className="space-y-3">
                {transcript ? transcript.split('\n\n').filter(Boolean).map((line, i) => {
                  let highlighted = line;
                  keywords.forEach(kw => {
                    const regex = new RegExp(`(${kw})`, 'gi');
                    highlighted = highlighted.replace(regex, '⟨$1⟩');
                  });
                  return (
                    <div key={i} className="p-3 bg-gray-50 rounded-lg">
                      <p className="text-sm text-gray-800 whitespace-pre-wrap">
                        {highlighted.split(/(⟨[^⟩]+⟩)/).map((part, j) => {
                          if (part.startsWith('⟨') && part.endsWith('⟩')) {
                            return <span key={j} className="bg-green-200 text-green-900 px-1 rounded font-medium">{part.slice(1, -1)}</span>;
                          }
                          return <span key={j}>{part}</span>;
                        })}
                      </p>
                    </div>
                  );
                }) : (
                  <div className="text-center py-12 text-gray-400">
                    <p className="text-lg mb-2">🔊</p>
                    <p>Click "Capture System Audio" to start transcribing.</p>
                    <p className="text-xs mt-2">Select the tab with the call and enable "Share audio".</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4">
                <textarea
                  value={newChunk}
                  onChange={(e) => setNewChunk(e.target.value)}
                  className="input-field h-40 resize-none"
                  placeholder="Type or paste what the candidate said..."
                />
                <button onClick={addManualChunk} disabled={!newChunk.trim()} className="btn-primary">
                  Add to Transcript & Get AI Suggestion
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="col-span-3 card p-4 overflow-y-auto">
          <h3 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
            <span className="text-blue-500">●</span> AI Suggestions
          </h3>
          <div className="space-y-3">
            {suggestions.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-8">
                Suggestions appear as transcript is added
              </p>
            ) : suggestions.map((s, i) => (
              <div key={i} className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                <p className="text-sm text-gray-800 mb-2">{s.follow_up_question || 'Analyzing...'}</p>
                {s.vagueness_flag && <span className="badge-yellow">Vague Answer</span>}
                {s.matched_keywords?.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {s.matched_keywords.map((kw, j) => (
                      <span key={j} className="text-xs bg-green-100 text-green-700 px-1.5 py-0.5 rounded-full">✓ {kw}</span>
                    ))}
                  </div>
                )}
                {s.reason && <p className="text-xs text-gray-500 mt-1">{s.reason}</p>}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
