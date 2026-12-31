import { useSyncExternalStore, useState } from "react";

// The editor can unmount when a different notebook is opened. Retain only
// authorised runtime state, never another CodeMirror tree, output or workspace.
const sessions = new Map();
const listeners = new Set();
let snapshot = [];
const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const current = () => snapshot;
export const usePythonSessions = () => useSyncExternalStore(subscribe, current);
export const sessionFor = (id) => sessions.get(id);
export const maxSessions = 3;

export function useBookRuntime(id) {
  const [runtime] = useState(
    () =>
      sessionFor(id) || {
        id,
        running: "",
        loaded: false,
        generation: 0,
        busy: { current: false },
        trusted: { current: false },
        trace: { current: null },
      },
  );
  return runtime;
}
export function notifySessions() {
  snapshot = [...sessions.values()];
  listeners.forEach((fn) => fn());
}
export function keepSession(runtime, projectId) {
  if (!sessions.has(runtime.id) && sessions.size >= maxSessions) return false;
  runtime.projectId = projectId;
  sessions.set(runtime.id, runtime);
  notifySessions();
  return true;
}
export function releaseSession(id, { notify = true, forget = true } = {}) {
  const runtime = sessions.get(id);
  if (!runtime) return;
  sessions.delete(id);
  runtime.generation++;
  runtime.loaded = false;
  runtime.running = "";
  runtime.trace.current = null;
  runtime.busy.current = false;
  if (forget) runtime.trusted.current = false;
  if (notify) window.desktop?.("python:close", { bookId: id }).catch(() => {});
  notifySessions();
}
export function releaseAll() {
  for (const id of sessions.keys()) releaseSession(id, { notify: false });
}
export function pruneSessions(keep) {
  for (const id of sessions.keys()) if (!keep(id)) releaseSession(id);
}
