import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { resume, jd } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';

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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Resume Upload</h1>
        <p className="text-gray-500 mt-1">Upload candidate resumes for AI analysis</p>
      </div>

      {jds.length > 0 && (
        <div className="card p-5">
          <h2 className="text-sm font-medium text-gray-700 mb-2">Select JD to match against</h2>
          <select
            value={selectedJd}
            onChange={(e) => setSelectedJd(e.target.value)}
            className="input-field"
          >
            <option value="">Choose a JD...</option>
            {jds.map(j => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </select>
        </div>
      )}

      <div
        className={`card border-2 border-dashed p-12 text-center cursor-pointer transition-colors ${
          dragActive ? 'border-brand-500 bg-brand-50' : 'border-gray-300 hover:border-gray-400'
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
        <div className="text-4xl mb-4">📋</div>
        {uploading ? (
          <div>
            <div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-gray-600">Uploading...</p>
          </div>
        ) : parsing ? (
          <div>
            <div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-gray-600">AI is parsing the resume...</p>
          </div>
        ) : (
          <div>
            <p className="text-lg font-medium text-gray-700">Drop a resume file here or click to browse</p>
            <p className="text-sm text-gray-400 mt-2">PDF or DOCX files up to 10MB</p>
          </div>
        )}
      </div>

      <div className="card p-5 border-dashed border-2 border-gray-300">
        <h3 className="font-semibold mb-2">📦 Batch Upload (Multiple)</h3>
        <p className="text-sm text-gray-500 mb-3">Upload multiple resumes at once</p>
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
          {batchUploading ? 'Uploading...' : '📤 Select Multiple Files'}
        </button>
      </div>

      {parsed && (
        <div className="card p-6">
          <h2 className="text-lg font-semibold mb-4">Parsed Resume: {parsed.name || parsed.candidate_name}</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Total Experience</h3>
              <p className="text-2xl font-bold text-gray-900">{parsed.total_experience_years || 0} years</p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Relevant Experience</h3>
              <p className="text-2xl font-bold text-gray-900">{parsed.relevant_experience_years || 0} years</p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Skills Count</h3>
              <p className="text-2xl font-bold text-gray-900">{parsed.technical_skills?.length || 0}</p>
            </div>
          </div>

          {parsed.technical_skills?.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Technical Skills</h3>
              <div className="flex flex-wrap gap-2">
                {parsed.technical_skills.map((s, i) => (
                  <span key={i} className="badge-blue">{s.skill} ({s.years}y)</span>
                ))}
              </div>
            </div>
          )}

          {parsed.education?.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Education</h3>
              <ul className="list-disc list-inside text-gray-700 space-y-1">
                {parsed.education.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed.notable_projects?.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Notable Projects</h3>
              <div className="space-y-2">
                {parsed.notable_projects.map((p, i) => (
                  <div key={i} className="p-3 bg-gray-50 rounded-lg">
                    <p className="font-medium text-gray-900">{p.name}</p>
                    <p className="text-sm text-gray-500">Role: {p.role}</p>
                    {p.tech_used?.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {p.tech_used.map((t, j) => (
                          <span key={j} className="text-xs bg-gray-200 px-2 py-0.5 rounded">{t}</span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedJd && (
            <div className="mt-6">
              <button onClick={goToMatch} className="btn-primary">
                Analyze Match →
              </button>
            </div>
          )}
        </div>
      )}

      {resumes.length > 0 && (
        <div className="card">
          <div className="p-5 border-b border-gray-100">
            <h2 className="text-lg font-semibold">Uploaded Resumes</h2>
          </div>
          <div className="p-5">
            <div className="space-y-3">
              {resumes.map((r) => (
                <div key={r.id} className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50">
                  <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">📋</div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate">{r.candidate_name}</p>
                    <p className="text-xs text-gray-500">{new Date(r.created_at).toLocaleDateString()}</p>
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
