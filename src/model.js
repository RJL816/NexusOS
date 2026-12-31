import { sessionFor, releaseSession } from "./pythonSessions";
import {
  readTrail,
  storeTrail,
  resumeProject,
  visit,
  lastPage,
} from "./workTrail";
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
  "# 欢迎使用 Nexus OS\n\n这里是你的本地工作空间。按 **Ctrl + K** 可以随时找到应用、文档正文、任务或画布上的卡片。\n\n## 从一个想法开始\n\n1. 在「文件」中导入 PDF、图片或文档。也可以直接拖入桌面。\n2. 在论文阅读中摘录重点，把它送到「无限画布」。\n3. 在科研项目中导入 CSV 或录入指标，用连线整理证据。\n4. 在「编程工坊」生成单页应用，运行预览并导出源码。\n\n## 学习与复习\n\n从程序坞打开「学习中心」，新建课程，拖入 PDF、PPTX 和 Jupyter 笔记本，或先试一节示例课。点击「B 站课程」粘贴视频链接，Ctrl + Shift + B 速记视频时间点并关联练习。Shift + Enter 运行当前单元并前进。选中笔记重点可以制作复习卡。\n\n## 常用操作\n\n- 单击桌面文件后按空格预览，双击打开。按 F2 重命名，拖入文件夹归档。\n- 按 Ctrl + Shift + L 将当前位置加入日程、摘录到笔记或关联课题。也可以把文件拖到程序坞里的对应应用。\n- 按 Ctrl + K 输入「待办 阅读论文」「笔记 读书摘录」或算式「(12+3)×4」。\n- 双击标题栏最大化，拖动窗口边缘调整大小。\n- Ctrl + ↑ 查看窗口和创建桌面，Ctrl + 左右键切换桌面。Ctrl + Alt + 左右键平铺窗口，拖动分隔线调节宽度。\n- Ctrl + N 新建笔记，Ctrl + J 唤起助手，Ctrl + Shift + D 显示桌面。\n- 右击桌面打开快捷菜单。点时钟开始专注，点日期查看日程。\n- 程序坞图标可以拖动排序。右键文件选「收藏到程序坞」，常用资料可随时打开。按 Ctrl + Alt + D 切换自动隐藏。\n- 输入「新建任务 阅读文献」「打开画布」可使用离线命令。\n\n所有工作区资料保存在当前设备。可以在设置中导出完整备份。";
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
    rememberWork: true,
    continueWidget: true,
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
  trail: readTrail(),
  recentlyClosed: [],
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
  const previous = S;
  S = { ...S, ...v };
  if (S.overlay !== "share" && S.transfer) S.transfer = null;
  if (
    v.wins &&
    S.ready &&
    v.wins.length >= previous.wins.length &&
    S.cfg.rememberWork !== false
  ) {
    const win = v.wins.findLast((w) => !w.min && currentSpace(w));
    const before = previous.wins.findLast(
      (w) => !w.min && (w.space || "home") === previous.space,
    );
    if (
      win &&
      (before?.file !== win.file ||
        before?.id !== win.id ||
        before?.projectTab !== win.projectTab ||
        before?.graphAnchor !== win.graphAnchor ||
        before?.paperRef !== win.paperRef ||
        before?.projectId !== win.projectId)
    ) {
      const trail = visit(win, S.trail, item);
      if (trail !== S.trail) S = { ...S, trail };
    }
  }
  for (const f of subs) f();
}
const writes = workspaceWrites(
  () => ui({ failure: "保存失败，请检查磁盘空间并导出备份" }),
  () => {
    if (S.failure?.startsWith("保存失败")) ui({ failure: "" });
  },
);
window.onWorkspaceClose?.(
  async () => {
    document.activeElement?.blur?.();
    document.body.inert = true;
    window.dispatchEvent(new Event("nexus-save-position"));
    return writes.drain();
  },
  () => {
    document.body.inert = false;
  },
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
  const projectRename = prior.type === "research" && prior.name !== next.name;
  update(
    {
      items: S.items.map((i) => (i === prior ? next : i)),
      ...(projectRename
        ? {
            tasks: S.tasks.map((t) => {
              const r =
                t.projectId === id && next.plan?.find((p) => p.id === t.stepId);
              return r ? { ...t, name: next.name + " · " + r.name } : t;
            }),
          }
        : {}),
    },
    projectRename ? undefined : { prior, next, fields },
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
// Keep the mirrored task intact when its project (or an ancestor) is
// in Trash. Purging the project detaches the task, so it becomes visible again.
export function taskVisible(task) {
  if (!task?.projectId) return true;
  const project = item(task.projectId);
  return project?.type !== "research" || !trashed(project);
}
export function task(name, date = day(), source) {
  if (name.trim())
    update({
      tasks: [
        ...S.tasks,
        {
          id: uid(),
          name: name.trim(),
          date,
          done: false,
          ...(source ? { source } : {}),
        },
      ],
    });
}
// A scheduled project step has one identity. Save both views in one transaction.
export function linkedStep(t) {
  const project = item(t?.projectId);
  const step =
    project?.type === "research" &&
    !trashed(project) &&
    project.plan?.find((r) => r.id === t.stepId);
  return step ? { project, step } : null;
}
export function revealStep(t) {
  if (!linkedStep(t)) return toast("项目任务已移除");
  show("research", t.projectId, {
    projectTab: "home",
    destination: { kind: "plan", key: t.stepId, tab: "home", stamp: uid() },
  });
}
export function overdue() {
  const today = day();
  return S.tasks
    .filter((t) => !t.done && t.date < today && taskVisible(t))
    .sort((a, b) => a.date.localeCompare(b.date));
}
export function reschedule(t, date) {
  const task = S.tasks.find((other) => other.id === t.id);
  if (
    !task ||
    !taskVisible(task) ||
    task.date !== t.date ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    day(new Date(date + "T12:00")) !== date
  ) {
    toast("安排已改变，请重新选择日期");
    return false;
  }
  update({
    tasks: S.tasks.map((other) => (other === task ? { ...task, date } : other)),
  });
  return true;
}
export function scheduledStep(project, step) {
  return S.tasks.find(
    (t) => t.projectId === project.id && t.stepId === step.id,
  );
}
export function planStep(project, step, fields) {
  const prior = item(project.id);
  if (!prior || trashed(prior) || !prior.plan?.some((r) => r.id === step.id))
    return;
  const plan = prior.plan.map((r) =>
    r.id === step.id ? { ...r, ...fields } : r,
  );
  const next = { ...prior, plan, updated: Date.now() };
  const tasks = S.tasks.map((t) =>
    t.projectId === prior.id && t.stepId === step.id
      ? {
          ...t,
          ...("done" in fields ? { done: fields.done } : {}),
          ...("name" in fields
            ? { name: prior.name + " · " + fields.name }
            : {}),
        }
      : t,
  );
  update({ items: S.items.map((p) => (p === prior ? next : p)), tasks });
}
export function completeStep(project, step) {
  planStep(project, step, {
    done: !step.done,
    completed: step.done ? null : day(),
  });
}
export function scheduleStep(project, step, date = day()) {
  const link = scheduledStep(project, step);
  if (link && link.date === date) return show("tasks", "", { date });
  const entry = {
    id: link?.id || uid(),
    name: project.name + " · " + step.name,
    projectId: project.id,
    stepId: step.id,
    date,
    done: !!step.done,
  };
  update({
    tasks: link
      ? S.tasks.map((t) => (t === link ? entry : t))
      : [...S.tasks, entry],
  });
  toast(date === day() ? "已加入今日待办" : "已安排到 " + date);
}
export function unscheduleUndo(task, index) {
  if (S.tasks.some((t) => t.id === task.id)) return;
  const link = linkedStep(task);
  if (task.stepId && !link) return toast("项目任务已移除");
  if (link && scheduledStep(link.project, link.step))
    return toast("这项任务已重新安排");
  const tasks = S.tasks.slice();
  tasks.splice(
    index,
    0,
    link
      ? {
          ...task,
          done: !!link.step.done,
          name: link.project.name + " · " + link.step.name,
        }
      : task,
  );
  update({ tasks });
  return true;
}
export function removeStep(project, step) {
  const index = project.plan.indexOf(step);
  const scheduled = scheduledStep(project, step);
  const modify = (p, plan, tasks) =>
    update({
      items: S.items.map((f) =>
        f === p ? { ...p, plan, updated: Date.now() } : f,
      ),
      tasks,
    });
  modify(
    project,
    project.plan.filter((p) => p.id !== step.id),
    S.tasks.filter((t) => t !== scheduled),
  );
  return () => {
    const latest = item(project.id);
    if (!latest || trashed(latest) || latest.plan.some((r) => r.id === step.id))
      return;
    const plan = latest.plan.slice();
    plan.splice(index, 0, step);
    modify(
      latest,
      plan,
      scheduled
        ? [...S.tasks, { ...scheduled, name: latest.name + " · " + step.name }]
        : S.tasks,
    );
  };
}
export function toggle(id) {
  const t = S.tasks.find((t) => t.id === id),
    link = linkedStep(t);
  if (!t || !taskVisible(t)) return;
  if (link) return completeStep(link.project, link.step);
  update({
    tasks: S.tasks.map((t) => (t.id === id ? { ...t, done: !t.done } : t)),
  });
}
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
function belongsToClass(player, win) {
  if (
    !player?.lessonLayout ||
    !win?.file ||
    win.quickReview ||
    win.space !== player.space
  )
    return false;
  if (win.id === "lecture") return win.file === player.file;
  if (win.id !== "notes" && win.id !== "notebook") return false;
  if (player.lessonPair === "triple")
    return player.classFiles?.[win.id] === win.file;
  const note = item(player.file)?.sourceId;
  return (
    !!note &&
    player.lessonPair === win.id &&
    (win.id === "notes" ? note === win.file : item(win.file)?.sourceId === note)
  );
}
// Keep only window geometry, never an editor, its text or its Python runtime.
function rememberClosed(win, ids) {
  const next = new Map();
  for (const key of ids)
    if (S.closedFrames?.has(key)) next.set(key, S.closedFrames.get(key));
  if (!win?.file || !ids.includes(win.file)) return next;
  const player = S.wins.find((w) => w.id === "lecture");
  const { x, y, w, h, max, tile, space, projectId } = win;
  next.set(win.file, {
    x,
    y,
    w,
    h,
    max,
    tile,
    space,
    projectId,
    player: belongsToClass(player, win) ? player.file : null,
  });
  return next;
}
export function close(id, expected) {
  const win = S.wins.find((w) => w.id === id);
  if (id === "notebook" && win?.file) {
    const record = sessionFor(win.file);
    if (record?.running && !expected) {
      const code = win.file;
      return ask(
        "停止运行并关闭笔记本？",
        null,
        "「" +
          item(code).name +
          "」正在执行。关闭将清空它的内核，已保存的输出会保留。",
      ).then((ok) => {
        if (
          ok &&
          S.wins.some((w) => w.id === id && w.file === code) &&
          sessionFor(code) === record
        )
          close(id, true);
      });
    }
    releaseSession(win.file);
  }
  const original =
    id === "insight" &&
    S.trail.some(
      (t) =>
        t.id === win?.projectId && t.paper && t.paper === win?.paperRef?.key,
    );
  const file = original ? win.projectId : win?.file;
  const note = item(file);
  const recentlyClosed =
    S.cfg.rememberWork !== false &&
    note &&
    (original || note.type === id) &&
    !trashed(note)
      ? [file, ...S.recentlyClosed.filter((k) => k !== file)].slice(0, 12)
      : S.recentlyClosed;
  ui({
    wins: S.wins.filter((w) => w.id !== id),
    overlay: "",
    recentlyClosed,
    closedFrames: rememberClosed(win, recentlyClosed),
  });
}
export function show(id, file, extra = {}) {
  if (["launch", "search"].includes(id)) return overlay(id);
  if (id === "bin") {
    id = "files";
    file = "bin";
  }
  const old = S.wins.find((w) => w.id === id);
  if (
    file !== undefined &&
    file !== old?.file &&
    !["research", "insight"].includes(id)
  )
    extra = { projectId: null, fromProject: null, ...extra };
  if (id === "notebook" && file !== undefined)
    extra = {
      quickReview: null,
      ...(file !== old?.file ? { projectId: null } : {}),
      ...extra,
    };
  const space = file === undefined && old ? old.space || "home" : S.space;
  if (
    file === undefined &&
    !old &&
    id === "research" &&
    S.cfg.rememberWork !== false
  )
    file = S.trail.find(
      (r) => r.kind === id && item(r.id)?.type === id && !trashed(item(r.id)),
    )?.id;
  if (file === undefined)
    file =
      old?.file ??
      (["notebook", "lecture"].includes(id) ? "" : list(id)[0]?.id) ??
      "";
  const [width, height] =
    id === "research"
      ? [1140, 742]
      : id === "ai"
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
    ...(id === "research" && old?.file !== file
      ? resumeProject(S.cfg.rememberWork === false ? [] : S.trail, file)
      : {}),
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
  let other = S.wins.filter((w) => w.id !== id);
  const lesson = id === "lecture" ? win : other.find((w) => w.id === "lecture");
  // Show Desktop hides several windows at once. Opening one member of the
  // class restores its visible peers without unhiding unrelated applications.
  const fromDesktop = old?.min && old.wasMin === false && old.file === file;
  if (fromDesktop && belongsToClass(lesson, win)) {
    win.wasMin = undefined;
    other = other.map((peer) =>
      peer.min && peer.wasMin === false && belongsToClass(lesson, peer)
        ? { ...peer, min: false, wasMin: undefined }
        : peer,
    );
  }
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
// A notebook can belong to several projects. The live references are the
// authority; researchId only records where a file was originally created.
export function isProjectFile(project, fileId) {
  return (
    project?.type === "research" &&
    !trashed(project) &&
    project.refs?.includes(fileId) &&
    !!item(fileId) &&
    !trashed(item(fileId))
  );
}
export function fileProjects(fileId) {
  return S.items.filter((p) => isProjectFile(p, fileId));
}
export function currentProject(fileId, contextId) {
  if (contextId) {
    const chosen = item(contextId);
    return isProjectFile(chosen, fileId) ? chosen : null;
  }
  // Do not infer a destination by recency or by who created a shared file.
  let only = null;
  for (const project of S.items) {
    if (!isProjectFile(project, fileId)) continue;
    if (only) return null;
    only = project;
  }
  return only;
}
export function openProjectFile(projectId, fileId, options = {}) {
  const project = item(projectId),
    file = item(fileId);
  if (!file || trashed(file)) return toast("资料已移除");
  if (!project || trashed(project) || project.type !== "research")
    return openFile(fileId);
  const owner = S.wins.find((w) => w.id === "research" && w.file === projectId);
  show(file.type === "folder" ? "files" : file.type, fileId, {
    ...options,
    projectId,
    fromProject: {
      projectId,
      file: fileId,
      tab: owner?.projectTab || "results",
      graphAnchor: owner?.graphAnchor,
      inquiryFocus: owner?.inquiryFocus,
      focusRun: owner?.focusRun,
    },
  });
}
export function returnProject(origin) {
  const p = item(origin?.projectId);
  if (p?.type !== "research" || trashed(p)) return toast("该课题已移除");
  show("research", p.id, {
    projectTab: origin.tab || "home",
    graphAnchor: origin.graphAnchor,
    inquiryFocus: origin.inquiryFocus,
    focusRun: origin.focusRun,
    destination: null,
  });
}
export function openFile(id) {
  const i = item(id);
  if (i && !trashed(i))
    show(i.type === "folder" ? "files" : i.type, id, {
      projectId: null,
      fromProject: null,
    });
  else toast("文件已移除");
}
export function clearWorkHistory() {
  ui({ trail: storeTrail([]), recentlyClosed: [], closedFrames: new Map() });
}
export function resumeFile(id) {
  const f = item(id),
    ref = S.trail.find((t) => t.id === id);
  if (!f || trashed(f)) return toast("资料已移除");
  const paper = ref?.paper && f.papers?.find((p) => p.key === ref.paper);
  if (paper) {
    const reader = S.wins.find((w) => w.id === "insight");
    if (reader?.projectId === id && reader.paperRef?.key === paper.key)
      return show("insight");
    return show("insight", "", {
      projectId: id,
      paperRef: { key: paper.key, id: paper.id, page: lastPage(id, paper.key) },
      pdfId: "",
      request: Date.now(),
      returnTab: ref.tab,
      returnAnchor: resumeProject([ref], id).graphAnchor,
      returnFocus: null,
    });
  }
  const open = S.wins.find((w) => w.id === f.type && w.file === id);
  if (
    open?.id === "lecture" &&
    open.lessonLayout &&
    ["triple", "notes", "notebook"].includes(open.lessonPair)
  ) {
    const expected =
      open.lessonPair === "triple" ? ["notes", "notebook"] : [open.lessonPair];
    if (
      !expected.every((type) =>
        S.wins.some((w) => w.id === type && belongsToClass(open, w)),
      )
    )
      return show("lecture", undefined, { resumeStudy: true });
  }
  if (open && !open.quickReview) return show(f.type);
  if (f.type === "notebook" && ref?.project) {
    const pr = item(ref.project);
    if (pr?.type === "research" && !trashed(pr) && pr.refs?.includes(id))
      return openProjectFile(pr.id, id);
  }
  return openFile(id);
}
export function reopenDocument() {
  const id = S.recentlyClosed.find((k) => item(k) && !trashed(item(k)));
  if (!id) return toast("没有刚关闭的文档");
  const frame = S.closedFrames?.get(id);
  const closedFrames = new Map(S.closedFrames);
  closedFrames.delete(id);
  ui({
    recentlyClosed: S.recentlyClosed.filter((k) => k !== id),
    closedFrames,
  });
  const file = item(id);
  if (frame && ["notes", "notebook"].includes(file.type)) {
    const player = S.wins.find(
      (w) => w.id === "lecture" && w.file === frame.player,
    );
    const { player: ignored, space, ...geometry } = frame;
    if (player && belongsToClass(player, { id: file.type, file: id, space })) {
      if (player.min || player.space !== S.space) show("lecture");
      return show(
        file.type,
        id,
        player.classFloating
          ? geometry
          : { ...geometry, tile: "right", max: false },
      );
    }
    if (!frame.player && space === S.space)
      return show(file.type, id, geometry);
  }
  resumeFile(id);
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
    tasks: S.tasks.map((t) => {
      if (!ids.has(t.projectId)) return t;
      const { projectId, stepId, ...rest } = t;
      return rest;
    }),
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
  ui({
    trail: storeTrail(S.trail.filter((t) => !ids.has(t.id))),
    recentlyClosed: S.recentlyClosed.filter((id) => !ids.has(id)),
    closedFrames: new Map(
      [...(S.closedFrames || [])].filter(([key]) => !ids.has(key)),
    ),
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
    click: () => resumeFile(i.id),
  };
}
export function recentSuggestions() {
  return [
    ...[
      ...new Set([
        ...S.trail
          .map((entry) => item(entry.id))
          .filter((f) => f && !trashed(f)),
        ...recentFiles(),
      ]),
    ]
      .slice(0, S.trail.length ? 8 : 4)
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
      .filter(taskVisible)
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
