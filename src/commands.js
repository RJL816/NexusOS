import {
  S,
  config,
  active,
  windowPatch,
  list,
  item,
  trashed,
  results,
  recentSuggestions,
  ui,
  show,
  task,
  toast,
  add,
  create,
  openFile,
  overlay,
} from "./model";

import { searchWork } from "./workSearch";
import { projectSections } from "./workTrail";
function preferredProject() {
  const open = S.wins.find((w) => w.id === "research");
  const project =
    item(open?.file) ||
    S.trail
      .map((t) => item(t.id))
      .find((f) => f?.type === "research" && !trashed(f));
  return project && !trashed(project) ? project : list("research")[0];
}
function openMatch(hit) {
  const f = item(hit.project);
  if (!f || trashed(f)) return toast("资料已移除");
  if (f.type === "lecture")
    return import("./lecture").then((m) => m.seekLessonClip(f, hit.meta.time));
  show("research", f.id, {
    projectTab: hit.tab,
    destination: { ...hit.meta, tab: hit.tab, stamp: crypto.randomUUID() },
    ...(hit.tab === "graph"
      ? { graphAnchor: { project: f.id, id: "q:" + hit.meta.key } }
      : {}),
    ...(hit.tab === "assistant" ? { inquiryFocus: null } : {}),
  });
}
import { parseCourse } from "./videoDirectory";
function quickActions(word) {
  const toggle = (key) => {
    config({ [key]: !S.cfg[key] });
    ui({ overlay: "" });
  };
  const win = S.wins.find((w) => w.id === active());
  const place = (tile, max = false) => {
    windowPatch(win.id, { tile, max });
    ui({ overlay: "" });
  };
  const project = preferredProject();
  const cmds = [
    ["打开 B 站课程", "lecture", "哔哩哔哩 · bilibili", () => show("lecture")],
    ["窗口总览", "files", "桌面空间 · Ctrl ↑", () => overlay("overview")],
    [
      "新建 Python 笔记本",
      "notebook",
      "Jupyter · Ctrl Shift N",
      () => create("notebook"),
    ],
    [
      "复习卡",
      "notebook",
      "学习中心 · 复习今日到期卡片",
      () => show("notebook", "", { section: "review" }),
    ],
    [
      "设置 AI 模型",
      "settings",
      "GLM · DeepSeek · 自定义 API",
      () => show("settings", "", { page: 1 }),
    ],
    ["今日待办", "tasks", "添加与完成任务", () => overlay("agenda")],
    ["开始专注", "tasks", "计时器", () => overlay("focus")],
    [
      "新建对话",
      "ai",
      "Nexus AI",
      () =>
        show("ai", "", {
          stamp: Date.now(),
          draft: "",
          context: "",
          refId: "",
          newChat: crypto.randomUUID(),
        }),
    ],
    ["打开控制中心", "settings", "外观与桌面组件", () => overlay("control")],
    [
      S.cfg.dark ? "切换到浅色模式" : "切换到深色模式",
      "settings",
      "窗口外观",
      () => toggle("dark"),
    ],
    [
      S.cfg.hideFiles ? "显示桌面文件" : "隐藏桌面文件",
      "files",
      "桌面整理",
      () => toggle("hideFiles"),
    ],
    [
      "更换壁纸",
      "settings",
      "桌面与外观",
      () => show("settings", "", { page: 0 }),
    ],
    [
      "备份与恢复",
      "files",
      "数据与应用",
      () => show("settings", "", { page: 2 }),
    ],
    [
      "程序坞设置",
      "settings",
      "Dock · 大小、自动隐藏与收藏",
      () => show("settings", "", { page: 0, dockPanel: true }),
    ],
    [
      S.cfg.dockAutoHide ? "关闭程序坞自动隐藏" : "开启程序坞自动隐藏",
      "launch",
      "Dock · Ctrl Alt D",
      () => toggle("dockAutoHide"),
    ],
    [
      S.cfg.dockFavorites ? "在程序坞隐藏收藏" : "在程序坞显示收藏",
      "files",
      "Dock · 星标文件",
      () => toggle("dockFavorites"),
    ],
    [
      "键盘快捷键",
      "settings",
      "帮助 · Ctrl Shift /",
      () => overlay("keyGuide"),
    ],
    ["应用启动台", "launch", "所有应用", () => overlay("launch")],
    ...(project
      ? Object.entries(projectSections).map(([tab, name]) => [
          name,
          "research",
          "科研项目 · " + project.name,
          () =>
            show("research", project.id, {
              projectTab: tab,
              destination: null,
            }),
        ])
      : []),
    ...(win
      ? [
          ["平铺到左侧", "files", "当前窗口", () => place("left")],
          ["平铺到右侧", "files", "当前窗口", () => place("right")],
          ["最大化", "files", "当前窗口", () => place(null, true)],
          ["窗口总览", "files", "所有窗口", () => overlay("overview")],
        ]
      : []),
  ];
  return cmds
    .filter(([name, id, sub]) => (name + id + sub).toLowerCase().includes(word))
    .map(([name, id, sub, click]) => ({ name, id, sub, click }));
}
// Arithmetic only. The search field never evaluates JavaScript.
export function calculate(input) {
  const s = input
    .replaceAll("×", "*")
    .replaceAll("÷", "/")
    .replaceAll("−", "-")
    .trim();
  if (s.length > 140 || !/^[\d\s.()+*/-]+$/.test(s) || !/[+*/-]/.test(s))
    return;
  const tokens = s.match(/\d+(?:\.\d*)?|\.\d+|[^\s]/g);
  let at = 0;
  function atom() {
    const t = tokens[at++];
    if (t === "(") {
      const v = sum();
      return tokens[at++] === ")" ? v : NaN;
    }
    if (t === "-") return -atom();
    if (t === "+") return atom();
    return Number(t);
  }
  function product() {
    let v = atom();
    while (["*", "/"].includes(tokens[at]))
      v = tokens[at++] === "*" ? v * atom() : v / atom();
    return v;
  }
  function sum() {
    let v = product();
    while (["+", "-"].includes(tokens[at]))
      v = tokens[at++] === "+" ? v + product() : v - product();
    return v;
  }
  const val = sum();
  if (at === tokens.length && Number.isFinite(val))
    return String(Number(val.toPrecision(14)));
}
export function suggestions(query) {
  const q = query.trim();
  if (!q) return recentSuggestions();
  if (q.startsWith(">")) return quickActions(q.slice(1).trim().toLowerCase());
  const found = results(q);
  const work = searchWork([...list("research"), ...list("lecture")], q);
  const locations = new Set(work.map((r) => r.project));
  const first = [],
    rest = [];
  for (const r of found) {
    if (r.name.toLowerCase().includes(q.toLowerCase())) first.push(r);
    else if (!locations.has(r.file)) rest.push(r);
  }
  const matches = [
    ...first,
    ...work.map((hit) => ({ ...hit, click: () => openMatch(hit) })),
    ...rest,
  ];
  if (!matches.length) {
    const current = preferredProject();
    if (current)
      for (const [tab, label] of Object.entries(projectSections))
        if (label.toLowerCase().includes(q.toLowerCase()))
          matches.push({
            id: "research",
            name: label,
            sub: current.name,
            click: () =>
              show("research", current.id, {
                projectTab: tab,
                destination: null,
              }),
          });
  }
  const top = [];
  if (parseCourse(q))
    top.push({
      name: "添加到 B 站课程",
      sub: q,
      id: "lecture",
      click: () =>
        show("lecture", "", {
          parent: "",
          stamp: Date.now(),
          prefill: q,
          suggested: "",
        }),
    });
  const calc = calculate(q);
  if (calc !== undefined)
    top.push({
      name: "= " + calc,
      id: "tools",
      sub: "回车复制结果",
      click: async () => {
        try {
          await navigator.clipboard.writeText(calc);
          ui({ overlay: "" });
          toast("已复制 " + calc);
        } catch {
          toast("复制失败，请手动选取结果");
        }
      },
    });
  const match = q.match(
    /^(?:新建|创建|添加)?(任务|待办|笔记|画布|文件夹|日程)[：:\s]+(.+)$/,
  );
  if (match) {
    const [, kind, name] = match,
      type = { 笔记: "notes", 文件夹: "folder", 画布: "board" }[kind];
    top.push({
      name: "新建" + kind,
      id: type || "tasks",
      sub: name,
      click: () => {
        if (type) openFile(add(type, name));
        else {
          task(name);
          ui({ overlay: "" });
          toast("已加入今日待办");
        }
      },
    });
  }
  if (/^(专注|计时|番茄)/.test(q))
    top.push({
      name: "专注计时",
      id: "tasks",
      sub: "设置时长",
      click: () => overlay("focus"),
    });
  if (/^https?:\/\//i.test(q))
    top.push({
      name: "打开网页",
      id: "browser",
      sub: q,
      click: () => show("browser", "", { url: q, stamp: Date.now() }),
    });
  return [...top, ...matches.slice(0, 50)];
}
