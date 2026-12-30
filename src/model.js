import { del } from "idb-keyval";
import { workspaceWrites } from "./workspaceWrites";
import { useSyncExternalStore } from "react";
export const uid = () => crypto.randomUUID();
export function day(d = new Date()) {
  return [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("-");
}
export const time = (d) => d.toTimeString().slice(0, 5);
export const date = (d) =>
  new Date(d).toLocaleDateString("zh-CN", { month: "long", day: "numeric" });
export const apps = {
  launch: ["启动台", "LayoutGrid", "#909fb9", "#536286"],
  files: ["文件", "Folder", "#4bd9ff", "#1177fb"],
  browser: ["浏览器", "Compass", "#60e5ff", "#1642de"],
  lecture: ["B 站课程", "Play", "#ff8eb6", "#d94083"],
  notebook: ["学习中心", "BookOpen", "#66dfd9", "#087581"],
  notes: ["笔记", "NotebookPen", "#ffe174", "#ff9416"],
  board: ["无限画布", "Shapes", "#ca91ff", "#6734ee"],
  research: ["科研项目", "FlaskConical", "#51eac7", "#059688"],
  insight: ["PaperInsight", "BookOpen", "#739df9", "#24447e"],
  paper: ["论文阅读", "BookOpen", "#fc8879", "#e43b4b"],
  studio: ["编程工坊", "CodeXml", "#505f86", "#10172e"],
  tools: ["工具箱", "Wrench", "#ffb653", "#fd5b20"],
  ai: ["Nexus AI", "Sparkles", "#61caff", "#7132f1"],
  tasks: ["日程", "CalendarDays", "#ff867f", "#ef384d"],
  settings: ["设置", "Settings", "#bcc6d9", "#54617c"],
  bin: ["回收站", "Trash2", "#e6f1ff", "#95a7bd"],
  search: ["全局搜索", "Search", "#4fc6ff", "#4064db"],
  preview: ["预览", "Image", "#72ccff", "#4274d2"],
};
export const names = {
  folder: "文件夹",
  lecture: "B 站课程",
  notebook: "Python 笔记本",
  notes: "笔记",
  board: "画布",
  research: "研究课题",
  studio: "网页项目",
  paper: "论文",
  preview: "文件",
};
export const welcome =
  "# 欢迎使用 Nexus OS\n\n这里是你的本地工作空间。按 **Ctrl + K** 可以随时找到应用、文档正文、任务或画布上的卡片。\n\n## 从一个想法开始\n\n1. 在「文件」中导入 PDF、图片或文档。也可以直接拖入桌面。\n2. 在论文阅读中摘录重点，把它送到「无限画布」。\n3. 在科研项目中导入 CSV 或录入指标，用连线整理证据。\n4. 在「编程工坊」生成单页应用，运行预览并导出源码。\n\n## 学习与复习\n\n从程序坞打开「学习中心」，新建课程，拖入 PDF、PPTX 和 Jupyter 笔记本，或先试一节示例课。点击「B 站课程」粘贴视频链接，Ctrl + Enter 记下时间点。Shift + Enter 运行当前单元并前进。选中笔记重点可以制作复习卡。\n\n## 常用操作\n\n- 单击桌面文件后按空格预览，双击打开。按 F2 重命名，拖入文件夹归档。\n- 点击时钟开始专注，点击顶栏日期添加待办。\n- 按 Ctrl + K 输入「待办 阅读论文」「笔记 读书摘录」或算式「(12+3)×4」。\n- 双击标题栏最大化，拖动窗口边缘调整大小。\n- Ctrl + ↑ 查看窗口和创建桌面，Ctrl + 左右键切换桌面。Ctrl + Alt + 左右键平铺窗口，拖动分隔线调节宽度。\n- Ctrl + N 新建笔记，Ctrl + J 唤起助手，Ctrl + Shift + D 显示桌面。\n- 右击桌面打开快捷菜单。点击日期查看日程。\n- 输入「新建任务 阅读文献」「打开画布」可使用离线命令。\n\n所有工作区资料保存在当前设备。可以在设置中导出完整备份。";
const initial = (created = Date.now()) => ({
  items: [
    { id: "docs", name: "我的文件", type: "folder" },
    { id: "lab", name: "研究资料", type: "folder", violet: true },
    { id: "hello", name: "使用指南", type: "notes", text: welcome, star: true },
    {
      id: "ideas",
      name: "灵感画布",
      type: "board",
      nodes: [
        {
          id: "a",
          x: 70,
          y: 85,
          text: "研究灵感\n\n下一篇论文想解决什么问题？",
          color: 0,
        },
        {
          id: "b",
          x: 360,
          y: 202,
          text: "证据与方法\n\n双击空白处添加卡片，使用连线工具关联想法。",
          color: 2,
        },
      ],
      edges: [["a", "b"]],
    },
    {
      id: "hyp",
      parent: "lab",
      type: "research",
      name: "持续学习消融实验 · 示例",
      text: "研究问题\n\n原型的移动幅度是否和旧任务性能相关？\n\n验证方案\n\n固定训练配置，比较不同约束强度。",
      metric: "Accuracy (%)",
      runs: [
        ["Baseline", 72.6],
        ["Baseline", 73.4],
        ["原型约束", 75.4],
        ["原型约束", 76.2],
        ["轨迹锚定", 74.4],
        ["轨迹锚定", 73.6],
        ["完整方法", 79.3],
        ["完整方法", 79.7],
      ].map(([name, value]) => ({ id: uid(), name, value, date: day() })),
    },
  ].map((i) => ({ updated: created, parent: "", ...i })),
  tasks: ["阅读一篇论文", "整理研究思路", "探索 Nexus OS"].map((name, i) => ({
    id: uid(),
    name,
    date: day(),
    done: i === 2,
  })),
  cfg: {
    wall: 4,
    widgets: true,
    clock: true,
    dark: false,
    endpoint: "http://localhost:11434/v1",
    model: "qwen3:8b",
    embed: false,
  },
  cards: [],
  bookmarks: [],
  chat: [],
});
let data = initial(),
  subs = new Set(),
  timer;
export let S = {
  ...data,
  space: "home",
  wins: [],
  overlay: "",
  query: "",
  dialog: null,
  notice: "",
  ready: false,
};
export const useOS = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => S,
  );
