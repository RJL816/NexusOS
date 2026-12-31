import { projectSections } from "./workTrail";
import { clock } from "./videoLinks";

// Only Ctrl K uses these fields. Excerpts must never expand files sent to an AI provider.
const index = new WeakMap();
function entries(file) {
  if (index.has(file)) return index.get(file);
  const items = [];
  function add(tab, key, text, title = projectSections[tab], meta = {}) {
    if (!text || !String(text).trim()) return;
    const value = String(text);
    items.push({
      tab,
      key,
      text: value,
      lower: value.toLowerCase(),
      title,
      ...meta,
    });
  }
  if (file.type === "lecture") {
    for (const m of file.markers || [])
      add("marks", m.id, m.body, "课程时间点 · " + clock(m.at), { time: m.at });
  } else {
    add("notes", "text", file.text, "研究笔记");
    add("notes", "conclusion", file.conclusion, "实验结论");
    add("writing", "manuscript", file.manuscript);
    add("latex", "latex", file.latex);
    for (const p of file.plan || [])
      add("home", p.id, p.name, "项目任务", { kind: "plan" });
    for (const q of file.questions || [])
      add("graph", q.id, q.name, "研究问题");
    for (const r of file.runs || [])
      add(
        "raw",
        r.id,
        [r.name, r.value, r.context, r.date].filter((v) => v != null).join(" "),
        "实验记录 · " + r.name,
      );
    for (const e of file.evidence || [])
      add(
        "evidence",
        e.id,
        [e.title, e.quote, e.note].filter(Boolean).join(" "),
        "文献证据 · 第 " + e.page + " 页",
      );
    for (const p of file.papers || []) {
      add(
        "papers",
        p.key,
        [p.title, p.authors, p.year, p.doi].filter(Boolean).join(" "),
        "论文库",
      );
      add("papers", p.key, p.abstract, "摘要 · " + p.title, {
        details: "abstract",
      });
      add("papers", p.key, p.notes, "阅读笔记 · " + p.title, {
        details: "notes",
      });
      for (const [pos, h] of (p.highlights || []).entries())
        add(
          "papers",
          p.key,
          [h.text, h.note].filter(Boolean).join(" "),
          "论文高亮 · 第 " + h.page + " 页",
          { details: "highlights", pos },
        );
    }
    const slides = Array.isArray(file.meetingSlides) ? file.meetingSlides : [];
    for (const [pos, s] of slides.entries()) {
      if (!s) continue;
      const name = "组会汇报 · 第 " + (pos + 1) + " 页";
      add("meeting", "title", s.title, name, { pos });
      add("meeting", "body", s.body, name, { pos });
    }
    for (const [start, w] of Object.entries(file.weekly || {})) {
      if (!w) continue;
      add("weekly", "issue", w.issue, start + " · 遇到的问题", { start });
      add("weekly", "next", w.next, start + " · 下周计划", { start });
    }
    for (const [pos, q] of [file.lastInquiry, ...(file.inquiries || [])]
      .filter(Boolean)
      .entries()) {
      add("assistant", "answer", [q.q, q.text].join(" "), "历史问答", { pos });
    }
  }
  index.set(file, items);
  return items;
}
export function searchWork(files, word) {
  const out = [];
  const term = word.trim().toLowerCase();
  if (!term) return out;
  for (const file of files) {
    if (!["research", "lecture"].includes(file.type)) continue;
    let perFile = 0;
    for (const row of entries(file)) {
      const offset = row.lower.indexOf(term);
      if (offset < 0) continue;
      const { title, tab, text, lower, ...meta } = row;
      const start = Math.max(0, offset - 21);
      const snippet =
        (start ? "…" : "") +
        text.slice(start, offset + term.length + 56).replace(/\s+/g, " ");
      out.push({
        id: file.type,
        project: file.id,
        name: title,
        sub: file.name,
        excerpt: snippet,
        tab,
        meta: { ...meta, term },
      });
      if (out.length >= 50) return out;
      if (++perFile >= 12) break;
    }
  }
  return out;
}
