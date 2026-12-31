import {
  S,
  item,
  active,
  trashed,
  openProjectFile,
  show,
  patch,
  live,
  ui,
  toast,
  uid,
  names,
  isProjectFile,
} from "./model";
import { lastPage, projectSections } from "./workTrail";
import { clock } from "./videoLinks";

const safeId = (s) => typeof s === "string" && s.length > 0 && s.length <= 512;
function safeUrl(address) {
  if (typeof address !== "string" || address.length > 4096) return null;
  try {
    const url = new URL(address);
    if (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    )
      return url;
  } catch {}
}
function bounded(n, limit = 1e8) {
  return Number.isSafeInteger(n) && n >= 0 && n < limit;
}
export function validLocation(loc) {
  if (!loc || typeof loc !== "object" || Array.isArray(loc)) return false;
  if (loc.url !== undefined)
    return (
      !!safeUrl(loc.url) &&
      typeof loc.name === "string" &&
      loc.name.length <= 512 &&
      loc.file === undefined
    );
  return (
    safeId(loc.file) &&
    (loc.page === undefined || (bounded(loc.page) && loc.page > 0)) &&
    (loc.at === undefined || bounded(loc.at, 604800)) &&
    (loc.cell === undefined || safeId(loc.cell)) &&
    (loc.line === undefined || bounded(loc.line)) &&
    (loc.offset === undefined || bounded(loc.offset)) &&
    (loc.end === undefined || bounded(loc.end)) &&
    (loc.node === undefined || safeId(loc.node)) &&
    (loc.slide === undefined || bounded(loc.slide, 100000)) &&
    (loc.field === undefined ||
      ["text", "conclusion", "manuscript", "latex", "title", "body"].includes(
        loc.field,
      )) &&
    (loc.byTitle === undefined || typeof loc.byTitle === "boolean") &&
    (loc.tab === undefined ||
      (typeof loc.tab === "string" &&
        Object.hasOwn(projectSections, loc.tab))) &&
    (loc.paper === undefined || safeId(loc.paper)) &&
    (loc.project === undefined || safeId(loc.project))
  );
}
export function sourceInfo(loc) {
  if (!validLocation(loc)) return;
  if (loc.url)
    return {
      title: loc.name || loc.url,
      detail: safeUrl(loc.url).hostname,
      type: "browser",
    };
  const f = item(loc.file);
  if (!f || trashed(f)) return;
  const paper = loc.paper && f.papers?.find((p) => p.key === loc.paper);
  const cell =
    loc.cell && f.type === "notebook"
      ? f.cells?.findIndex((c) => c.id === loc.cell)
      : -1;
  let detail = names[f.type] || "资料";
  if (loc.page) detail = "第 " + loc.page + " 页";
  else if (loc.tab) {
    detail = projectSections[loc.tab];
    if (loc.node?.startsWith("q:")) {
      const question = f.questions?.find((q) => q.id === loc.node.slice(2));
      if (question) detail += " · " + question.name;
    }
    if (loc.slide != null) detail += " · 第 " + (loc.slide + 1) + " 页";
    if (loc.line) detail += " · 第 " + loc.line + " 行";
  } else if (loc.line) detail = "第 " + loc.line + " 行";
  else if (loc.at != null) detail = clock(loc.at);
  else if (loc.cell)
    detail = cell >= 0 ? "第 " + (cell + 1) + " 单元" : "原单元已移除";
  return {
    title: paper?.title || f.name,
    detail,
    type: paper ? "insight" : f.type,
    file: f,
  };
}
export function filePath(file) {
  const parts = [];
  let p = item(file?.parent);
  while (p && parts.length < 5) {
    parts.unshift(p.name);
    p = item(p.parent);
  }
  return parts.join(" / ") || "桌面";
}

