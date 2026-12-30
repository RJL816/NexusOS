import { useState, useSyncExternalStore } from "react";
import { CloudCheck, CloudOff, NotebookPen } from "lucide-react";
import { S, item, live, patch, trashed, ask, toast } from "./model";

const states = new Map(),
  subs = new Set(),
  stamps = new Map();
const listeners = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
function status(id, text) {
  if (states.get(id) === text) return;
  states.set(id, text);
  for (const f of subs) f();
}
const linked = (p) => p?.papers?.filter((x) => x.source === "original") || [];
const snapshot = (p) => JSON.stringify({ ...p, syncedAt: 0 });
let running = false;
async function poll() {
  if (running || !S.ready || !window.desktop) return;
  running = true;
  try {
    const active = live().filter(
      (p) => p.type === "research" && !p.paperPaused && linked(p).length,
    );
    const ids = new Set(active.map((p) => p.id));
    for (const key of stamps.keys()) if (!ids.has(key)) stamps.delete(key);
    for (const p of active) {
      const rows = linked(p);
      const updates = new Map();
      const old = stamps.get(p.id),
        next = [];
      let partial = false;
      try {
        for (let j = 0; j < rows.length; j += 50) {
          const slice = rows.slice(j, j + 50);
          const prev = old?.[j / 50];
          const stamp =
            prev?.rows.every((r, k) => r === slice[k]) &&
            prev.rows.length === slice.length
              ? prev.value
              : null;
          const result = await window.desktop("paper:watch", {
            refs: slice.map(({ id, key }) => ({ id, key })),
            stamp,
          });
          if (!result?.ok) throw Error(result?.error || "暂时无法连接原库");
          if (result.papers) {
            if (result.papers.length !== slice.length) partial = true;
            for (const paper of result.papers) updates.set(paper.key, paper);
          } else if (prev?.partial) partial = true;
          next.push({
            rows: slice,
            value: result.stamp,
            partial: result.papers
              ? result.papers.length !== slice.length
              : prev?.partial,
          });
        }
        const cur = item(p.id);
        if (!cur || trashed(cur) || cur.paperPaused || cur.papers !== p.papers)
          continue;
        let changed = false;
        const papers = cur.papers.map((r) => {
          const fresh = updates.get(r.key);
          if (!fresh || snapshot(fresh) === snapshot(r)) return r;
          changed = true;
          return { ...fresh, syncedAt: Date.now() };
        });
        if (changed) patch(p.id, { papers });
        stamps.set(p.id, next);
        status(
          p.id,
          partial ? "部分文献已移除或原库已切换，项目中的副本已保留。" : "",
        );
      } catch (e) {
        status(p.id, e.message);
      }
    }
  } finally {
    running = false;
  }
}
if (typeof window !== "undefined" && window.desktop) {
  setInterval(poll, 5000);
  window.addEventListener("focus", poll);
  setTimeout(poll, 1200);
}

const jobs = new Map();
function updateDraft(id, key, value, papers) {
  const p = item(id);
  if (!p || trashed(p)) return;
  const drafts = { ...p.paperDrafts };
  if (value) drafts[key] = value;
  else delete drafts[key];
  patch(id, { paperDrafts: drafts, ...(papers ? { papers } : {}) });
}
function draftKey(p, field) {
  return p.key + "/" + field;
}
export function hasDraft(project, paper) {
  return Object.keys(project.paperDrafts || {}).some((x) =>
    x.startsWith(paper.key + "/"),
  );
}

