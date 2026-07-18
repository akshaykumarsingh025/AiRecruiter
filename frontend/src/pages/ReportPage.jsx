import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { report as reportApi } from '../utils/api';
import { useToast } from '../App';
import axios from 'axios';
import { FileText, Copy, Mail, ArrowLeft, Download, CheckCircle, XCircle, AlertTriangle } from 'lucide-react';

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
      setEmailDraft(res.data.email_draft + `\n\n--\nSent via Recruiter Copilot`);
      setShowEmail(true);
    } catch (e) { toast('Failed to get email draft', 'error'); }
  };

  const copyEmail = () => {
    navigator.clipboard.writeText(emailDraft);
    toast('Email copied!', 'success');
  };

  const recColor = {
    'Strongly Recommend': 'badge-success text-sm font-semibold px-4 py-1.5',
    'Recommend': 'badge-info text-sm font-semibold px-4 py-1.5',
    'Borderline': 'badge-warning text-sm font-semibold px-4 py-1.5',
    'Do Not Recommend': 'badge-danger text-sm font-semibold px-4 py-1.5',
  };

  if (loading || generating) return (
    <div className="text-center py-16">
      <div className="animate-spin h-6 w-6 border-2 border-brand-600 border-t-transparent rounded-full mx-auto mb-3" />
      <p className="text-sm text-surface-500">{generating ? 'Generating report...' : 'Loading...'}</p>
    </div>
  );

  const report = reportData?.report;
  if (!report) return (
    <div className="text-center py-16">
      <p className="text-sm text-surface-500">No report available</p>
      <button onClick={() => navigate(-1)} className="btn-secondary mt-4">Back</button>
    </div>
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="page-title">Candidate Evaluation Report</h1>
          <p className="page-subtitle">Comprehensive AI-powered candidate assessment</p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => window.open(`/api/v1/report/${sessionId}/pdf`, '_blank')} className="btn-primary text-sm">
            <Download size={14} />
            PDF
          </button>
          <button onClick={() => { navigator.clipboard.writeText(`Candidate: ${report.candidate_summary}\n\nRecommendation: ${report.recommendation}\nConfidence: ${report.confidence_score}/100`); toast('Copied!', 'success'); }} className="btn-ghost text-sm">
            <Copy size={14} />
          </button>
          <button onClick={fetchEmailDraft} className="btn-ghost text-sm">
            <Mail size={14} />
          </button>
          <button onClick={() => navigate(-1)} className="btn-ghost text-sm">
            <ArrowLeft size={14} />
          </button>
        </div>
      </div>

      {showEmail && (
        <div className="card p-5 border-blue-200 bg-blue-50/50 animate-slide-up">
          <div className="flex items-center gap-2 mb-3">
            <Mail size={16} className="text-blue-600" />
            <h3 className="text-sm font-semibold text-blue-800">Email Draft</h3>
          </div>
          <textarea value={emailDraft} onChange={e => setEmailDraft(e.target.value)} className="input-field h-40 font-mono text-sm" />
          <div className="flex gap-2 mt-2">
            <button onClick={copyEmail} className="btn-primary text-sm"><Copy size={14} /> Copy</button>
            <button onClick={() => { window.location.href = `mailto:?subject=Candidate Evaluation Report&body=${encodeURIComponent(emailDraft)}`; }} className="btn-secondary text-sm"><Mail size={14} /> Open in Mail</button>
            <button onClick={() => setShowEmail(false)} className="btn-ghost text-sm">Close</button>
          </div>
        </div>
      )}

      <div className="card p-6 lg:p-8 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex-1">
            <h2 className="text-base font-semibold text-surface-900 mb-2">Candidate Summary</h2>
            <p className="text-sm text-surface-600 leading-relaxed">{report.candidate_summary}</p>
          </div>
          <span className={recColor[report.recommendation] || 'badge-neutral'}>{report.recommendation}</span>
        </div>

        <div>
          <div className="flex items-center gap-4">
            <span className="text-sm font-medium text-surface-500">Confidence</span>
            <div className="flex-1 progress-bar max-w-xs">
              <div className="progress-fill bg-brand-500" style={{ width: `${report.confidence_score}%` }} />
            </div>
            <span className="text-base font-bold text-surface-900">{report.confidence_score}/100</span>
          </div>
        </div>

        {report.primary_skills?.length > 0 && (
          <div>
            <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-3">Primary Skills</h3>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {report.primary_skills.map((s, i) => (
                <div key={i} className="flex justify-between items-center p-3 bg-surface-50 rounded-lg">
                  <span className="text-sm font-medium text-surface-900">{s.skill}</span>
                  <span className="text-xs text-surface-500">{s.years}y</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {report.strengths?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Strengths</h3>
              <div className="space-y-1.5">
                {report.strengths.map((s, i) => (
                  <div key={i} className="flex items-start gap-2 p-2.5 bg-emerald-50 rounded-lg border border-emerald-100">
                    <CheckCircle size={14} className="text-emerald-500 mt-0.5 flex-shrink-0" />
                    <span className="text-sm text-surface-700">{s}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          {report.concerns?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-surface-500 uppercase tracking-wider mb-2.5">Concerns</h3>
              <div className="space-y-1.5">
                {report.concerns.map((c, i) => (
                  <div key={i} className="flex items-start gap-2 p-2.5 bg-red-50 rounded-lg border border-red-100">
                    <XCircle size={14} className="text-red-500 mt-0.5 flex-shrink-0" />
                    <span className="text-sm text-surface-700">{c}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {report.recommendation_rationale && (
          <div className="p-4 bg-brand-50 rounded-lg border border-brand-100">
            <h3 className="text-xs font-semibold text-brand-700 mb-1.5">Recommendation Rationale</h3>
            <p className="text-sm text-surface-700 leading-relaxed">{report.recommendation_rationale}</p>
          </div>
        )}
      </div>
    </div>
  );
}