export function captureSource(target) {
  const win = S.wins.find((w) => w.id === active());
  if (!win && !target) return;
  const app = win?.id,
    root = document.querySelector(".win.front");
  const explicit = !!target;
  if (!explicit && app === "browser") {
    try {
      const web = root?.querySelector("webview:not([data-start-hidden])");
      const url = safeUrl(web?.getURL());
      if (!url) return;
      return {
        loc: {
          url: url.href,
          name: (web.getTitle() || url.hostname).slice(0, 512),
        },
        text: "",
      };
    } catch {
      return;
    }
  }
  if (!explicit && app === "insight" && win.paperRef?.key) {
    const p = item(win.projectId);
    if (!p?.papers?.some((f) => f.key === win.paperRef.key) || trashed(p))
      return;
    const paper = win.paperRef.key;
    const visible = Number(root?.querySelector(".crTop")?.dataset.page);
    const page =
      visible ||
      win.paperRef.page ||
      (S.cfg.rememberWork !== false && lastPage(p.id, paper)) ||
      1;
    return { loc: { file: p.id, paper, page }, text: selectedText(root) };
  }
  if (!explicit && win.quickReview) return;
  const f = item(target || win.file);
  if (!f || f.type === "folder" || trashed(f) || f.catalog) return;
  const open = !explicit && win?.file === f.id;
  const loc = { file: f.id };
  let text = open ? selectedText(root) : "";
  if (open && isProjectFile(item(win.projectId), f.id))
    loc.project = win.projectId;
  if (f.type === "paper") loc.page = f.page || 1;
  if (f.type === "lecture")
    loc.at = bounded(f.position, 604800) ? f.position : 0;
  if (f.type === "research")
    loc.tab =
      open && Object.hasOwn(projectSections, win.projectTab)
        ? win.projectTab
        : "results";
  if (f.type === "research" && open) {
    if (
      loc.tab === "graph" &&
      win.graphAnchor?.project === f.id &&
      safeId(win.graphAnchor.id)
    )
      loc.node = win.graphAnchor.id;
    if (loc.tab === "meeting") {
      const slide = [
        ...(root?.querySelectorAll(".pwPages>div>button") || []),
      ].findIndex((el) => el.getAttribute("aria-current") === "true");
      if (slide >= 0) loc.slide = slide;
    }
    const input = root?.querySelector(
      ".projectBody :is(textarea,input)[data-spot]:focus",
    );
    const field = input?.dataset.spot;
    if (
      ["text", "conclusion", "manuscript", "latex", "title", "body"].includes(
        field,
      )
    ) {
      loc.field = field;
      loc.offset = input.selectionStart;
      loc.end = input.selectionEnd;
      loc.line = input.value.slice(0, loc.offset).split("\n").length;
      text = input.value.slice(loc.offset, loc.end).trim();
    }
  }
  if (f.type === "notebook") {
    const selected =
      open && root?.querySelector(".nbCell.current")?.dataset.cellId;
    const cell =
      f.cells?.find((c) => c.id === (selected || f.position)) || f.cells?.[0];
    if (cell) loc.cell = cell.id;
  }
  if (f.type === "notes" && open) {
    const editor = root?.querySelector("textarea.write");
    if (editor?.getClientRects().length) {
      const { selectionStart: a, selectionEnd: b } = editor;
      loc.offset = a;
      loc.end = b;
      loc.line = editor.value.slice(0, a).split("\n").length;
      text = editor.value.slice(a, b).trim();
    } else if (text && f.text.includes(text)) {
      const a = f.text.indexOf(text);
      loc.offset = a;
      loc.end = a + text.length;
      loc.line = f.text.slice(0, a).split("\n").length;
    }
  }
  return { loc, text: text.slice(0, 12000) };
}
function selectedText(root) {
  const editor = document.activeElement;
  if (editor?.tagName === "TEXTAREA" && root?.contains(editor))
    return editor.value
      .slice(editor.selectionStart, editor.selectionEnd)
      .trim()
      .slice(0, 12000);
  const sel = window.getSelection();
  return sel &&
    !sel.isCollapsed &&
    root?.contains(sel.anchorNode) &&
    root.contains(sel.focusNode)
    ? sel.toString().trim().slice(0, 12000)
    : "";
}
export function canShare(win) {
  if (!win || win.quickReview) return false;
  if (win.id === "browser") return true;
  if (win.id === "insight") return !!win.paperRef?.key;
  const f = item(win.file);
  return f && f.type === win.id && !f.catalog && !trashed(f);
}
// Follow explicit course references only. A shared parent or a filename is
// insufficient to infer that another note or notebook belongs to this lesson.
export function companions(file) {
  if (!file || !["notes", "notebook", "lecture"].includes(file.type)) return [];
  const note = file.type === "notes" ? file : item(file.sourceId);
  if (note?.type !== "notes" || trashed(note)) return [];
  const player = item(note.lectureId);
  if (
    player?.type !== "lecture" ||
    player.sourceId !== note.id ||
    trashed(player)
  )
    return [];
  const books = live().filter(
    (b) => b.type === "notebook" && b.sourceId === note.id,
  );
  const current = S.wins.find((w) => w.id === "notebook")?.file;
  const book =
    file.type === "notebook"
      ? file
      : books.find((b) => b.id === current) ||
        books.sort((a, b) => b.updated - a.updated)[0];
  return [player, note, book].filter((f) => f && f.id !== file.id);
}

