import React from 'react';

export default function Toast({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-2">
      {toasts.map(t => (
        <div key={t.id} className={`px-4 py-3 rounded-lg shadow-lg text-white text-sm font-medium transition-all animate-slide-up ${
          t.type === 'success' ? 'bg-green-600' :
          t.type === 'error' ? 'bg-red-600' :
          'bg-brand-600'
        }`}>
          {t.msg}
        </div>
      ))}
    </div>
  );
}
