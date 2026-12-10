import React from 'react';

const STYLE_MAP = {
  // Verdicts
  GO: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  'NO-GO': 'bg-red-500/15 text-red-400 border-red-500/30',
  'GO WITH RISKS': 'bg-amber-500/15 text-amber-400 border-amber-500/30',

  // Agent & Execution States
  Completed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  passed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  Approved: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',

  Running: 'bg-blue-500/15 text-blue-400 border-blue-500/30 animate-pulse',
  'Awaiting Human Approval': 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  'Awaiting QA Lead Approval': 'bg-purple-500/15 text-purple-300 border-purple-500/35',
  'Approved & Sent to Developer': 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  'Rejected / Closed': 'bg-red-500/15 text-red-400 border-red-500/30',
  Pending: 'bg-slate-500/15 text-slate-300 border-slate-500/30',

  Failed: 'bg-red-500/15 text-red-400 border-red-500/30',
  failed: 'bg-red-500/15 text-red-400 border-red-500/30',
  Rejected: 'bg-red-500/15 text-red-400 border-red-500/30',
  skipped: 'bg-amber-500/15 text-amber-300 border-amber-500/30',

  // Severities
  Critical: 'bg-red-500/20 text-red-300 border-red-500/40',
  High: 'bg-orange-500/15 text-orange-300 border-orange-500/35',
  Medium: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Low: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',

  // Classifications
  'Product Bug': 'bg-red-500/15 text-red-300 border-red-500/30',
  'Test Automation Issue': 'bg-purple-500/15 text-purple-300 border-purple-500/30',
  'Environment Issue': 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  'Test Data Issue': 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
};

export function StatusBadge({ value, className = '' }) {
  const style =
    STYLE_MAP[value] || 'bg-slate-700/40 text-slate-300 border-slate-600/40';
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border whitespace-nowrap ${style} ${className}`}
    >
      {value || 'Unknown'}
    </span>
  );
}
