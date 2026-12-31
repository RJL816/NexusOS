// Device-local navigation only. Keep document text and PDFs in the workspace.
// In particular, background writes must not reorder intentional visits.
const key = "nexus:recent-work:1";
export const projectSections = {
  home: "项目概览",
  files: "项目资料",
  notes: "研究笔记",
  assistant: "科研助手",
  papers: "论文库",
  evidence: "文献证据",
  graph: "知识图谱",
  lab: "实验本",
  results: "结果对比",
  raw: "原始数据",
  writing: "论文写作",
  latex: "LaTeX",
  weekly: "科研周报",
  meeting: "组会汇报",
};
export const sectionOf = (name) =>
  Object.hasOwn(projectSections, name) ? name : "results";

export function readTrail() {
  try {
    const list = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(list))
      return list
        .filter(
          (r) =>
            r &&
            typeof r.id === "string" &&
            typeof r.kind === "string" &&
            Number.isFinite(r.at),
        )
        .slice(0, 48);
  } catch {}
  return [];
}
export function storeTrail(next) {
  try {
    if (next.length) localStorage.setItem(key, JSON.stringify(next));
    else {
      localStorage.removeItem(key);
      localStorage.removeItem(readingKey);
      localStorage.removeItem(editorKey);
    }
  } catch {}
  return next;
}
export function visit(w, prior, find) {
  if (!w || w.min || w.quickReview) return prior;
  if (w.id === "insight" && String(w.paperRef?.key).startsWith("original:")) {
    const project = find(w.projectId);
    if (
      project?.type !== "research" ||
      project.deleted ||
      !project.papers?.some((p) => p.key === w.paperRef.key)
    )
      return prior;
    const old = prior.find((r) => r.id === project.id);
    const entry = {
      ...old,
      id: project.id,
      kind: "research",
      paper: w.paperRef.key,
      tab: sectionOf(w.returnTab),
      at: Date.now(),
    };
    return storeTrail(
      [entry, ...prior.filter((r) => r.id !== entry.id)].slice(0, 48),
    );
  }
  if (!w.file) return prior;
  const f = find(w.file);
  if (!f || f.type !== w.id || f.type === "folder" || f.deleted || f.catalog)
    return prior;
  const id = f.id,
    kind = f.type;
  const tab = kind === "research" ? sectionOf(w.projectTab) : undefined;
  const old = prior.find((r) => r.id === id);
  const context = find(w.projectId || f.researchId);
  const project =
    kind === "notebook" &&
    context?.type === "research" &&
    context.refs?.includes(id)
      ? context.id
      : undefined;
  const graph =
    tab === "graph"
      ? w.graphAnchor?.project === id
        ? w.graphAnchor.id
        : "project"
      : old?.graph;
  const head = prior[0];
  if (
    head?.id === id &&
    !head.paper &&
    head.tab === tab &&
    head.graph === graph &&
    head.project === project
  )
    return prior;
  const entry = { id, kind, tab, graph, project, at: Date.now() };
  return storeTrail([entry, ...prior.filter((r) => r.id !== id)].slice(0, 48));
}
export function resumeProject(trail, id) {
  const old = trail.find((r) => r.id === id && r.kind === "research");
  return {
    projectTab: sectionOf(old?.tab),
    graphAnchor:
      typeof old?.graph === "string" ? { project: id, id: old.graph } : null,
    inquiryFocus: null,
    focusRun: null,
    destination: null,
  };
}

const readingKey = "nexus:paper-pages:1";
function readings() {
  try {
    const data = JSON.parse(localStorage.getItem(readingKey));
    if (Array.isArray(data))
      return data
        .filter((r) => r && Number.isSafeInteger(r.page) && r.page > 0)
        .slice(0, 150);
  } catch {}
  return [];
}
export function lastPage(project, key) {
  return readings().find((r) => r.project === project && r.key === key)?.page;
}
export function rememberPage(project, key, page) {
  if (!project || !key || !Number.isSafeInteger(page) || page <= 0) return;
  const list = readings().filter((r) => r.project !== project || r.key !== key);
  try {
    localStorage.setItem(
      readingKey,
      JSON.stringify([{ project, key, page }, ...list].slice(0, 150)),
    );
  } catch {}
}

const editorKey = "nexus:work-positions:1";
function points() {
  try {
    const rows = JSON.parse(localStorage.getItem(editorKey));
    if (Array.isArray(rows))
      return rows
        .filter(
          (r) => r && typeof r.id === "string" && typeof r.section === "string",
        )
        .slice(0, 120);
  } catch {}
  return [];
}
export function position(id, section) {
  return points().find((r) => r.id === id && r.section === section);
}
export function putPosition(id, section, values) {
  const rows = points().filter((r) => r.id !== id || r.section !== section);
  try {
    localStorage.setItem(
      editorKey,
      JSON.stringify([{ id, section, ...values }, ...rows].slice(0, 120)),
    );
  } catch {}
}
