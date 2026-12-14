import React from "react";

interface StatusBadgeProps {
  status: string;
  label: string;
  isPulsing?: boolean;
}

export function StatusBadge({ status, label, isPulsing = false }: StatusBadgeProps) {
  const getColors = () => {
    if (status === 'completed') return 'bg-emerald-50 text-emerald-800 border-emerald-200/80';
    if (status === 'processing') return 'bg-amber-50 text-amber-800 border-amber-200/80';
    if (status === 'sample_collected') return 'bg-indigo-50 text-indigo-800 border-indigo-200/80';
    if (status === 'sample_received') return 'bg-cyan-50 text-cyan-800 border-cyan-200/80';
    if (status === 'sample_rejected') return 'bg-rose-50 text-rose-800 border-rose-200/80';
    if (status === 'verification') return 'bg-violet-50 text-violet-800 border-violet-200/80';
    if (status === 'ready') return 'bg-teal-50 text-teal-800 border-teal-200/80';
    if (status === 'cancelled') return 'bg-rose-50 text-rose-800 border-rose-200/80';
    return 'bg-teal-50 text-teal-800 border-blue-200/80';
  };

  return (
    <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[10px] font-black uppercase tracking-widest rounded-lg border shadow-sm transition-all ${getColors()}`}>
      {isPulsing && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          <span className="absolute inline-flex h-full w-full rounded-full opacity-75 animate-ping ring-2 ring-current bg-current"></span>
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 ring-2 ring-current bg-current"></span>
        </span>
      )}
      <span>{label}</span>
    </div>
  );
}