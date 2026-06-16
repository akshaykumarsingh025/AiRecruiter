import React, { useState, useEffect } from 'react';
import { jd as jdApi } from '../utils/api';
import axios from 'axios';
import { useToast } from '../App';

export default function JDManagementPage() {
  const [activeJds, setActiveJds] = useState([]);
  const [archivedJds, setArchivedJds] = useState([]);
  const [tab, setTab] = useState('active');
  const { toast } = useToast();

  const load = async () => {
    try {
      const a = await jdApi.list();
      setActiveJds(a.data);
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
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">🗂️ JD Management</h1>
      <div className="flex gap-2">
        <button onClick={() => setTab('active')} className={tab === 'active' ? 'btn-primary' : 'btn-secondary'}>Active</button>
        <button onClick={() => setTab('archived')} className={tab === 'archived' ? 'btn-primary' : 'btn-secondary'}>Archived</button>
      </div>
      {list.length === 0 ? <p className="text-gray-400 text-center py-8">No JDs found</p> : (
        <div className="space-y-3">
          {list.map(j => (
            <div key={j.id} className="card p-4 flex items-center gap-4">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">📄</div>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{j.title}</p>
                <p className="text-xs text-gray-500">{new Date(j.created_at).toLocaleDateString()}</p>
              </div>
              {tab === 'active' ? (
                <button onClick={() => archive(j.id)} className="btn-danger text-sm">Archive</button>
              ) : (
                <button onClick={() => restore(j.id)} className="btn-primary text-sm">Restore</button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
