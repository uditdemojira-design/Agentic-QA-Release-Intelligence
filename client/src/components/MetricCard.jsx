import React from 'react';

export function MetricCard({ title, value, subtitle, icon: Icon, accent = 'blue', onClick }) {
  const accentMap = {
    blue: 'bg-blue-500/15 text-blue-400 border-blue-500/30',
    green: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    red: 'bg-red-500/15 text-red-400 border-red-500/30',
    amber: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
    purple: 'bg-purple-500/15 text-purple-400 border-purple-500/30',
    cyan: 'bg-cyan-500/15 text-cyan-400 border-cyan-500/30',
  };

  const Tag = onClick ? 'button' : 'div';

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`enterprise-card-hover p-4 flex items-center justify-between gap-4 text-left w-full ${
        onClick ? 'cursor-pointer' : ''
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div
          className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
            accentMap[accent] || accentMap.blue
          }`}
        >
          {Icon && <Icon className="w-5 h-5" />}
        </div>
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-400">{title}</div>
          <div className="text-2xl font-bold text-slate-100 tracking-tight">{value}</div>
          {subtitle && (
            <div className="text-xs text-slate-400 mt-0.5 truncate">{subtitle}</div>
          )}
        </div>
      </div>
    </Tag>
  );
}