// A task whose title is the exact selection can follow a passage when a
// paragraph is inserted above it. Never guess between duplicate matches.
export function taskLocation(t) {
  const loc = t.source;
  if (!loc?.byTitle || !t.name || t.name.length !== loc.end - loc.offset)
    return loc;
  const note = item(loc.file);
  if (note?.type !== "notes" || trashed(note)) return loc;
  const contents = note.text.replace(/\r\n?/g, "\n");
  if (contents.slice(loc.offset, loc.end) === t.name) return loc;
  const at = contents.indexOf(t.name);
  if (at < 0 || contents.indexOf(t.name, at + 1) !== -1)
    return { ...loc, end: loc.offset };
  return {
    ...loc,
    offset: at,
    end: at + t.name.length,
    line: contents.slice(0, at).split("\n").length,
  };
}
export function locationFor(project, fileId) {
  return Array.isArray(project?.refLocations)
    ? project.refLocations.find((v) => validLocation(v) && v.file === fileId)
    : null;
}
export function openRunSource(project, run) {
  if (!run?.book) return;
  return openSource(
    { file: run.book, ...(run.cell ? { cell: run.cell } : {}) },
    project.id,
  );
}
export function projectAttachment(project, file) {
  const loc = locationFor(project, file.id);
  if (loc) openSource(loc, project.id);
  else openProjectFile(project.id, file.id);
}
export function openSource(loc, owner) {
  const info = sourceInfo(loc);
  if (!info) return toast("来源已移除，可在回收站中查看");
  if (loc.url) return show("browser", "", { url: loc.url, stamp: uid() });
  const f = info.file;
  const current = S.wins.find((w) => w.id === f.type && w.file === f.id);
  const projectId =
    owner || (isProjectFile(item(loc.project), f.id) ? loc.project : null);
  const options = {};
  if (f.type === "research") {
    if (loc.paper) {
      const paper = f.papers?.find((p) => p.key === loc.paper);
      if (!paper) return toast("论文已从课题移除");
      return show("insight", "", {
        projectId: f.id,
        paperRef: { key: paper.key, id: paper.id, page: loc.page || 1 },
        pdfId: "",
        request: uid(),
        returnTab: "papers",
        returnFocus: null,
        returnAnchor: null,
      });
    }
    const tab = loc.tab || "home";
    const destination =
      loc.node || loc.slide != null || loc.field
        ? {
            tab,
            stamp: uid(),
            key: loc.field,
            pos: loc.slide,
            offset: loc.offset,
            length: Math.max(0, (loc.end || 0) - (loc.offset || 0)),
          }
        : null;
    return show("research", f.id, {
      projectTab: tab,
      destination,
      ...(loc.node ? { graphAnchor: { project: f.id, id: loc.node } } : {}),
    });
  }
  if (f.type === "paper" && loc.page && loc.page !== f.page)
    patch(f.id, { page: loc.page });
  if (f.type === "notebook" && loc.cell) {
    if (f.cells.some((c) => c.id === loc.cell))
      options.practiceCell = { file: f.id, id: loc.cell };
    else toast("原单元已移除，已打开笔记本");
  }
  if (f.type === "notes" && loc.offset != null)
    options.locateNote = {
      file: f.id,
      offset: loc.offset,
      end: loc.end ?? loc.offset,
      stamp: uid(),
    };
  if (f.type === "lecture" && loc.at != null) {
    Object.assign(options, {
      jump: loc.at,
      stamp: uid(),
      replayClip: true,
      resumeStudy: !current,
    });
    if (current?.min) show("lecture");
  }
  if (projectId) return openProjectFile(projectId, f.id, options);
  return show(f.type, f.id, { ...options, projectId: null, fromProject: null });
}
export function connectProject(project, file, loc, others = []) {
  const p = item(project.id),
    source = item(file.id);
  if (!p || p.type !== "research" || trashed(p) || !source || trashed(source))
    return false;
  const ids = [source, ...others]
    .filter((f) => {
      const current = item(f.id);
      return (
        current &&
        !trashed(current) &&
        !["research", "folder"].includes(current.type)
      );
    })
    .map((f) => f.id);
  if (!ids.length || !ids.includes(source.id)) return false;
  const { project: ignored, ...position } = loc;
  const refs = [...new Set([...ids, ...(p.refs || [])])];
  let refLocations = Array.isArray(p.refLocations) ? p.refLocations : [];
  for (const other of others) {
    if (
      !ids.includes(other.id) ||
      refLocations.some((r) => r.file === other.id)
    )
      continue;
    const otherPosition = captureSource(other.id)?.loc;
    if (otherPosition && Object.keys(otherPosition).length > 1)
      refLocations = [...refLocations, otherPosition];
  }
  if (Object.keys(position).length > 1)
    refLocations = [
      position,
      ...refLocations.filter((x) => x.file !== source.id),
    ];
  patch(p.id, { refs, refLocations });
  ui({
    wins: S.wins.map((w) =>
      ids.includes(w.file) && w.id === item(w.file)?.type
        ? {
            ...w,
            projectId: p.id,
            fromProject: { projectId: p.id, file: w.file, tab: "files" },
          }
        : w,
    ),
  });
  return true;
}