export function ui(v) {
  S = { ...S, ...v };
  for (const f of subs) f();
}
const writes = workspaceWrites(() =>
  ui({ failure: "保存失败，请检查磁盘空间并导出备份" }),
);
export const workspaceSnapshot = () => data;
export const saveBeforeRestart = () => writes.beforeRestart(data);
export const dropEditsForRestore = () => writes.pause();
export async function boot() {
  const saved = await writes.read();
  if (saved) {
    data = { ...data, ...saved, cfg: { ...data.cfg, ...saved.cfg } };
    if (!saved.cfg.skin && saved.cfg.wall === 0) data.cfg.wall = 4;
  }
  data.cfg.skin = 2;
  ui({ ...data, ready: true });
}
export function update(v, change) {
  data = { ...data, ...v };
  writes.write(data, change);
  ui(v);
}
export const config = (v) => update({ cfg: { ...S.cfg, ...v } });
export function toast(notice) {
  ui({ notice });
  clearTimeout(timer);
  timer = setTimeout(() => ui({ notice: "" }), 3400);
}
export function ask(title, defaultValue = null, info = "") {
  return new Promise((resolve) =>
    ui({ overlay: "", dialog: { title, defaultValue, info, resolve } }),
  );
}
export function finish(v) {
  S.dialog.resolve(v);
  ui({ dialog: null });
}
// Edits replace S.items and the affected item, while window events keep both.
// Keep the index outside the workspace so it is never serialized.
let indexedItems, byId, visibleItems, recentItems;
function ensureIndex() {
  if (indexedItems === S.items) return;
  indexedItems = S.items;
  byId = new Map();
  for (const i of indexedItems) if (!byId.has(i.id)) byId.set(i.id, i);
  visibleItems = recentItems = undefined;
}
export function item(id) {
  ensureIndex();
  return byId.get(id);
}
export function trashed(i) {
  let depth = 0;
  while (i) {
    if (i.deleted || ++depth > S.items.length) return true;
    if (!i.parent) break;
    i = item(i.parent);
  }
  return false;
}
export function live() {
  ensureIndex();
  visibleItems ??= indexedItems.filter((i) => !trashed(i));
  return visibleItems.slice();
}
function recentFiles() {
  ensureIndex();
  return (recentItems ??= live().sort((a, b) => b.updated - a.updated));
}
export const list = (type) =>
  live()
    .filter((i) => i.type === type)
    .sort((a, b) => b.updated - a.updated);
export function patch(id, fields) {
  const prior = item(id);
  if (!prior) return;
  const next = { ...prior, ...fields, updated: Date.now() };
  update(
    { items: S.items.map((i) => (i === prior ? next : i)) },
    { prior, next, fields },
  );
}
export function patchCell(id, key, values) {
  const prior = item(id);
  if (prior?.type !== "notebook") return;
  const index = prior.cells.findIndex((c) => c.id === key);
  if (index < 0) return;
  const cells = prior.cells.slice();
  cells[index] = { ...cells[index], ...values };
  const fields = { position: key };
  const next = { ...prior, ...fields, cells, updated: Date.now() };
  update(
    { items: S.items.map((i) => (i === prior ? next : i)) },
    { prior, next, fields, cell: { index, values } },
  );
}
export function add(type, name, parent = "", extra = {}) {
  const id = uid();
  update({
    items: [
      { id, type, name, parent, updated: Date.now(), text: "", ...extra },
      ...S.items,
    ],
  });
  return id;
}
export function task(name, date = day()) {
  if (name.trim())
    update({
      tasks: [...S.tasks, { id: uid(), name: name.trim(), date, done: false }],
    });
}
export const toggle = (id) =>
  update({
    tasks: S.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
  });
