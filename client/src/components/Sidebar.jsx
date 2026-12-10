import React from 'react';
import {
  LayoutDashboard,
  Workflow,
  FileCode2,
  ServerCog,
  MonitorCheck,
  Bug,
  ShieldCheck,
  History,
  BarChart3,
  Settings,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'workflow', label: 'AI Workflow', icon: Workflow },
  { id: 'test-design', label: 'Test Design Studio', icon: FileCode2 },
  { id: 'api-testing', label: 'API Testing', icon: ServerCog },
  { id: 'ui-automation', label: 'UI Automation', icon: MonitorCheck },
  { id: 'defects', label: 'Defect Intelligence', icon: Bug },
  { id: 'release', label: 'Release Readiness', icon: ShieldCheck },
  { id: 'history', label: 'Execution History', icon: History },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ activePage, onNavigate, geminiConfigured, mobileOpen, onCloseMobile }) {
  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 lg:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-64 shrink-0 bg-[#090E1A] border-r border-slate-800/80 flex flex-col transition-transform duration-200 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-100">
                Agentic QA
              </div>
              <div className="text-[11px] text-cyan-400 font-medium">
                Release Intelligence
              </div>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden text-slate-400 hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  onNavigate(item.id);
                  onCloseMobile();
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-600/15 text-blue-400 border border-blue-500/30'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-400' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 space-y-3 border-t border-slate-800/80">
          <div
            className={`p-3.5 rounded-xl border ${
              geminiConfigured
                ? 'bg-purple-950/30 border-purple-500/30'
                : 'bg-slate-900/80 border-amber-500/30'
            }`}
          >
            <div className="flex items-center gap-2 mb-1">
              <Sparkles
                className={`w-4 h-4 ${
                  geminiConfigured ? 'text-purple-400' : 'text-amber-400'
                }`}
              />
              <span className="text-xs font-semibold text-slate-100">
                {geminiConfigured ? 'Groq AI Connected' : 'Groq AI Key Not Set'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400 leading-snug">
              {geminiConfigured
                ? '5 specialized agents ready for structured analysis.'
                : 'Running in deterministic mode. Configure key in Settings.'}
            </p>
          </div>

          <div className="flex items-center gap-3 px-2 py-1.5">
            <div className="w-8 h-8 rounded-full bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-300">
              <UserCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-200 truncate">QA Lead</div>
              <div className="text-[11px] text-slate-500 truncate">HITL Governance</div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
