import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { resume, jd } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';
import { Upload, FileText, Users, ArrowRight, Clock, Briefcase, Layers } from 'lucide-react';

export default function ResumeUploadPage() {
  const { toast } = useToast();
  const [resumes, setResumes] = useState([]);
  const [jds, setJds] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [batchUploading, setBatchUploading] = useState(false);
  const [parsed, setParsed] = useState(null);
  const [parsing, setParsing] = useState(false);
  const [selectedJd, setSelectedJd] = useState('');
  const fileRef = useRef(null);
  const batchRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    Promise.all([
      resume.list().then(r => setResumes(r.data)),
      jd.list().then(r => setJds(r.data)),
    ]).catch(() => {});
  }, []);

  const handleFile = async (file) => {
    if (!file || !file.name.toLowerCase().match(/\.(pdf|docx)$/)) {
      alert('Please upload a PDF or DOCX file');
      return;
    }
    setUploading(true);
    try {
      const res = await resume.upload(file);
      setResumes(prev => [res.data, ...prev]);
      setParsing(true);
      const parsedRes = await resume.parse(res.data.raw_text);
      setParsed({ id: res.data.id, name: res.data.candidate_name, ...parsedRes.data });
    } catch (e) {
      alert('Upload failed');
    } finally {
      setUploading(false);
      setParsing(false);
    }
  };

  const onDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.[0]) handleFile(e.dataTransfer.files[0]);
  };

  const goToMatch = () => {
    if (!selectedJd || !parsed?.id) {
      alert('Please select a JD and upload a resume first');
      return;
    }
    navigate('/match', { state: { jdId: selectedJd, resumeId: parsed.id } });
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-title">Resume Upload</h1>
        <p className="page-subtitle">Upload candidate resumes for AI analysis</p>
      </div>

      {jds.length > 0 && (
        <div className="card p-5">
          <label className="input-label">Select JD to match against</label>
          <select
            value={selectedJd}
            onChange={(e) => setSelectedJd(e.target.value)}
            className="select-field"
          >
            <option value="">Choose a JD...</option>
            {jds.map(j => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </select>
        </div>
      )}

      <div
        className={`card border-2 border-dashed p-12 text-center cursor-pointer transition-all ${
          dragActive ? 'border-brand-500 bg-brand-50/50' : 'border-surface-300 hover:border-surface-400 hover:bg-surface-50/50'
        }`}
        onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
        onDragLeave={() => setDragActive(false)}
        onDrop={onDrop}
        onClick={() => fileRef.current?.click()}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
        />
        {uploading || parsing ? (
          <div>
            <div className="animate-spin h-8 w-8 border-2 border-brand-600 border-t-transparent rounded-full mx-auto mb-4" />
            <p className="text-sm font-medium text-surface-700">
              {uploading ? 'Uploading...' : 'AI is parsing the resume...'}
            </p>
          </div>
        ) : (
          <div>
            <div className="w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center mx-auto mb-4">
              <Upload size={22} className="text-brand-600" />
            </div>
            <p className="text-base font-semibold text-surface-700">Drop a resume file here or click to browse</p>
            <p className="text-sm text-surface-400 mt-1.5">PDF or DOCX files up to 10MB</p>
          </div>
        )}
      </div>

      <div className="card p-5 border-dashed border-2 border-surface-300">
        <div className="flex items-center gap-3 mb-1">
          <Layers size={18} className="text-surface-500" />
          <h3 className="text-sm font-semibold text-surface-900">Batch Upload</h3>
        </div>
        <p className="text-xs text-surface-500 mb-3">Upload multiple resumes at once</p>
        <input ref={batchRef} type="file" multiple accept=".pdf,.docx" className="hidden" onChange={async (e) => {
          if (!e.target.files?.length) return;
          setBatchUploading(true);
          const fd = new FormData();
          Array.from(e.target.files).forEach(f => fd.append('files', f));
          try {
            const res = await axios.post('/api/v1/resume/batch-upload', fd);
            toast(`Uploaded ${res.data.results.filter(r => r.status === 'ok').length} resumes`, 'success');
            resume.list().then(r => setResumes(r.data));
          } catch (e) { toast('Batch upload failed', 'error'); }
          finally { setBatchUploading(false); }
        }} />
        <button onClick={() => batchRef.current?.click()} disabled={batchUploading} className="btn-secondary">
          {batchUploading ? 'Uploading...' : 'Select Multiple Files'}
        </button>
      </div>

      {parsed && (
        <div className="card p-6 space-y-5 animate-slide-up">
          <div className="flex items-center gap-3 pb-4 border-b border-surface-100">
            <div className="w-10 h-10 bg-emerald-50 rounded-lg flex items-center justify-center">
              <Users size={20} className="text-emerald-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-surface-900">{parsed.name || parsed.candidate_name}</h2>
              <p className="text-xs text-surface-500">Parsed Resume</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-surface-50 rounded-lg text-center">
              <p className="text-xs text-surface-500 mb-1">Total Experience</p>
              <p className="text-xl font-bold text-surface-900">{parsed.total_experience_years || 0} years</p>
            </div>
            <div className="p-4 bg-surface-50 rounded-lg text-center">
              <p className="text-xs text-surface-500 mb-1">Relevant Experience</p>
              <p className="text-xl font-bold text-surface-900">{parsed.relevant_experience_years || 0} years</p>
            </div>
            <div className="p-4 bg-surface-50 rounded-lg text-center">
              <p className="text-xs text-surface-500 mb-1">Skills Count</p>
              <p className="text-xl font-bold text-surface-900">{parsed.technical_skills?.length || 0}</p>
            </div>
          </div>

          {parsed.technical_skills?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Technical Skills</h3>
              <div className="flex flex-wrap gap-1.5">
                {parsed.technical_skills.map((s, i) => (
                  <span key={i} className="badge-info">{s.skill} ({s.years}y)</span>
                ))}
              </div>
            </div>
          )}

          {parsed.education?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Education</h3>
              <ul className="space-y-1.5">
                {parsed.education.map((e, i) => (
                  <li key={i} className="text-sm text-surface-700 flex items-start gap-2">
                    <span className="w-1.5 h-1.5 bg-surface-400 rounded-full mt-1.5 flex-shrink-0" />
                    {e}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {parsed.notable_projects?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Notable Projects</h3>
              <div className="space-y-2">
                {parsed.notable_projects.map((p, i) => (
                  <div key={i} className="p-3 bg-surface-50 rounded-lg border border-surface-100">
                    <p className="text-sm font-medium text-surface-900">{p.name}</p>
                    <p className="text-xs text-surface-500">Role: {p.role}</p>
                    {p.tech_used?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1.5">
                        {p.tech_used.map((t, j) => (
                          <span key={j} className="badge-neutral text-[11px]">{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedJd && (
            <div className="pt-2">
              <button onClick={goToMatch} className="btn-primary">
                Analyze Match
                <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>
      )}

      {resumes.length > 0 && (
        <div className="card">
          <div className="px-5 py-4 border-b border-surface-100">
            <h2 className="section-title">Uploaded Resumes</h2>
          </div>
          <div className="p-5">
            <div className="space-y-1">
              {resumes.map((r) => (
                <div key={r.id} className="flex items-center gap-4 p-3 rounded-lg hover:bg-surface-50 transition-colors">
                  <div className="w-9 h-9 bg-emerald-50 rounded-lg flex items-center justify-center">
                    <Users size={18} className="text-emerald-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-surface-900 truncate">{r.candidate_name}</p>
                    <p className="text-xs text-surface-500">{new Date(r.created_at).toLocaleDateString()}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