export function overlay(name, query = "") {
  ui({ overlay: S.overlay === name ? "" : name, query, searchSelection: null });
}
export function windowPatch(id, v) {
  ui({ wins: S.wins.map((w) => (w.id === id ? { ...w, ...v } : w)) });
}
export const currentSpace = (w) => (w.space || "home") === S.space;
export const active = () =>
  S.wins.findLast((w) => !w.min && currentSpace(w))?.id;
// Files and Trash share a window, but are separate destinations in the Dock.
export function dockIdentity(w) {
  return w.id === "files" && w.file === "bin" ? "bin" : w.id;
}
export function showDockApp(id) {
  const files = id === "files" && S.wins.find((w) => w.id === "files");
  if (files && files.file === "bin") {
    const path = files.lastDirectory;
    const folder = item(path);
    const valid =
      path === "all" ||
      path === "fav" ||
      (folder?.type === "folder" && !trashed(folder));
    show("files", valid ? path : "");
  } else show(id);
}
export function close(id) {
  ui({ wins: S.wins.filter((w) => w.id !== id), overlay: "" });
}
export function show(id, file, extra = {}) {
  if (["launch", "search"].includes(id)) return overlay(id);
  if (id === "bin") {
    id = "files";
    file = "bin";
  }
  const old = S.wins.find((w) => w.id === id);
  if (id === "notebook" && file !== undefined && old?.quickReview)
    extra = { quickReview: null, ...extra };
  const space = file === undefined && old ? old.space || "home" : S.space;
  if (file === undefined)
    file =
      old?.file ??
      (["notebook", "lecture"].includes(id) ? "" : list(id)[0]?.id) ??
      "";
  const [width, height] =
    id === "research" ? [1140, 742] : id === "ai"
      ? [458, 640]
      : id === "tasks"
        ? [760, 528]
        : id === "settings"
          ? [790, 552]
          : id === "insight"
            ? [1270, 790]
            : id === "lecture"
              ? [1184, 730]
              : id === "notebook"
                ? [1100, 730]
                : id === "studio"
                  ? [1140, 735]
                  : [980, 646];
  const w = Math.min(innerWidth - 30, width),
    h = Math.min(innerHeight - 140, height),
    k = (S.wins.length % 4) * 18;
  const win = {
    id,
    x: Math.max(0, Math.min(innerWidth - w, (innerWidth - w) / 2 + k)),
    y: Math.max(0, (innerHeight - h - 130) / 2 + k * 0.5),
    w,
    h,
    ...old,
    space,
    file,
    min: false,
    ...(id === "lecture" && file !== old?.file
      ? { resumeStudy: !!file && !("tile" in extra) }
      : {}),
    ...extra,
  };
  if (id === "files" && file === "bin" && old?.file !== "bin")
    win.lastDirectory = old?.file || "";
  const other = S.wins.filter((w) => w.id !== id);
  const lesson = id === "lecture" ? win : other.find((w) => w.id === "lecture");
  const group = lesson?.lessonPair === "triple" && lesson.classFiles;
  const grouped = (w) =>
    w.space === space &&
    (w === lesson ||
      (["notes", "notebook"].includes(w.id) && group[w.id] === w.file));
  const raise =
    group &&
    grouped(win) &&
    !win.quickReview &&
    !other.some((w) => w.quickReview);
  ui({
    fromStudy: false,
    space,
    wins: [
      ...(raise
        ? [...other.filter((w) => !grouped(w)), ...other.filter(grouped)]
        : other),
      win,
    ],
    overlay: "",
  });
}
export function openFile(id) {
  const i = item(id);
  if (i && !trashed(i)) show(i.type === "folder" ? "files" : i.type, id);
  else toast("文件已移除");
}
export function create(type, parent = "", extra = {}) {
  if (type === "notebook" && !extra.cells)
    extra = {
      ...extra,
      cells: [
        {
          id: uid(),
          cell_type: "code",
          source: "",
          outputs: [],
          execution_count: null,
        },
      ],
    };
  const id = add(type, "未命名" + names[type], parent, extra);
  openFile(id);
  return id;
}
export async function rename(i) {
  const n = await ask("重命名", i.name);
  if (n) patch(i.id, { name: n });
}
export function remove(i) {
  patch(i.id, { deleted: true });
  ui({ wins: S.wins.filter((w) => !w.file || !trashed(item(w.file))) });
  toast("已移到回收站");
}
export async function purge(i) {
  if (
    !(await ask(
      i ? "永久删除「" + i.name + "」？" : "清空回收站？",
      null,
      "子文件也会一并删除，此操作无法撤销。",
    ))
  )
    return;
  const ids = new Set(
    S.items.filter((f) => (i ? f.id === i.id : trashed(f))).map((f) => f.id),
  );
  let n = -1;
  while (n !== ids.size) {
    n = ids.size;
    S.items.forEach((f) => {
      if (ids.has(f.parent)) ids.add(f.id);
    });
  }
  update({
    items: S.items.filter((f) => !ids.has(f.id)),
    cards: S.cards.filter((c) => !ids.has(c.sourceId)),
    cfg: {
      ...S.cfg,
      lessonSets: S.cfg.lessonSets?.filter((d) => !ids.has(d.parent)),
      courseMemory: Object.fromEntries(
        Object.entries(S.cfg.courseMemory || {}).filter(
          ([key, value]) => !ids.has(key) && !ids.has(value?.lesson),
        ),
      ),
    },
  });
  for (const id of ids) await del("blob:" + id);
}
export const content = (i) =>
  [
    i.name,
    i.text,
    i.annotation,
    i.code,
    i.conclusion,
    i.metric,
    ...(i.type === "lecture"
      ? [i.videoKey, ...(i.markers || []).map((m) => m.body)]
      : []),
    ...(i.type === "notebook" ? (i.cells || []).map((c) => c.source) : []),
    ...(i.nodes || []).map((n) => n.text),
    ...(i.runs || []).map((r) => r.name + " " + r.value),
  ]
    .filter(Boolean)
    .join("\n");