function schedule(projectId, paper, field, draft) {
  const key = draftKey(paper, field);
  const index = projectId + "/" + key;
  const job = jobs.get(index) || {};
  jobs.set(index, job);
  clearTimeout(job.timer);
  updateDraft(projectId, key, draft);
  const run = async () => {
    if (job.writing || jobs.get(index) !== job) return;
    const project = item(projectId);
    const pending = project?.paperDrafts?.[key];
    if (
      !project ||
      trashed(project) ||
      project.paperPaused ||
      !project.papers.some((r) => r.key === paper.key) ||
      !pending ||
      pending !== job.pending ||
      pending.error ||
      pending.conflict
    ) {
      jobs.delete(index);
      return;
    }
    job.writing = true;
    let result;
    try {
      result = await window.desktop("paper:write", {
        id: paper.id,
        key: paper.key,
        field,
        created: pending.created,
        base: pending.base,
        text: pending.text,
      });
    } catch {
      result = { ok: false, error: "写入未确认，请检查文献库。" };
    }
    job.writing = false;
    const cur = item(projectId),
      latest = cur?.paperDrafts?.[key];
    if (!cur || trashed(cur) || !latest || latest !== job.pending) {
      jobs.delete(index);
      return;
    }
    if (!result?.ok || result.conflict) {
      jobs.delete(index);
      updateDraft(projectId, key, {
        ...latest,
        error: result?.error || "原库内容已有变化，未覆盖。",
        conflict: !!result?.conflict,
        current: result?.current,
      });
      toast("原库未写回，草稿已留在论文库");
      void poll();
      return;
    }
    const papers = cur.papers.map((r) =>
      r.key !== paper.key
        ? r
        : {
            ...r,
            syncedAt: Date.now(),
            ...(field === "notes"
              ? { notes: pending.text }
              : {
                  highlights: r.highlights.map((h) =>
                    h.id === field && h.created_at === pending.created
                      ? { ...h, note: pending.text }
                      : h,
                  ),
                }),
          },
    );
    const more =
      latest.text !== pending.text ? { ...latest, base: pending.text } : null;
    jobs.delete(index);
    updateDraft(projectId, key, more, papers);
    if (more) schedule(projectId, paper, field, more);
  };
  job.pending = draft;
  job.timer = setTimeout(run, 780);
}
export function PaperStatus({ project }) {
  const error = useSyncExternalStore(listeners, () => states.get(project.id));
  const paused = project.paperPaused;
  const n = Object.keys(project.paperDrafts || {}).length;
  return (
    <>
      <div className="flex">
        <strong>
          {paused ? <CloudOff size={15} /> : <CloudCheck size={15} />}{" "}
          {paused ? "已暂停" : error ? "等待重连" : "自动双向同步"} ·{" "}
          {linked(project).length} 篇
        </strong>
        <div>
          {paused
            ? "保留项目副本，恢复后自动检查原库。"
            : error ||
              "笔记和高亮批注写回原库，题录自动更新。收为证据的摘录独立保留。"}
        </div>
        {!!n && <div className="piPending">有 {n} 处草稿待同步</div>}
      </div>
      <button
        onClick={() => {
          patch(project.id, { paperPaused: !paused });
          if (paused) void poll();
        }}
      >
        {paused ? "恢复自动同步" : "暂停"}
      </button>
    </>
  );
}

export function PaperEditor({ project, paper, mark }) {
  const field = mark?.id ?? "notes",
    key = draftKey(paper, field),
    pending = project.paperDrafts?.[key];
  const [open, toggle] = useState(false);
  const value = mark ? mark.note || "" : paper.notes || "";
  const label = mark ? "高亮批注" : "阅读笔记";
  const active = !project.paperPaused && jobs.has(project.id + "/" + key);
  const paused = project.paperPaused;
  if (mark && !mark.id) return <small>{value}</small>;
  if (!open && !pending)
    return (
      <>
        {value && (mark ? <small>{value}</small> : <p>{value}</p>)}
        <button disabled={paused} onClick={() => toggle(true)}>
          <NotebookPen size={14} />
          {value ? "编辑" : "添加"}
          {label}
        </button>
      </>
    );
  const save = (text, base) =>
    schedule(project.id, paper, field, {
      base,
      text,
      created: mark?.created_at,
    });
  return (
    <div className="piEdit">
      <textarea
        rows={mark ? 3 : 6}
        aria-label={"原库" + label}
        disabled={paused}
        value={pending?.text ?? value}
        onChange={(e) => {
          const text = e.target.value;
          if (pending?.conflict)
            updateDraft(project.id, key, { ...pending, text });
          else save(text, pending?.base ?? value);
        }}
      />
      <div className="piEditBar">
        <small>
          {pending?.error ||
            (pending
              ? active
                ? "正在自动保存…"
                : "本机草稿尚未写回"
              : "已与原库同步 · 写回前自动备份")}
        </small>
        {!pending && <button onClick={() => toggle(false)}>完成</button>}
        {!!pending && !active && (
          <button
            onClick={async () => {
              if (
                await ask(
                  "放弃这份本机草稿？",
                  null,
                  "保留 PaperInsight 原库版本。",
                )
              ) {
                updateDraft(project.id, key, null);
                toggle(false);
                void poll();
              }
            }}
          >
            放弃草稿
          </button>
        )}
        {pending && !active && !pending.conflict && (
          <button
            disabled={paused}
            onClick={() => save(pending.text, pending.base)}
          >
            重试同步
          </button>
        )}
      </div>
      {pending?.conflict && (
        <div className="piConflict">
          <strong>原库版本</strong>
          <p>{pending.current || "（空白）"}</p>
          <button
            disabled={paused}
            onClick={() =>
              save(pending.current + "\n\n" + pending.text, pending.current)
            }
          >
            保留两份并合并
          </button>
          <button
            disabled={paused}
            onClick={async () => {
              if (
                await ask(
                  "以编辑框内容替换原库版本？",
                  null,
                  "会先备份原库版本。如有新的修改将再次停止写入。",
                )
              )
                save(pending.text, pending.current);
            }}
          >
            使用编辑框版本
          </button>
        </div>
      )}
    </div>
  );
}
