// Rebuild derived relationships from current records. Store only the user's
// questions and statements. No similarity scores or inferred causal claims.
const join = (...fields) => fields.filter(Boolean).join("\n\n");
const excerpt = (s) => s?.trim().slice(0, 8000);

export function projectGraph(i, files) {
  const nodes = new Map(),
    edges = [],
    neighbours = new Map();
  function node(id, kind, name, text, source) {
    if (!nodes.has(id)) {
      nodes.set(id, { id, kind, name, text, source });
      neighbours.set(id, new Map());
    }
    return id;
  }
  function link(from, to, label, id) {
    if (from === to || !nodes.has(from) || !nodes.has(to)) return;
    const edge = { from, to, label, id };
    edges.push(edge);
    for (const [a, b] of [
      [from, to],
      [to, from],
    ]) {
      const adjacent = neighbours.get(a);
      if (!adjacent.has(b)) adjacent.set(b, []);
      adjacent.get(b).push(edge);
    }
  }
  const root = node("project", "project", i.name, i.text);
  const questions = i.questions || [];
  for (const q of questions)
    link(root, node("q:" + q.id, "question", q.name, q.date, q), "研究问题");
  // Only use full, explicit question lines. Editing a line must never
  // retarget an existing edge to a different question.
  const lines = new Set((i.text || "").split("\n").map((s) => s.trim()));
  for (const line of lines)
    if (/^.{1,300}[?？]$/.test(line) && !questions.some((q) => q.name === line))
      link(
        root,
        node("line:" + line, "question", line, "来自研究笔记"),
        "研究问题",
      );

  if (i.text || i.conclusion)
    link(
      root,
      node("notes", "note", "研究笔记", join(i.text, i.conclusion)),
      "记录",
    );
  for (const p of i.papers || []) {
    const id = node(
      "p:" + p.key,
      "paper",
      p.title,
      join(
        [p.authors, p.year, p.keywords].filter(Boolean).join(" · "),
        p.notes,
        p.abstract,
      ),
      p,
    );
    link(root, id, "引用");
  }
  for (const e of i.evidence || []) {
    const id = node(
      "e:" + e.id,
      "evidence",
      e.quote || e.note || e.title,
      join(e.title + " · 第 " + e.page + " 页", e.quote && e.note),
      e,
    );
    link(root, id, "收录");
    if (e.paperRef) link(id, "p:" + e.paperRef.key, "摘自");
  }
  for (const file of files) {
    const kind =
      file.type === "notebook"
        ? "book"
        : file.type === "paper"
          ? "paper"
          : file.type === "notes" && !/\.(csv|json)$/i.test(file.name)
            ? "note"
            : "file";
    const id = node("f:" + file.id, kind, file.name, excerpt(file.text), file);
    link(root, id, "关联资料");
    if (file.paperKey) link(id, "p:" + file.paperKey, "摘记来源");
  }
  for (const e of i.evidence || [])
    if (e.source) link("e:" + e.id, "f:" + e.source, "摘自");

  const metric = i.metric || "Accuracy";
  const groups = Map.groupBy(i.runs || [], (r) => r.name);
  for (const [name, runs] of groups) {
    const mean = runs.reduce((sum, r) => sum + r.value, 0) / runs.length;
    const method = node(
      "m:" + name,
      "method",
      name,
      metric +
        " · 均值 " +
        Number(mean.toPrecision(6)) +
        "\n" +
        runs.length +
        " 次实验",
    );
    link(
      root,
      method,
      name === (i.base || i.runs[0].name) ? "基线" : "实验方法",
    );
    runs.forEach((r, k) => {
      const id = node(
        "r:" + r.id,
        "run",
        name + " · " + r.value,
        join(
          metric + " · 第 " + (k + 1) + " 次 · " + r.date,
          r.context,
          excerpt(r.code),
        ),
        r,
      );
      link(method, id, "运行记录");
      if (r.book) link(id, "f:" + r.book, "来自实验本");
    });
  }
  for (const r of i.runs || [])
    if (r.replayOf) link("r:" + r.id, "r:" + r.replayOf, "复现自");

  // Bound automatic name matching on large CSV imports. Match only
  // literal method mentions; never upgrade a mention to supporting evidence.
  const methods = [...groups.keys()]
    .filter((name) => name.length >= 2 && name.length <= 80)
    .sort((a, b) => b.length - a.length);
  if (methods.length && methods.length <= 100) {
    const match = new RegExp(
      methods
        .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
        .join("|"),
      "gu",
    );
    for (const n of nodes.values())
      if (["note", "evidence", "question"].includes(n.kind)) {
        const names = new Set(
          (n.name + " " + (n.text || "")).slice(0, 16000).match(match),
        );
        for (const name of names) link(n.id, "m:" + name, "提及");
      }
  }
  for (const t of i.plan || [])
    link(
      root,
      node("t:" + t.id, "task", t.name, t.done ? "已完成" : "待完成"),
      "任务",
    );
  for (const e of i.graphLinks || []) link(e.from, e.to, e.label, e.id);
  return { nodes, edges, neighbours };
}

// Skip the project hub: mere membership in one project is not a connection.
// Traverse in either direction, keeping the recorded direction at each step.
export function connectionPath({ neighbours }, start, end) {
  if (
    !neighbours.has(start) ||
    !neighbours.has(end) ||
    start === "project" ||
    end === "project"
  )
    return [];
  const queue = [start],
    prior = new Map([[start, null]]);
  for (let pos = 0; pos < queue.length; pos++) {
    const id = queue[pos];
    if (id === end) {
      const path = [];
      for (let n = end; n != null; n = prior.get(n)) path.push(n);
      return path.reverse();
    }
    for (const neighbour of neighbours.get(id).keys()) {
      if (neighbour === "project" || prior.has(neighbour)) continue;
      prior.set(neighbour, id);
      queue.push(neighbour);
    }
  }
  return [];
}
