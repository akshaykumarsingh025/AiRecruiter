import React from 'react';
import { CheckCircle, XCircle, Info, X } from 'lucide-react';

const config = {
  success: { icon: CheckCircle, bg: 'bg-green-50 border-green-200 text-green-800', IconColor: 'text-green-500' },
  error: { icon: XCircle, bg: 'bg-red-50 border-red-200 text-red-800', IconColor: 'text-red-500' },
  info: { icon: Info, bg: 'bg-blue-50 border-blue-200 text-blue-800', IconColor: 'text-blue-500' },
};

export default function Toast({ toasts, onRemove }) {
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 space-y-2">
      {toasts.map(t => {
        const c = config[t.type] || config.info;
        const Icon = c.icon;
        return (
          <div key={t.id} className={`flex items-start gap-3 px-4 py-3 rounded-lg border shadow-elevated text-sm font-medium animate-slide-up min-w-[300px] max-w-md ${c.bg}`}>
            <Icon size={18} className={`mt-0.5 flex-shrink-0 ${c.IconColor}`} />
            <span className="flex-1">{t.msg}</span>
            {onRemove && (
              <button onClick={() => onRemove(t.id)} className="flex-shrink-0 opacity-60 hover:opacity-100">
                <X size={14} />
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
