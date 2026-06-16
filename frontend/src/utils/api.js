import axios from 'axios';

const api = axios.create({
  baseURL: '/api/v1',
  timeout: 120000,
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
  list: () => api.get('/jd'),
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
};

export const questions = {
  generate: (jd_text, resume_text) => api.post('/questions/generate', { jd_text, resume_text }),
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

export default api;
