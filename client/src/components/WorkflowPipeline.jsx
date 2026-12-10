import React from 'react';
import {
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
  UserCheck,
  ArrowRight,
} from 'lucide-react';

const STAGES = [
  { key: 'testDesign', label: 'Test Design', page: 'test-design' },
  { key: 'apiTesting', label: 'API Testing', page: 'api-testing' },
  { key: 'uiAutomation', label: 'UI Testing', page: 'ui-automation' },
  { key: 'defectTriage', label: 'Defect Triage', page: 'defects' },
  { key: 'releaseIntelligence', label: 'Release Analysis', page: 'release' },
];

export function WorkflowPipeline({ agentStates = {}, durationSec = 0, onNavigate }) {
  const getIcon = (state) => {
    switch (state) {
      case 'Completed':
        return <CheckCircle2 className="w-4 h-4 text-emerald-400" />;
      case 'Running':
        return <Loader2 className="w-4 h-4 text-blue-400 animate-spin" />;
      case 'Awaiting Human Approval':
        return <UserCheck className="w-4 h-4 text-purple-400" />;
      case 'Failed':
        return <XCircle className="w-4 h-4 text-red-400" />;
      default:
        return <Clock className="w-4 h-4 text-slate-500" />;
    }
  };

  const getTextColor = (state) => {
    switch (state) {
      case 'Completed':
        return 'text-emerald-400';
      case 'Running':
        return 'text-blue-400';
      case 'Awaiting Human Approval':
        return 'text-purple-300';
      case 'Failed':
        return 'text-red-400';
      default:
        return 'text-slate-500';
    }
  };

  return (
    <div className="enterprise-card p-4">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-slate-200">Workflow Progress</h3>
        <span className="text-xs text-slate-400">
          Duration: <strong className="text-slate-200">{durationSec}s</strong>
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {STAGES.map((stage, idx) => {
          const state = agentStates[stage.key] || 'Pending';
          return (
            <React.Fragment key={stage.key}>
              <button
                type="button"
                onClick={() => onNavigate && onNavigate(stage.page)}
                className="flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#090E1A] border border-slate-800/80 hover:border-blue-500/40 hover:bg-[#10182B] transition-colors min-w-[155px] flex-1 text-left cursor-pointer"
                title={`Open ${stage.label}`}
              >
                <div className="w-7 h-7 rounded-full bg-slate-800/80 flex items-center justify-center shrink-0">
                  {getIcon(state)}
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-200 truncate">
                    {stage.label}
                  </div>
                  <div className={`text-[11px] font-medium truncate ${getTextColor(state)}`}>
                    {state}
                  </div>
                </div>
              </button>
              {idx < STAGES.length - 1 && (
                <ArrowRight className="w-4 h-4 text-slate-600 hidden xl:block shrink-0" />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