const appResults = () =>
  Object.keys(apps)
    .filter((id) => !["preview", "launch", "search"].includes(id))
    .map((id) => ({
      name: apps[id][0],
      id,
      sub:
        id === "notebook"
          ? "应用 · Jupyter · Python 笔记本 · 课程 · 复习卡"
          : id === "lecture"
            ? "应用 · 哔哩哔哩 · B站 · bilibili · 视频课"
            : id === "insight"
              ? "应用 · 论文精读 · 文献库 · 双语翻译"
              : "应用",
      click: () => show(id),
    }));
function fileResult(i, text, idx = -1) {
  return {
    file: i.id,
    id: i.type,
    name: i.name,
    text,
    sub:
      idx > i.name.length
        ? text.slice(Math.max(0, idx - 12), idx + 45)
        : names[i.type],
    click: () => openFile(i.id),
  };
}
export function recentSuggestions() {
  return [
    ...recentFiles()
      .slice(0, 4)
      .map((i) => fileResult(i)),
    ...appResults().slice(0, 4),
  ];
}
// An edit invalidates just that file. Discard the old text with its object.
const searchText = new WeakMap();
function matchingFiles(k) {
  const matches = [];
  for (const i of recentFiles()) {
    if (!k) {
      matches.push(fileResult(i, content(i)));
      continue;
    }
    let entry = searchText.get(i);
    if (!entry) {
      const text = content(i);
      // Preserve multiword matches across title, type, content and type label.
      const prefix = (i.name + " " + i.type + " ").toLowerCase();
      const suffix = (" " + names[i.type]).toLowerCase();
      const lower = (prefix + text + suffix).toLowerCase();
      entry = {
        text,
        lower,
        start: prefix.length,
        end: lower.length - suffix.length,
      };
      searchText.set(i, entry);
    }
    const first = entry.lower.indexOf(k);
    if (first < 0) continue;
    const hit =
      first < entry.start ? entry.lower.indexOf(k, entry.start) : first;
    const offset =
      hit >= 0 && hit + k.length <= entry.end ? hit - entry.start : -1;
    matches.push(fileResult(i, entry.text, offset));
  }
  return matches;
}
export function results(q) {
  const k = q.toLowerCase().trim();
  const matches = (r) =>
    (r.name + " " + r.id + "  " + r.sub).toLowerCase().includes(k);
  const rank = (r) => {
    const title = r.name.toLowerCase();
    return !k
      ? 0
      : title === k
        ? 0
        : title.startsWith(k)
          ? 1
          : title.includes(k)
            ? 2
            : r.id === k
              ? 3
              : 4;
  };
  return [
    ...appResults().filter(matches),
    ...matchingFiles(k),
    ...S.tasks
      .map((t) => ({
        id: "tasks",
        name: t.name,
        sub: t.date,
        click: () => show("tasks", "", { date: t.date }),
      }))
      .filter(matches),
    ...S.bookmarks
      .map((b) => ({
        id: "browser",
        name: b.title,
        sub: b.url,
        click: () => show("browser", "", { url: b.url, stamp: Date.now() }),
      }))
      .filter(matches),
  ].sort((a, b) => rank(a) - rank(b));
}
