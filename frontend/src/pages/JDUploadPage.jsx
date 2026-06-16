import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { jd } from '../utils/api';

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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Job Description Upload</h1>
        <p className="text-gray-500 mt-1">Upload a JD PDF to extract structured requirements</p>
      </div>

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
        <div className="text-4xl mb-4">📄</div>
        {uploading ? (
          <div>
            <div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-gray-600">Uploading...</p>
          </div>
        ) : parsing ? (
          <div>
            <div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
            <p className="text-gray-600">AI is parsing the JD...</p>
          </div>
        ) : (
          <div>
            <p className="text-lg font-medium text-gray-700">Drop your JD file here or click to browse</p>
            <p className="text-sm text-gray-400 mt-2">PDF or DOCX files up to 10MB</p>
          </div>
        )}
      </div>

      {parsed && (
        <div className="card p-6">
          <h2 className="text-lg font-semibold mb-4">Parsed JD: {parsed.title || parsed.job_title}</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Job Title</h3>
              <p className="text-gray-900">{parsed.job_title || 'N/A'}</p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Experience Required</h3>
              <p className="text-gray-900">{parsed.required_experience_years || 0} years</p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Domain</h3>
              <p className="text-gray-900">{parsed.domain || 'N/A'}</p>
            </div>
            <div>
              <h3 className="text-sm font-medium text-gray-500 mb-2">Location</h3>
              <p className="text-gray-900">{parsed.location || 'N/A'}</p>
            </div>
          </div>

          {parsed.must_have_skills?.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Must-Have Skills</h3>
              <div className="flex flex-wrap gap-2">
                {parsed.must_have_skills.map((s, i) => (
                  <span key={i} className="badge-blue">{s}</span>
                ))}
              </div>
            </div>
          )}

          {parsed.nice_to_have_skills?.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Nice-to-Have Skills</h3>
              <div className="flex flex-wrap gap-2">
                {parsed.nice_to_have_skills.map((s, i) => (
                  <span key={i} className="badge-green">{s}</span>
                ))}
              </div>
            </div>
          )}

          {parsed.key_responsibilities?.length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Key Responsibilities</h3>
              <ul className="list-disc list-inside text-gray-700 space-y-1">
                {parsed.key_responsibilities.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {parsed.skill_weightage && Object.keys(parsed.skill_weightage).length > 0 && (
            <div className="mt-4">
              <h3 className="text-sm font-medium text-gray-500 mb-2">Skill Weightage</h3>
              <div className="space-y-2">
                {Object.entries(parsed.skill_weightage).map(([skill, weight]) => (
                  <div key={skill} className="flex items-center gap-3">
                    <span className="w-32 text-sm text-gray-700">{skill}</span>
                    <div className="flex-1 bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-brand-600 h-2 rounded-full"
                        style={{ width: `${(weight / 10) * 100}%` }}
                      />
                    </div>
                    <span className="text-sm font-medium text-gray-600">{weight}/10</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {jds.length > 0 && (
        <div className="card">
          <div className="p-5 border-b border-gray-100">
            <h2 className="text-lg font-semibold">Uploaded JDs</h2>
          </div>
          <div className="p-5">
            <div className="space-y-3">
              {jds.map((j) => (
                <div key={j.id} className="flex items-center gap-3 p-3 rounded-lg hover:bg-gray-50">
                  <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">📄</div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate">{j.title}</p>
                    <p className="text-xs text-gray-500">{new Date(j.created_at).toLocaleDateString()}</p>
                  </div>
                  <button
                    onClick={() => navigate('/resume-upload')}
                    className="btn-primary text-sm"
                  >
                    Match Resume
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
