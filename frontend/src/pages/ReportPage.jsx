import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { report as reportApi } from '../utils/api';
import { useToast } from '../App';
import axios from 'axios';

export default function ReportPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [reportData, setReportData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [showEmail, setShowEmail] = useState(false);
  const [emailDraft, setEmailDraft] = useState('');

  useEffect(() => { loadReport(); }, [sessionId]);

  const loadReport = async () => {
    setLoading(true);
    try {
      const res = await reportApi.get(sessionId);
      if (res.data.report) setReportData(res.data);
      else await generateReport();
    } catch (e) { await generateReport(); }
  };

  const generateReport = async () => {
    setGenerating(true);
    try {
      const res = await reportApi.generate(sessionId);
      setReportData({ report: res.data.report, recommendation: res.data.report.recommendation, confidence_score: res.data.report.confidence_score });
      toast('Report generated!', 'success');
    } catch (e) { toast('Report generation failed', 'error'); }
    finally { setGenerating(false); setLoading(false); }
  };

  const fetchEmailDraft = async () => {
    try {
      const res = await axios.get(`/api/v1/report/${sessionId}/email`);
      setEmailDraft(res.data.email_draft + `\n\n--\nSent via AI Recruiter Copilot`);
      setShowEmail(true);
    } catch (e) { toast('Failed to get email draft', 'error'); }
  };

  const copyEmail = () => {
    navigator.clipboard.writeText(emailDraft);
    toast('Email copied!', 'success');
  };

  const recColor = {
    'Strongly Recommend': 'bg-green-100 text-green-800 border-green-200',
    'Recommend': 'bg-blue-100 text-blue-800 border-blue-200',
    'Borderline': 'bg-yellow-100 text-yellow-800 border-yellow-200',
    'Do Not Recommend': 'bg-red-100 text-red-800 border-red-200',
  };

  if (loading || generating) return <div className="text-center py-12"><div className="animate-spin h-8 w-8 border-4 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" /><p>{generating ? 'Generating report...' : 'Loading...'}</p></div>;

  const report = reportData?.report;
  if (!report) return <div className="text-center py-12"><p className="text-gray-500">No report</p><button onClick={() => navigate(-1)} className="btn-secondary mt-4">Back</button></div>;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">📋 Candidate Evaluation Report</h1>
        <div className="flex gap-2">
          <button onClick={() => window.open(`/api/v1/report/${sessionId}/pdf`, '_blank')} className="btn-primary">📄 Download PDF</button>
          <button onClick={() => { navigator.clipboard.writeText(`Candidate: ${report.candidate_summary}\n\nRecommendation: ${report.recommendation}\nConfidence: ${report.confidence_score}/100`); toast('Copied!', 'success'); }} className="btn-secondary">📋 Copy</button>
          <button onClick={fetchEmailDraft} className="btn-secondary">✉️ Email Draft</button>
          <button onClick={() => navigate(-1)} className="btn-secondary">← Back</button>
        </div>
      </div>

      {showEmail && (
        <div className="card p-5 border-blue-200 bg-blue-50">
          <h3 className="font-semibold mb-2">✉️ Email Draft</h3>
          <textarea value={emailDraft} onChange={e => setEmailDraft(e.target.value)} className="input-field h-40 font-mono text-sm" />
          <div className="flex gap-2 mt-2">
            <button onClick={copyEmail} className="btn-primary">📋 Copy</button>
            <button onClick={() => { window.location.href = `mailto:?subject=Candidate Evaluation Report&body=${encodeURIComponent(emailDraft)}`; }} className="btn-secondary">📧 Open in Mail</button>
            <button onClick={() => setShowEmail(false)} className="btn-secondary">Close</button>
          </div>
        </div>
      )}

      <div className="card p-8">
        <div className="flex items-start justify-between mb-6">
          <div>
            <h2 className="text-xl font-semibold">Candidate Summary</h2>
            <p className="text-gray-600 mt-2">{report.candidate_summary}</p>
          </div>
          <div className={`inline-flex items-center px-4 py-2 rounded-lg border text-lg font-semibold ${recColor[report.recommendation] || 'bg-gray-100'}`}>{report.recommendation}</div>
        </div>

        <div className="mb-6">
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-gray-500">Confidence</span>
            <div className="flex-1 bg-gray-200 rounded-full h-4 max-w-xs"><div className="h-4 rounded-full bg-brand-600" style={{ width: `${report.confidence_score}%` }} /></div>
            <span className="text-lg font-bold">{report.confidence_score}/100</span>
          </div>
        </div>

        {report.primary_skills?.length > 0 && (
          <div className="mb-6">
            <h3 className="text-sm font-medium text-gray-500 mb-3">Primary Skills</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              {report.primary_skills.map((s, i) => <div key={i} className="flex justify-between p-3 bg-gray-50 rounded-lg"><span className="font-medium">{s.skill}</span><span className="text-sm text-gray-500">{s.years}y</span></div>)}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
          {report.strengths?.length > 0 && (
            <div><h3 className="text-sm font-medium text-gray-500 mb-3">✓ Strengths</h3><div className="space-y-2">{report.strengths.map((s, i) => <div key={i} className="flex items-start gap-2 p-3 bg-green-50 rounded-lg"><span className="text-green-500">✓</span><span className="text-sm">{s}</span></div>)}</div></div>
          )}
          {report.concerns?.length > 0 && (
            <div><h3 className="text-sm font-medium text-gray-500 mb-3">✗ Concerns</h3><div className="space-y-2">{report.concerns.map((c, i) => <div key={i} className="flex items-start gap-2 p-3 bg-red-50 rounded-lg"><span className="text-red-500">✗</span><span className="text-sm">{c}</span></div>)}</div></div>
          )}
        </div>

        {report.recommendation_rationale && <div className="p-4 bg-brand-50 rounded-lg border border-brand-100"><h3 className="text-sm font-medium text-brand-700 mb-2">Rationale</h3><p className="text-sm">{report.recommendation_rationale}</p></div>}
      </div>
    </div>
  );
}
