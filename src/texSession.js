import { useCallback, useSyncExternalStore } from "react";
import { item, trashed, toast, S } from "./model";

// The preview belongs to the project, while the permission to compile belongs
// to the mounted editor. No build products are written into the workspace.
const idle = { busy: false };
const sessions = new Map(),
  subscribers = new Set();
const state = (id) => sessions.get(id) || idle;
function subscribe(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}
function change(id, fields) {
  const next = { ...state(id), ...fields };
  sessions.delete(id);
  sessions.set(id, next);
  let bytes = 0;
  for (const [key, s] of [...sessions].reverse()) {
    const size = (s.pdf?.file.size || 0) + 2 * (s.pdf?.source?.length || 0);
    bytes += size;
    if (
      key !== id &&
      !s.busy &&
      (bytes > 48 * 1024 * 1024 || sessions.size > 3)
    )
      sessions.delete(key);
  }
  for (const fn of subscribers) fn();
}
async function compile(id, source) {
  if (state(id).busy) return;
  const job = crypto.randomUUID();
  change(id, { busy: true, job, result: null });
  try {
    const response = await window.desktop("tex:compile", { id: job, source });
    if (state(id).job !== job) return;
    const project = item(id);
    if (!project || trashed(project)) {
      sessions.delete(id);
      return;
    }
    if (!response?.bytes) {
      change(id, {
        result: {
          source,
          error: response?.error || "未生成 PDF",
          line: response?.line,
          detail: response?.detail,
        },
      });
      return;
    }
    const pdf = {
      id: job,
      file: new Blob([response.bytes], { type: "application/pdf" }),
      source,
      page: 1,
      scale: 1,
    };
    change(id, { pdf, result: { source, detail: response.detail } });
    const w = S.wins.find((w) => w.id === "research");
    if (w?.file !== id || w.projectTab !== "latex")
      toast("「" + project.name + "」排版完成");
  } catch {
    if (state(id).job === job)
      change(id, { result: { source, error: "编译服务未响应，请重试。" } });
  } finally {
    if (state(id).job === job) change(id, { busy: false, job: null });
  }
}
export function useTeXSession(id) {
  const session = useSyncExternalStore(subscribe, () => state(id));
  const onPage = useCallback(
    ({ at, scale }) => {
      const pdf = state(id).pdf;
      if (pdf && S.cfg.rememberWork !== false) {
        pdf.page = at;
        pdf.scale = scale;
      }
    },
    [id],
  );
  return {
    ...session,
    onPage,
    build: (source) => compile(id, source),
    stop: () => {
      if (session.job)
        window.desktop("tex:stop", { id: session.job }).catch(() => {});
    },
  };
}
