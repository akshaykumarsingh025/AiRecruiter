import axios from 'axios';

const api = axios.create({
  baseURL: '/api/v1',
  timeout: 180000,
});

api.interceptors.request.use((config) => {
  const user = JSON.parse(localStorage.getItem('user') || 'null');
  if (user?.user_id) {
    config.params = { ...config.params, user_id: user.user_id };
  }
  return config;
});

export const auth = {
  login: (data) => api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
};

export const jd = {
  upload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/jd/upload', fd);
  },
  parse: (text) => api.post('/jd/parse', { text }),
  list: (archived = false) => api.get('/jd', { params: { archived } }),
  get: (id) => api.get(`/jd/${id}`),
};

export const resume = {
  upload: (file) => {
    const fd = new FormData();
    fd.append('file', file);
    return api.post('/resume/upload', fd);
  },
  parse: (text) => api.post('/resume/parse', { text }),
  list: () => api.get('/resume'),
};

export const match = {
  analyze: (jd_text, resume_text) => api.post('/match', { jd_text, resume_text }),
  save: (jd_id, resume_id, match_data) => api.post('/match/save', { jd_id, resume_id, match_data }),
  getSaved: (jd_id, resume_id) => api.get('/match/saved', { params: { jd_id, resume_id } }),
  listSaved: () => api.get('/match/saved/all'),
};

export const questions = {
  generate: (jd_text, resume_text, difficulty = 'mid') => api.post('/questions/generate', { jd_text, resume_text, difficulty }),
};

export const session = {
  start: (jd_id, resume_id) => api.post('/session/start', { jd_id, resume_id }),
  get: (id) => api.get(`/session/${id}`),
  addTranscript: (id, text) => api.post(`/session/${id}/transcript`, { text }),
  end: (id) => api.post(`/session/${id}/end`),
};

export const scoring = {
  calculate: (session_id) => api.post('/scoring/calculate', { session_id }),
};

export const bluff = {
  analyze: (session_id) => api.post('/bluff/analyze', { session_id }),
};

export const report = {
  generate: (session_id) => api.post('/report/generate', { session_id }),
  get: (session_id) => api.get(`/report/${session_id}`),
};

export const candidates = {
  list: () => api.get('/candidates'),
};

export const tts = {
  synthesize: async (text, voice = 'default') => {
    const resp = await fetch('/api/v1/tts/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice }),
    });
    if (!resp.ok) throw new Error('TTS failed');
    return resp;
  },
  status: () => api.get('/tts/status'),
};

export const aiInterview = {
  start: (jd_id, resume_id) => api.post('/ai-interview/start', { jd_id, resume_id }),
  respond: (session_id, response_text) => api.post(`/ai-interview/${session_id}/respond`, { response_text }),
  get: (session_id) => api.get(`/ai-interview/${session_id}`),
  end: (session_id) => api.post(`/ai-interview/${session_id}/end`),
  list: () => api.get('/ai-interview/sessions'),
};

export default api;
