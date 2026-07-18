import React, { useState, useEffect } from 'react';
import { jd as jdApi } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';
import { FolderKanban, FileText, Archive, RotateCcw, Calendar } from 'lucide-react';

export default function JDManagementPage() {
  const [activeJds, setActiveJds] = useState([]);
  const [archivedJds, setArchivedJds] = useState([]);
  const [tab, setTab] = useState('active');
  const { toast } = useToast();

  const load = async () => {
    try {
      const [activeRes, archivedRes] = await Promise.all([
        jdApi.list(false),
        jdApi.list(true).catch(() => ({ data: [] }))
      ]);
      setActiveJds(activeRes.data);
      setArchivedJds(archivedRes.data);
    } catch (e) {}
  };
  useEffect(() => { load(); }, []);

  const archive = async (id) => {
    try {
      await axios.delete(`/api/v1/jd/${id}`);
      toast('JD archived', 'success');
      load();
    } catch (e) { toast('Failed to archive', 'error'); }
  };

  const restore = async (id) => {
    try {
      await axios.post(`/api/v1/jd/${id}/restore`);
      toast('JD restored', 'success');
      load();
    } catch (e) { toast('Failed to restore', 'error'); }
  };

  const list = tab === 'active' ? activeJds : archivedJds;

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="page-title">JD Management</h1>
        <p className="page-subtitle">Manage your job descriptions</p>
      </div>

      <div className="flex gap-2">
        <button onClick={() => setTab('active')} className={tab === 'active' ? 'btn-primary text-sm' : 'btn-secondary text-sm'}>Active</button>
        <button onClick={() => setTab('archived')} className={tab === 'archived' ? 'btn-primary text-sm' : 'btn-secondary text-sm'}>Archived</button>
      </div>

      {list.length === 0 ? (
        <div className="text-center py-16 text-surface-400">
          <FolderKanban size={40} className="mx-auto mb-3 opacity-50" />
          <p className="text-sm">No JDs found</p>
        </div>
      ) : (
        <div className="space-y-2">
          {list.map(j => (
            <div key={j.id} className="card-hover p-4 flex items-center gap-4">
              <div className="w-9 h-9 bg-blue-50 rounded-lg flex items-center justify-center">
                <FileText size={18} className="text-blue-600" />
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-surface-900 truncate">{j.title}</p>
                <p className="text-xs text-surface-500 flex items-center gap-1 mt-0.5">
                  <Calendar size={11} />
                  {new Date(j.created_at).toLocaleDateString()}
                </p>
              </div>
              {tab === 'active' ? (
                <button onClick={() => archive(j.id)} className="btn-ghost text-sm text-red-600 hover:text-red-700 hover:bg-red-50">
                  <Archive size={14} />
                  Archive
                </button>
              ) : (
                <button onClick={() => restore(j.id)} className="btn-ghost text-sm text-brand-600">
                  <RotateCcw size={14} />
                  Restore
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
