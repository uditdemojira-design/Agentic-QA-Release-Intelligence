import { spawn } from 'child_process';

// Tracks active child processes keyed by runId so they can be terminated on demand
const activeProcesses = new Map();
const terminatedRuns = new Set();

export function registerRunProcess(runId, child) {
  terminatedRuns.delete(runId);
  activeProcesses.set(runId, child);
}

export function unregisterRunProcess(runId) {
  activeProcesses.delete(runId);
}

export function markRunTerminated(runId) {
  terminatedRuns.add(runId);
  const child = activeProcesses.get(runId);
  if (child && child.pid) {
    try {
      if (process.platform === 'win32') {
        spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { shell: true });
      } else {
        child.kill('SIGTERM');
      }
    } catch {
      // ignore kill errors if process already exited
    }
    activeProcesses.delete(runId);
    return true;
  }
  return false;
}

export function isRunTerminated(runId) {
  return terminatedRuns.has(runId);
}

export function clearRunTerminated(runId) {
  terminatedRuns.delete(runId);
}
