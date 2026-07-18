import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { jd } from '../utils/api';
import { Upload, FileText, ArrowRight, Clock, MapPin, Briefcase } from 'lucide-react';

export default function JDUploadPage() {
  const [jds, setJds] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [parsed, setParsed] = useState(null);
  const [parsing, setParsing] = useState(false);
  const fileRef = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    jd.list().then(r => setJds(r.data)).catch(() => {});
  }, []);

  const handleFile = async (file) => {
    if (!file || !file.name.toLowerCase().match(/\.(pdf|docx)$/)) {
      alert('Please upload a PDF or DOCX file');
      return;
    }
    setUploading(true);
    try {
      const res = await jd.upload(file);
      setJds(prev => [res.data, ...prev]);
      setParsing(true);
      const parsedRes = await jd.parse(res.data.raw_text);
      setParsed({ id: res.data.id, title: res.data.title, ...parsedRes.data });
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

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-title">Job Description Upload</h1>
        <p className="page-subtitle">Upload a JD to extract structured requirements</p>
      </div>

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
              {uploading ? 'Uploading...' : 'AI is parsing the JD...'}
            </p>
          </div>
        ) : (
          <div>
            <div className="w-12 h-12 bg-brand-50 rounded-xl flex items-center justify-center mx-auto mb-4">
              <Upload size={22} className="text-brand-600" />
            </div>
            <p className="text-base font-semibold text-surface-700">Drop your JD file here or click to browse</p>
            <p className="text-sm text-surface-400 mt-1.5">PDF or DOCX files up to 10MB</p>
          </div>
        )}
      </div>

      {parsed && (
        <div className="card p-6 space-y-5 animate-slide-up">
          <div className="flex items-center gap-3 pb-4 border-b border-surface-100">
            <div className="w-10 h-10 bg-brand-50 rounded-lg flex items-center justify-center">
              <FileText size={20} className="text-brand-600" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-surface-900">{parsed.title || parsed.job_title}</h2>
              <p className="text-xs text-surface-500">Parsed Job Description</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-3 bg-surface-50 rounded-lg">
              <div className="flex items-center gap-2 text-xs text-surface-500 mb-1">
                <Briefcase size={14} />
                Job Title
              </div>
              <p className="text-sm font-medium text-surface-900">{parsed.job_title || 'N/A'}</p>
            </div>
            <div className="p-3 bg-surface-50 rounded-lg">
              <div className="flex items-center gap-2 text-xs text-surface-500 mb-1">
                <Clock size={14} />
                Experience
              </div>
              <p className="text-sm font-medium text-surface-900">{parsed.required_experience_years || 0} years</p>
            </div>
            <div className="p-3 bg-surface-50 rounded-lg">
              <div className="flex items-center gap-2 text-xs text-surface-500 mb-1">
                <FileText size={14} />
                Domain
              </div>
              <p className="text-sm font-medium text-surface-900">{parsed.domain || 'N/A'}</p>
            </div>
            <div className="p-3 bg-surface-50 rounded-lg">
              <div className="flex items-center gap-2 text-xs text-surface-500 mb-1">
                <MapPin size={14} />
                Location
              </div>
              <p className="text-sm font-medium text-surface-900">{parsed.location || 'N/A'}</p>
            </div>
          </div>

          {parsed.must_have_skills?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Must-Have Skills</h3>
              <div className="flex flex-wrap gap-1.5">
                {parsed.must_have_skills.map((s, i) => (
                  <span key={i} className="badge-info">{s}</span>
                ))}
              </div>
            </div>
          )}

          {parsed.nice_to_have_skills?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Nice-to-Have Skills</h3>
              <div className="flex flex-wrap gap-1.5">
                {parsed.nice_to_have_skills.map((s, i) => (
                  <span key={i} className="badge-success">{s}</span>
                ))}
              </div>
            </div>
          )}

          {parsed.key_responsibilities?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Key Responsibilities</h3>
              <ul className="space-y-1.5">
                {parsed.key_responsibilities.map((r, i) => (
                  <li key={i} className="text-sm text-surface-700 flex items-start gap-2">
                    <span className="w-1.5 h-1.5 bg-surface-400 rounded-full mt-1.5 flex-shrink-0" />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {parsed.skill_weightage && Object.keys(parsed.skill_weightage).length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Skill Weightage</h3>
              <div className="space-y-2">
                {Object.entries(parsed.skill_weightage).map(([skill, weight]) => (
                  <div key={skill} className="flex items-center gap-3">
                    <span className="w-28 text-sm text-surface-700">{skill}</span>
                    <div className="flex-1 progress-bar">
                      <div className="progress-fill bg-brand-500" style={{ width: `${(weight / 10) * 100}%` }} />
                    </div>
                    <span className="text-xs font-medium text-surface-600 w-8 text-right">{weight}/10</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {jds.length > 0 && (
        <div className="card">
          <div className="px-5 py-4 border-b border-surface-100">
            <h2 className="section-title">Uploaded JDs</h2>
          </div>
          <div className="p-5">
            <div className="space-y-1">
              {jds.map((j) => (
                <div key={j.id} className="flex items-center gap-4 p-3 rounded-lg hover:bg-surface-50 transition-colors">
                  <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center">
                    <FileText size={18} className="text-blue-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-surface-900 truncate">{j.title}</p>
                    <p className="text-xs text-surface-500">{new Date(j.created_at).toLocaleDateString()}</p>
                  </div>
                  <button onClick={() => navigate('/resume-upload')} className="btn-primary text-sm">
                    Match Resume
                    <ArrowRight size={14} />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
