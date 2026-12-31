import { version as nexusVersion } from "../package.json";
import React, { useState as state, useEffect as effect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  S,
  apps,
  item,
  active,
  currentSpace,
  patch,
  windowPatch,
  show,
  dockIdentity,
  showDockApp,
  openFile,
  create,
  add,
  close,
  reopenDocument,
  resumeFile,
  trashed,
  ui,
  overlay,
  config,
  boot,
  useOS,
  ask,
  finish,
  time,
  date,
  day,
  toggle,
  live,
  results,
  remove,
  rename,
  toast,
} from "./model";
import { ingest, pick, download } from "./storage";
import { I, B, Icon, FIcon, Brand, Month, Todo } from "./ui";
import { Files, Notes, Tasks, Settings, Preview, Research } from "./library";
import { Board, Paper } from "./visual";
import { Studio, Tools, Browser, AI } from "./work";
import "./theme.css";
import "./apps.css";
import "./glass.css";
import "./motion.css";
import "./deskscape.css";
import "./finish.css";
import "./mac.css";
import { Arrange, AppShelf } from "./shell";
import "./interaction.css";
import {
  Spaces,
  spaces,
  stepSpace,
  addSpace,
  moveTo,
  switchSpace,
  saveLayout,
  restoreLayout,
  SplitHandle,
  dividerX,
  spaceDrag,
} from "./spaces";
import { Insight } from "./Insight";
import { UpdateSignal } from "./UpdatePanel";
import { Lecture, requestLectureScreen } from "./lecture";
import "./fullscreen.css";
import { ShareStatus, ShareSheet, startShare } from "./ShareSheet";
import { PythonStatus, SessionList } from "./PythonPanel";
import { pruneSessions, sessionFor, releaseSession } from "./pythonSessions";
import { installLessonKeys } from "./classSession";
import { useCourseMemory, saveCourseGeometry } from "./courseMemory";
import { classroom, exchange, dropTarget } from "./classLayout";
import { ClassHandles } from "./ClassControls";
import { Learning } from "./learn";
import "./learn.css";
import "./shareSheet.css";
import "./appIcons.css";
import "./launcher.css";
import { suggestions } from "./commands";

import {
  Agenda,
  TimerStatus,
  DesktopFiles,
  FocusPanel,
  Islands,
  QuickLook,
  peek,
  cyclePeek,
  dismissPeek,
} from "./deskscape";
import { Lights, Rim, gleam, Controls } from "./glass";
import { Dock } from "./Dock";
import { DockStack } from "./DockStack";
import {
  collectFile,
  dockBounds,
  workspaceHeight,
  focusDock,
  focusDockItem,
  findDockApp,
  pinToggle,
} from "./dockState";
import { launcherIds, pinsFor, canPin } from "./dockMath.mjs";

const components = {
  files: Files,
  board: Board,
  notes: Notes,
  notebook: Learning,
  lecture: Lecture,
  insight: Insight,
  ai: AI,
  preview: Preview,
  tasks: Tasks,
  settings: Settings,
  studio: Studio,
  research: Research,
  tools: Tools,
  browser: Browser,
  paper: Paper,
};
const desktop = () => {
  const hide = !!active(),
    restore = S.wins.some((w) => currentSpace(w) && w.wasMin !== undefined);
  ui({
    wins: S.wins.map((w) =>
      !currentSpace(w)
        ? w
        : {
            ...w,
            min: hide ? true : restore ? !!w.wasMin : false,
            wasMin: hide ? w.min : undefined,
          },
    ),
    overlay: "",
  });
};
const overview = () => overlay("overview");
// Z order spans all desktops, but the frontmost app on the current desktop
// need not be the most recently opened app overall. Keep the two in sync.
function switchOrder() {
  const rank = (w) => (currentSpace(w) ? 0 : 2) + (w.min ? 1 : 0);
  return [...S.wins].reverse().sort((a, b) => rank(a) - rank(b));
}
function tile(side) {
  const w = S.wins.find((w) => w.id === active());
  if (!w) return;
  windowPatch(w.id, { tile: side ? "right" : "left", max: false });
  ui({ overlay: "" });
}
function overviewLayout(w, index, width, height) {
  const total = S.wins.filter(currentSpace).length,
    cols = Math.ceil(Math.sqrt(total)),
    rows = Math.ceil(total / cols);
  const row = Math.floor(index / cols),
    rowCount = Math.min(total - row * cols, cols);
  const cw = (innerWidth - 52) / cols,
    topEdge = innerHeight < 680 ? 115 : 151,
    ch = (innerHeight - topEdge - 28) / rows;
  const scale = Math.min((cw - 26) / width, (ch - 46) / height, 1);
  return {
    left:
      (innerWidth - rowCount * cw) / 2 +
      cw * (index % cols) +
      (cw - width * scale) / 2,
    top: topEdge + row * ch + (ch - height * scale - 30) / 2,
    width,
    height,
    transform: "scale(" + scale + ")",
    transformOrigin: "0 0",
    display: "flex",
    "--zoom": 1 / scale,
  };
}
const folder = async () => {
  const name = await ask("新建文件夹", "未命名文件夹");
  if (name) add("folder", name);
};
// The green light temporarily gives one application the whole screen.
// Its saved window geometry and the previous F11 desktop mode stay intact.
function appScreen(id) {
  if (S.appFull === id) return;
  ui({ appFull: id });
  if (!S.shellFull) window.desktop?.("fullscreen", Boolean(id));
}
async function toggleScreen() {
  if (S.appFull) return appScreen(null);
  if (active() === "lecture" && !S.shellFull && requestLectureScreen()) return;
  ui({ shellFull: await window.desktop("fullscreen") });
}
const menus = {
  "Nexus OS": [
    ["设置", () => show("settings")],
    ["应用启动台", () => overlay("launch")],
    [
      "关于 Nexus OS · " + nexusVersion,
      () => show("settings", "", { page: 3 }),
    ],
    ...(window.desktop
      ? [
          ["最小化 Nexus", () => window.desktop("min")],
          ["最大化或还原", () => window.desktop("max")],
          [
            "当前应用全屏",
            () => active() && appScreen(S.appFull ? null : active()),
          ],
          ["桌面全屏", toggleScreen, "F11"],
          ["退出 Nexus OS", () => window.desktop("close"), "Alt F4"],
        ]
      : []),
  ],
  文件: [
    ["新建笔记", () => create("notes"), "Ctrl N"],
    [
      "添加 B 站课程",
      () =>
        show("lecture", "", {
          stamp: Date.now(),
          prefill: "",
          suggested: "",
          parent: "",
        }),
    ],
    ["新建 Python 笔记本", () => create("notebook"), "Ctrl Shift N"],
    ["新建文件夹", folder],
    ["重新打开刚关闭的文档", reopenDocument, "Ctrl Shift T"],
    ["分享与关联", () => startShare(), "Ctrl Shift L"],
    ["新建画布", () => create("board")],
    ["导入文件", () => pick((f) => ingest(f))],
  ],
  查看: [
    ["全局搜索", () => overlay("search"), "Ctrl K"],
    ["显示桌面", desktop],
    ["切换桌面组件", () => config({ widgets: !S.cfg.widgets })],
    ["显示或隐藏桌面文件", () => config({ hideFiles: !S.cfg.hideFiles })],
    ["切换时钟", () => config({ clock: !S.cfg.clock })],
    ["程序坞设置…", () => show("settings", "", { page: 0, dockPanel: true })],
    [
      "切换程序坞自动隐藏",
      () => config({ dockAutoHide: !S.cfg.dockAutoHide }),
      "Ctrl Alt D",
    ],
  ],
  窗口: [
    ["窗口总览", overview, "Ctrl ↑"],
    ["新建桌面", () => addSpace(true)],
    ["记住桌面布局", saveLayout],
    ["恢复桌面布局", restoreLayout],
    [
      "切换到上个窗口",
      () => {
        const prev = switchOrder().find((w) => w.id !== active());
        if (prev) show(prev.id);
        else toast("没有其他窗口");
      },
      "Ctrl Tab",
    ],
    ["平铺到左侧", () => tile(0)],
    ["平铺到右侧", () => tile(1)],
    ["最小化当前窗口", () => windowPatch(active(), { min: true })],
    ["关闭当前窗口", () => close(active())],
    ["显示桌面", desktop],
  ],
  帮助: [
    [
      "使用指南",
      () =>
        item("hello") && !item("hello").deleted
          ? openFile("hello")
          : show("settings", "", { page: 3 }),
    ],
    ["询问 Nexus AI", () => show("ai"), "Ctrl J"],
  ],
  desktop: [
    ["新建文件夹", folder],
    ["新建笔记", () => create("notes")],
    ["新建画布", () => create("board")],
    ["导入文件", () => pick((f) => ingest(f))],
    ["立即搜索", () => overlay("search"), "Ctrl K"],
    ["整理图标", () => config({ places: {} })],
    ["显示或隐藏文件", () => config({ hideFiles: !S.cfg.hideFiles })],
    ["个性化桌面", () => show("settings", "", { page: 0 })],
  ],
  control: [
    ["深浅模式", () => config({ dark: !S.cfg.dark })],
    ["切换桌面组件", () => config({ widgets: !S.cfg.widgets })],
    ["更换壁纸", () => show("settings", "", { page: 0 })],
    ["系统设置", () => show("settings")],
  ],
};
const bound = (x, min, max) => Math.max(min, Math.min(max, x));
export function popup(name, e, top = false, file) {
  const r = e.currentTarget.getBoundingClientRect();
  ui({
    overlay: S.overlay === name && top ? "" : name,
    px: bound(top ? r.left : e.clientX, 5, innerWidth - 223),
    py: top ? 37 : bound(e.clientY, 37, innerHeight - 295),
    target: file,
  });
}
const dockMenuSymbols = {
  显示收藏: "Star",
  隐藏收藏: "StarOff",
  打开全部收藏: "FolderOpen",
  最小化: "Minus",
  还原窗口: "Square",
  关闭窗口: "X",
  新建: "Plus",
  打开桌面: "Monitor",
  全部文件: "Folder",
  移到当前桌面: "PanelsTopLeft",
  从程序坞移除: "Minus",
  保留在程序坞: "Plus",
  恢复默认排列: "RotateCcw",
  自动调整大小: "ArrowUpDown",
  开启放大: "ZoomIn",
  关闭放大: "ZoomOut",
  开启自动隐藏: "PanelBottomClose",
  关闭自动隐藏: "PanelBottomOpen",
};
function Menu() {
  const topNames = Object.keys(menus).slice(0, 5);
  const topIndex = topNames.indexOf(S.overlay);
  effect(() => {
    const buttons = [
      ...document.querySelectorAll("header .logo, header .menub"),
    ];
    const switchTop = (idx) => {
      const button = buttons[idx];
      if (button && S.overlay !== topNames[idx])
        popup(topNames[idx], { currentTarget: button }, true);
    };
    let hoverTimer;
    const cancelSwitch = () => clearTimeout(hoverTimer);
    const move = (e) => {
      cancelSwitch();
      if (topIndex < 0 || e.pointerType !== "mouse" || e.buttons) return;
      const idx = buttons.indexOf(
        e.target.closest("header .logo, header .menub"),
      );
      if (idx !== -1 && idx !== topIndex)
        hoverTimer = setTimeout(() => switchTop(idx), 85);
    };
    const navigate = (e) => {
      if (e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
      if (S.overlay === "dockmenu" && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        const id = S.dockTarget;
        ui({ overlay: "" });
        if (S.dockKeyboard)
          requestAnimationFrame(() => {
            focusDockItem(
              id === "divider"
                ? document.querySelector(".dockSizer")
                : findDockApp(id),
            );
          });
        return;
      }
      const idx = topNames.indexOf(S.overlay);
      if (idx >= 0 && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        switchTop(
          (idx + (e.key === "ArrowRight" ? 1 : -1) + topNames.length) %
            topNames.length,
        );
        return;
      }
      if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
      const entries = [
        ...document.querySelectorAll(".menu button:not(:disabled)"),
      ];
      if (!entries.length) return;
      e.preventDefault();
      const pos = entries.indexOf(document.activeElement);
      let next = (pos + 1) % entries.length;
      if (e.key === "ArrowUp") next = pos <= 0 ? entries.length - 1 : pos - 1;
      if (e.key === "Home") next = 0;
      if (e.key === "End") next = entries.length - 1;
      entries[next].focus({ preventScroll: true });
      entries[next].scrollIntoView({ block: "nearest" });
    };
    if (S.overlay === "dockmenu" && S.dockKeyboard)
      document
        .querySelector(".dockActions button")
        ?.focus({ preventScroll: true });
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", cancelSwitch);
    document.addEventListener("keydown", navigate);
    return () => {
      cancelSwitch();
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", cancelSwitch);
      document.removeEventListener("keydown", navigate);
    };
  }, [topIndex, S.dockTarget, S.dockKeyboard]);
  const i = item(S.target),
    items =
      S.overlay === "file" && i
        ? [
            ["打开", () => openFile(i.id)],
            ["快速查看", () => peek(i), "Space"],
            ["重命名", () => rename(i)],
            ...(i.type === "folder"
              ? [
                  [
                    "更换文件夹颜色",
                    () => ui({ overlay: "color", target: i.id }),
                  ],
                ]
              : [
                  ["分享与关联", () => startShare("", i.id)],
                  ["导出", () => download(i)],
                ]),
            ...(!i.star || !S.cfg.dockFavorites
              ? [
                  [
                    i.star ? "在程序坞显示收藏" : "收藏到程序坞",
                    () => collectFile(i),
                  ],
                ]
              : [["取消收藏", () => patch(i.id, { star: false })]]),
            ["移到回收站", () => remove(i)],
          ]
        : [...(menus[S.overlay] || [])];
  if (S.overlay === "dockmenu") {
    const id = S.dockTarget,
      w = S.wins.find((v) => dockIdentity(v) === id);
    if (id === "favorites") {
      items.push(
        ["打开全部收藏", () => show("files", "fav")],
        [
          "隐藏收藏",
          () => config({ dockFavorites: false }),
          null,
          { group: true },
        ],
      );
    } else if (id === "divider") {
      items.push(
        [
          S.cfg.dockAutoHide ? "关闭自动隐藏" : "开启自动隐藏",
          () => config({ dockAutoHide: !S.cfg.dockAutoHide }),
          "Ctrl Alt D",
        ],
        [
          S.cfg.still ? "开启放大" : "关闭放大",
          () => config({ still: !S.cfg.still }),
        ],
        ["自动调整大小", () => config({ dockSize: null })],
        [
          S.cfg.dockFavorites ? "隐藏收藏" : "显示收藏",
          () => config({ dockFavorites: !S.cfg.dockFavorites }),
        ],
        [
          "程序坞设置…",
          () => show("settings", "", { page: 0, dockPanel: true }),
          null,
          { group: true },
        ],
        ["恢复默认排列", () => config({ dockPins: null })],
      );
    } else {
      items.push([
        apps[id][0],
        () => showDockApp(id),
        null,
        { hero: id, document: item(w?.file)?.name },
      ]);
      if (w) {
        if (!currentSpace(w))
          items.push([
            "移到当前桌面",
            () => {
              moveTo(w.id, S.space);
              show(w.id);
            },
          ]);
        items.push(
          [
            w.min ? "还原窗口" : "最小化",
            () => (w.min ? showDockApp(id) : windowPatch(w.id, { min: true })),
          ],
          ["关闭窗口", () => close(w.id)],
        );
      }
      if (["notes", "research", "board", "studio", "notebook"].includes(id))
        items.push(["新建", () => create(id)]);
      if (canPin(id))
        items.push([
          pinsFor(S.cfg).includes(id) ? "从程序坞移除" : "保留在程序坞",
          () => pinToggle(id),
          null,
          { group: true },
        ]);
      const recent = S.trail
        .map((t) => item(t.id))
        .filter((f) => f && f.type === id && !trashed(f))
        .slice(0, 4);
      if (recent.length)
        recent.forEach((f, n) =>
          items.push([
            f.name,
            () => resumeFile(f.id),
            null,
            { first: n === 0, file: f },
          ]),
        );
      if (id === "files")
        items.push(
          ["打开桌面", () => show("files", "")],
          ["全部文件", () => show("files", "all")],
        );
      if (id === "launch")
        items.push([
          "程序坞设置…",
          () => show("settings", "", { page: 0, dockPanel: true }),
          null,
          { group: true },
        ]);
    }
  }
  if (S.overlay === "窗口") {
    for (const d of spaces())
      if (d.id !== S.space) {
        items.push(["前往" + d.name, () => switchSpace(d.id)]);
        const id = active();
        if (id)
          items.push([
            "移到" + d.name,
            () => {
              moveTo(id, d.id);
              switchSpace(d.id);
            },
          ]);
      }
    for (const w of S.wins)
      items.push([apps[dockIdentity(w)][0], () => show(w.id)]);
  }
  const anchor = S.overlay === "dockmenu" && dockBounds(S.dockTarget);
  const dockTop = anchor?.top;
  return (
    <div
      className={"menu surface" + (dockTop ? " dockActions" : "")}
      role={dockTop ? "menu" : undefined}
      aria-label={dockTop ? "程序坞操作" : undefined}
      style={
        dockTop
          ? {
              left: bound(anchor.x - 115, 7, innerWidth - 237),
              bottom: innerHeight - dockTop + 8,
              maxHeight: dockTop - 44,
            }
          : { left: S.px, top: S.py, maxHeight: innerHeight - S.py - 6 }
      }
    >
      {items.map(([name, fn, hot, entry], index) => (
        <React.Fragment key={name + index}>
          {entry?.group && <div className="dockMenuLine" role="separator" />}
          {entry?.first && <div className="recentHead">最近打开</div>}
          <button
            role={dockTop ? "menuitem" : undefined}
            className={
              entry?.file
                ? "recentMenu"
                : entry?.hero
                  ? "appMenuTitle"
                  : undefined
            }
            title={entry?.file ? name : undefined}
            key={name + index}
            onClick={() => {
              ui({ overlay: "" });
              fn();
            }}
          >
            {entry?.hero ? (
              <>
                <Icon id={entry.hero} size={31} />
                <span className="flex ell">
                  {name}
                  {entry.document && (
                    <small className="ell">{entry.document}</small>
                  )}
                </span>
              </>
            ) : entry?.file ? (
              <>
                <FIcon i={entry.file} size={18} />
                <span className="flex ell">{name}</span>
              </>
            ) : dockTop ? (
              <>
                <I n={dockMenuSymbols[name] || "Settings"} size={15} />
                <span className="flex">{name}</span>
                {hot && <small>{hot}</small>}
              </>
            ) : (
              <>
                {name}
                <small>{hot}</small>
              </>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
}
function Top({ now }) {
  const current = S.wins.find((w) => w.id === active());
  const appTitle =
    current?.id === "paper" && item(current.file)?.format === "pptx"
      ? "课件阅读"
      : apps[current?.id]?.[0];
  const [online, setOnline] = state(navigator.onLine);
  effect(() => {
    const fn = () => setOnline(navigator.onLine);
    window.addEventListener("online", fn);
    window.addEventListener("offline", fn);
    return () => {
      window.removeEventListener("online", fn);
      window.removeEventListener("offline", fn);
    };
  }, []);
  return (
    <header>
      {Object.keys(menus)
        .slice(0, 5)
        .map((m, i) => (
          <button
            className={i ? "menub" : "logo line"}
            aria-expanded={S.overlay === m}
            aria-haspopup="menu"
            key={m}
            onClick={(e) => popup(m, e, true)}
          >
            {!i && <Brand />}
            {!i && active() ? (active() === "files" ? "访达" : appTitle) : m}
          </button>
        ))}
      <ShareStatus win={current} />
      <div className="flex drag" />
      {spaces().length > 1 && (
        <button
          key={S.space}
          title="切换桌面"
          aria-live="polite"
          className="spaceStatus ell"
          onClick={overview}
        >
          {spaces().find((d) => d.id === S.space)?.name}
        </button>
      )}
      <PythonStatus />
      <TimerStatus />
      <B n="PanelsTopLeft" t="窗口总览" fn={overview} />
      <B n="Search" t="全局搜索" fn={() => overlay("search")} />
      <B
        n={online ? "Wifi" : "WifiOff"}
        t={online ? "网络已连接" : "离线"}
        fn={(e) => popup("control", e, true)}
      />
      <button
        className="controlToggle"
        title="控制中心"
        aria-label="控制中心"
        onClick={() => overlay("control")}
      >
        <svg width="21" height="19" viewBox="0 0 22 20" fill="currentColor">
          <path
            fillRule="evenodd"
            d="M5 2h12a3.5 3.5 0 0 1 0 7H5a3.5 3.5 0 0 1 0-7M5 3.5a2 2 0 1 0 .01 4A2 2 0 0 0 5 3.5M5 11h12a3.5 3.5 0 0 1 0 7H5a3.5 3.5 0 0 1 0-7m12 1.5a2 2 0 1 0 .01 4A2 2 0 0 0 17 12.5"
          />
        </svg>
      </button>
      <button
        className="status"
        title="今日待办"
        onClick={() => overlay("agenda")}
      >
        {date(now)} 周{"日一二三四五六"[now.getDay()]} <b>{time(now)}</b>
      </button>
    </header>
  );
}
function FolderColor() {
  const i = item(S.target);
  return (
    <section className="surface dialog">
      <h3>{i?.name}</h3>
      <div className="line hues">
        {[202, 258, 316, 355, 29, 48, 156, 179].map((h, k) => (
          <button
            key={h}
            title={
              ["蓝色", "紫色", "粉色", "红色", "橙色", "黄色", "绿色", "青色"][
                k
              ]
            }
            style={{ background: "hsl(" + h + " 82% 61%)" }}
            onClick={() => {
              patch(i.id, { hue: h });
              ui({ overlay: "" });
            }}
          />
        ))}
      </div>
    </section>
  );
}
const Home = React.memo(function Home({ now }) {
  return (
    <main
      onContextMenu={(e) => {
        e.preventDefault();
        popup("desktop", e);
      }}
    >
      <DesktopFiles popup={popup} />
      <Islands now={now} />
    </main>
  );
});
function Launcher() {
  return <AppShelf ids={launcherIds} />;
}
const locationIcons = {
  notes: ["NotebookPen", "#cc7816"],
  writing: ["Pencil", "#2881ed"],
  latex: ["Braces", "#147eaf"],
  home: ["CalendarCheck", "#da6d30"],
  graph: ["Blend", "#9a68da"],
  raw: ["Database", "#2d939d"],
  evidence: ["Quote", "#8b66c7"],
  papers: ["BookOpen", "#4073de"],
  meeting: ["AppWindow", "#e07a22"],
  weekly: ["CalendarDays", "#dc585c"],
  assistant: ["Sparkles", "#9660db"],
  marks: ["GraduationCap", "#d4507e"],
};
function LocationIcon({ tab }) {
  const [icon, color] = locationIcons[tab] || ["FileText", "#397de1"];
  return (
    <i className="locationGlyph" style={{ "--hue": color }}>
      <I n={icon} size={18} />
    </i>
  );
}
function Matched({ text, word }) {
  const at = text.toLowerCase().indexOf(word.toLowerCase());
  return at < 0 ? (
    text
  ) : (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + word.length)}</mark>
      {text.slice(at + word.length)}
    </>
  );
}
function Search() {
  const [q, set] = state(S.query);
  const matches = React.useMemo(() => {
    const entries = suggestions(q);
    if (q && !q.trim().startsWith(">"))
      entries.push({
        name: "询问 Nexus AI",
        id: "ai",
        sub: q,
        click: () =>
          show("ai", "", {
            draft: q,
            stamp: Date.now(),
            context: "",
            refId: "",
          }),
      });
    return entries;
  }, [q, S.items, S.tasks, S.bookmarks]);
  const [index, select] = state(() =>
    S.searchSelection
      ? Math.max(
          0,
          matches.findIndex((m) => m.file === S.searchSelection),
        )
      : 0,
  );
  effect(
    () =>
      document
        .querySelector(".result.sel")
        ?.scrollIntoView({ block: "nearest" }),
    [index],
  );
  return (
    <div className="search surface">
      <div className="line">
        <I n="Search" size={24} />
        <input
          autoFocus
          className="flex"
          aria-label="全局搜索"
          placeholder="搜索文件、文献、实验和课程，或输入算式"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            select(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === " " && e.ctrlKey && matches[index]?.file) {
              e.preventDefault();
              peek(item(matches[index].file), {
                query: q,
                files: matches.filter((m) => m.file).map((m) => m.file),
              });
              return;
            }
            if (e.key === "Enter") {
              e.preventDefault();
              matches[index]?.click();
            }
            if (
              matches.length &&
              (e.key === "ArrowDown" || e.key === "ArrowUp")
            ) {
              e.preventDefault();
              select(
                (index + (e.key === "ArrowDown" ? 1 : -1) + matches.length) %
                  matches.length,
              );
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div className="scroll">
        {!matches.length && <div className="noAction">没有匹配的快捷操作</div>}
        {matches.map((m, k) => (
          <button
            key={k}
            className={
              "result line " +
              (index === k ? "sel" : "") +
              (m.excerpt ? " locationHit" : "")
            }
            onClick={m.click}
          >
            {m.excerpt ? (
              <LocationIcon tab={m.tab} />
            ) : m.file && item(m.file) ? (
              <FIcon i={item(m.file)} size={30} />
            ) : (
              <Icon id={m.id} size={30} />
            )}
            {m.excerpt ? (
              <div className="where flex">
                <div className="line">
                  <b className="ell">{m.name}</b>
                  <small className="ell">{m.sub}</small>
                </div>
                <span className="ell">
                  <Matched text={m.excerpt} word={q.trim()} />
                </span>
              </div>
            ) : (
              <>
                <b className="ell">{m.name}</b>
                <small className="ell flex">{m.sub}</small>
              </>
            )}
            <I n="CornerDownLeft" size={14} />
          </button>
        ))}
      </div>
      <div className="searchHint">
        <span>
          <kbd>↑ ↓</kbd> 选择
        </span>
        <span>
          <kbd>Enter</kbd> 打开
        </span>
        {matches[index]?.file && (
          <span>
            <kbd>Ctrl Space</kbd> 预览
          </span>
        )}
        <span className="flex" />
        <span>
          输入 <kbd>&gt;</kbd> 查看快捷操作
        </span>
      </div>
    </div>
  );
}
export function drag(e, fn, finishDrag) {
  if (e.button !== 0) return;
  e.preventDefault();
  const x = e.clientX,
    y = e.clientY;
  let pending,
    raf = 0;
  function flush() {
    raf = 0;
    const ev = pending;
    if (!ev) return;
    pending = null;
    fn(ev.clientX - x, ev.clientY - y, ev);
  }
  function move(ev) {
    pending = ev;
    if (!raf) raf = requestAnimationFrame(flush);
  }
  function stop(ev) {
    cancelAnimationFrame(raf);
    if (ev.type === "pointerup") flush();
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", stop);
    window.removeEventListener("pointercancel", stop);
    window.removeEventListener("blur", stop);
    document.body.classList.remove("moving");
    finishDrag?.(ev.type === "pointerup");
    saveCourseGeometry();
  }
  document.body.classList.add("moving");
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", stop);
  window.addEventListener("pointercancel", stop);
  window.addEventListener("blur", stop);
}
class Catch extends React.Component {
  state = { error: "" };
  static getDerivedStateFromError(e) {
    return { error: e.message };
  }
  render() {
    return this.state.error ? (
      <div className="empty">应用遇到问题，请关闭重试。{this.state.error}</div>
    ) : (
      this.props.children
    );
  }
}
// Moving a frame, opening a menu or rendering a toast need not rerender each editor.
const Pane = React.memo(function Pane({
  id,
  items,
  chat,
  bookmarks,
  cfg,
  credential,
  tasks,
  cards,
  today,
  ...props
}) {
  const C = components[id];
  return <C w={{ id, ...props }} i={item(props.file)} />;
});
function Window({ w, index, layout, deskHeight }) {
  const away = !currentSpace(w),
    expose = S.overlay === "overview" && !away;
  const { id } = w,
    expanded = S.appFull === id,
    max = expanded || w.max,
    W = innerWidth,
    H = deskHeight;
  const half = dividerX(),
    split = w.tile && !max;
  const pane = layout?.frames[id];
  const inClass = !!pane || (layout?.floating && layout.group.includes(w));
  const width =
      pane?.width ??
      (split ? (w.tile === "left" ? half : W - half) - 4 : Math.min(W, w.w)),
    height = pane?.height ?? (split ? H : Math.min(H, w.h)),
    x =
      pane?.x ??
      (split ? (w.tile === "left" ? 2 : half + 2) : bound(w.x, 0, W - width)),
    y = pane?.y ?? (split ? 0 : bound(w.y, 0, H - height));
  const { x: frameX, y: frameY, w: frameW, h: frameH, ...documentProps } = w;
  if (id === "lecture" && w.lessonLayout && w.tile === "left") {
    const peer = S.wins.findLast(
      (other) =>
        other.space === w.space &&
        !other.min &&
        !other.max &&
        other.tile === "right",
    );
    if (peer && !peer.quickReview && ["notes", "notebook"].includes(peer.id))
      documentProps.pairedFile = peer.file;
  }
  function moveWindow(e) {
    if (expanded) return;
    if (e.target.closest("button")) return;
    if (pane && !max) {
      drag(
        e,
        (dx, dy, ev) => {
          const over = dropTarget(layout.frames, id, ev);
          if (over !== S.classDrop) ui({ classDrop: over });
        },
        (commit) => {
          if (commit && S.classDrop) exchange(id, S.classDrop);
          ui({ classDrop: null });
        },
      );
      return;
    }
    let snap = "",
      moving = false;
    const normalW = max || split ? Math.min(w.w, W) : width,
      normalH = max || split ? Math.min(w.h, H) : height;
    const grab = (e.clientX - (max ? 0 : x)) / (max ? W : width);
    function preview(side) {
      if (snap === side) return;
      snap = side;
      ui({ snap });
    }
    drag(
      e,
      (a, b, ev) => {
        if (!moving && Math.hypot(a, b) < 4) return;
        moving = true;
        preview(
          ev.clientX < 12
            ? "left"
            : ev.clientX >= W - 12
              ? "right"
              : ev.clientY < 35
                ? "max"
                : "",
        );
        change({
          max: false,
          tile: null,
          w: normalW,
          h: normalH,
          x: bound(ev.clientX - grab * normalW, 0, W - normalW),
          y: bound((max ? 0 : y) + b, 0, H - normalH),
        });
      },
      (commit) => {
        if (snap && commit)
          change({ max: snap === "max", tile: snap === "max" ? null : snap });
        preview("");
      },
    );
  }
  const change = (v) => windowPatch(id, v),
    zoom = () => (expanded ? appScreen(null) : change({ max: !max }));
  return (
    <article
      className={"win surface " + (active() === id ? "front" : "")}
      data-app={id}
      data-expanded={expanded || undefined}
      data-class-pane={inClass ? id : undefined}
      data-drop-target={S.classDrop === id || undefined}
      tabIndex={-1}
      data-sidebar={w.noSidebar ? "hidden" : "open"}
      data-layout={split ? w.tile : max ? "max" : "free"}
      style={{
        zIndex: 5 + index,
        display: w.min || away ? "none" : "flex",
        left: max ? 0 : x,
        top: expanded ? 0 : max ? 34 : y + 35,
        width: max ? W : width,
        height: expanded ? innerHeight : max ? H + 4 : height,
        ...(expose
          ? overviewLayout(
              w,
              S.wins.filter(currentSpace).indexOf(w),
              width,
              height,
            )
          : {}),
      }}
      onPointerDownCapture={(e) => {
        if (expose) return;
        if (active() !== id) show(id);
      }}
    >
      {expose && (
        <button
          className="overviewHit"
          draggable
          onDragStart={(e) => spaceDrag(e, id)}
          aria-label={"切换到" + apps[dockIdentity(w)][0]}
          onClick={() => show(id)}
        >
          <span>
            {apps[dockIdentity(w)][0]}
            {item(w.file)?.name && " · " + item(w.file).name}
            {w.min && " · 已最小化"}
          </span>
        </button>
      )}
      <div
        className="title line"
        onDoubleClick={(e) => {
          if (!e.target.closest("button")) zoom();
        }}
        onPointerDown={moveWindow}
      >
        <Lights
          w={w}
          zoom={(e) => (e.altKey ? zoom() : appScreen(expanded ? null : id))}
          close={() => close(id)}
        />
        {["files", "settings", "tools"].includes(id) && (
          <B
            c="sidebarSwitch"
            n="PanelLeft"
            t={w.noSidebar ? "显示边栏" : "隐藏边栏"}
            fn={() => change({ noSidebar: !w.noSidebar })}
          />
        )}
        {!expanded && <Arrange w={w} onChange={change} />}
        <Icon id={id} size={21} />
        <b>{apps[id][0]}</b>
        <small className="ell flex">{item(w.file)?.name}</small>
      </div>
      <div className="content flex">
        <Catch>
          <Pane
            {...documentProps}
            classPane={inClass ? id : undefined}
            w={max ? W : width}
            h={expanded ? innerHeight : max ? H + 4 : height}
            away={away}
            items={S.items}
            chat={id === "ai" ? S.chat : null}
            bookmarks={id === "browser" ? S.bookmarks : null}
            cfg={S.cfg}
            credential={id === "settings" ? S.key : undefined}
            cards={id === "notebook" ? S.cards : null}
            tasks={id === "tasks" || id === "research" ? S.tasks : null}
            today={day()}
          />
        </Catch>
      </div>
      {!max &&
        !pane &&
        ["n", "s", "w", "e", "nw", "ne", "sw", "se"].map((dir) => (
          <div
            key={dir}
            className={dir === "se" ? "resizer" : "winEdge"}
            data-edge={dir}
            onPointerDown={(e) =>
              drag(e, (a, b) => {
                const minW = Math.min(width, 370),
                  minH = Math.min(height, 320);
                const l = dir.includes("w")
                    ? bound(x + a, 0, x + width - minW)
                    : x,
                  r = dir.includes("e")
                    ? bound(x + width + a, x + minW, W)
                    : x + width,
                  t = dir.includes("n")
                    ? bound(y + b, 0, y + height - minH)
                    : y,
                  bottom = dir.includes("s")
                    ? bound(y + height + b, y + minH, H)
                    : y + height;
                change({ tile: null, x: l, y: t, w: r - l, h: bottom - t });
              })
            }
          />
        ))}
    </article>
  );
}
function Dialog() {
  const d = S.dialog;
  return (
    <form
      className="dialog surface"
      onSubmit={(e) => {
        e.preventDefault();
        finish(
          d.defaultValue === null ? true : e.target.elements.value.value.trim(),
        );
      }}
    >
      <Icon
        id={
          d.title.includes("文件夹")
            ? "folder"
            : d.title.includes("删除") || d.title.includes("回收")
              ? "bin"
              : active() || "files"
        }
        size={48}
      />
      <h3>{d.title}</h3>
      {d.info && <p>{d.info}</p>}
      {d.defaultValue !== null && (
        <input
          name="value"
          autoFocus
          onFocus={(e) => e.target.select()}
          defaultValue={d.defaultValue}
          required
        />
      )}
      <div className="line">
        <div className="flex" />
        <B fn={() => finish(null)}>取消</B>
        <button className="btn primary">确定</button>
      </div>
    </form>
  );
}
// Keep the mounted DOM stable. Moving a webview or iframe in the document reloads it.
const renderOrder = Object.keys(components);
function useWindowFocus(o, dialog, wins) {
  const last = useRef(new Map()),
    front = active(),
    cover = !!(o || dialog);
  React.useLayoutEffect(() => {
    const save = (e) => {
      const node = e.target,
        id = node.closest?.(".win")?.dataset.app;
      if (id && node.matches('input,textarea,select,[contenteditable="true"]'))
        last.current.set(id, node);
    };
    document.addEventListener("focusin", save);
    return () => document.removeEventListener("focusin", save);
  }, []);
  React.useLayoutEffect(() => {
    if (cover) {
      if (!document.activeElement.closest(".shield"))
        document
          .querySelector(".shield, .overviewBg")
          ?.focus({ preventScroll: true });
      return;
    }
    if (S.returnIcon) {
      const icon = [
        ...document.querySelectorAll(
          S.returnToStudy
            ? ".learnHub .learnFile[data-study]"
            : S.returnToList
              ? ".fileRow button[data-file]"
              : ".deskFile[data-file]",
        ),
      ].find(
        (node) =>
          (S.returnToStudy ? node.dataset.study : node.dataset.file) ===
          S.returnIcon,
      );
      ui({ returnIcon: null, returnToList: false, returnToStudy: false });
      if (icon) {
        icon.focus({ preventScroll: true });
        icon.scrollIntoView({ block: "nearest" });
        return;
      }
    }
    const el = document.querySelector(".win.front");
    if (!el) return;
    const saved = last.current.get(front);
    const focus =
      front === "ai"
        ? el.querySelector(
            ".chatDrafts input, .chatHistory input, .composer textarea",
          )
        : saved?.isConnected && el.contains(saved)
          ? saved
          : null;
    if (el.contains(document.activeElement) && front !== "ai") return;
    // A reading pane can keep its editor mounted but hidden for native undo.
    // Never leave keyboard input in the previous app if focus() fails.
    if (focus?.getClientRects().length) focus.focus({ preventScroll: true });
    if (!el.contains(document.activeElement)) {
      const pane = el.querySelector(".courseNotes .noteBody .read");
      (pane || el).focus({ preventScroll: true });
    }
  }, [front, cover, o, dialog]);
}
function Switcher() {
  const { ids, pos } = S.switcher;
  const id = ids[pos];
  const current = S.wins.find((w) => w.id === id);
  const title = apps[dockIdentity(current)][0];
  const space = spaces().find((d) => d.id === (current.space || "home"));
  const file = item(current.file)?.name;
  const detail = [
    file,
    spaces().length > 1 && space?.name,
    current.min && "已最小化",
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="switcher surface" role="group" aria-label="切换窗口">
      <div className="line">
        {ids.map((key, j) => {
          const w = S.wins.find((w) => w.id === key);
          const app = dockIdentity(w);
          return (
            <button
              key={key}
              className={j === pos ? "sel" : ""}
              aria-label={apps[app][0]}
              aria-current={j === pos ? "true" : undefined}
              data-minimized={w.min || undefined}
              onPointerMove={() => {
                if (j !== pos) ui({ switcher: { ids, pos: j } });
              }}
              onClick={() => {
                ui({ switcher: null });
                show(key);
              }}
            >
              <Icon id={app} size="clamp(38px,4vw,57px)" />
            </button>
          );
        })}
      </div>
      <div className="switchCaption" aria-live="polite">
        <b>{title}</b>
        {detail && <span className="ell">{detail}</span>}
      </div>
    </div>
  );
}
function Desktop() {
  const { ready, overlay: o, dialog, cfg, wins, notice, failure } = useOS();
  useCourseMemory();
  effect(() => {
    if (ready)
      pruneSessions(
        (id) => item(id)?.type === "notebook" && !trashed(item(id)),
      );
  }, [ready, S.items]);
  effect(
    () =>
      window.onPythonExit?.((id) => {
        if (!sessionFor(id)) return;
        releaseSession(id, { notify: false });
        toast(
          (item(id)?.name || "笔记本") +
            " · Python 内核已退出，已保存的输出仍在",
        );
      }),
    [],
  );
  effect(() => {
    if (ready) window.dispatchEvent(new Event("nexus-first-frame"));
    else if (failure)
      window.dispatchEvent(
        new CustomEvent("nexus-start-failed", { detail: failure }),
      );
  }, [ready, failure]);
  effect(() => {
    if (!ready) return;
    // Only remember a bundled palette, never a path or a personal wallpaper.
    try {
      localStorage.setItem(
        "nexus:opening",
        cfg.wall === 5
          ? "wave"
          : cfg.wall >= 0 && cfg.wall < 3
            ? "lake"
            : "coast",
      );
    } catch {}
  }, [ready, cfg.wall]);
  React.useLayoutEffect(() => {
    if (S.appFull && (active() !== S.appFull || o === "overview"))
      appScreen(null);
  }, [S.appFull, active(), o]);
  useWindowFocus(o, dialog, wins);
  effect(installLessonKeys, []);
  effect(() => {
    if (!window.onScreenCommand) return;
    window.desktop("shell-full").then((shellFull) => ui({ shellFull }));
    return window.onScreenCommand((command, guestId) => {
      // A presentation manages its own screen session and exit shortcut.
      if (document.querySelector(".pwStage")) return;
      if (
        command === "share" &&
        !S.overlay &&
        !S.dialog &&
        !S.switcher &&
        !document.querySelector("dialog[open]")
      ) {
        const guest = [...document.querySelectorAll(".win webview")].find(
          (el) => {
            try {
              return el.getWebContentsId() === guestId;
            } catch {
              return false;
            }
          },
        );
        const id = guest?.closest(".win")?.dataset.app;
        if (!["lecture", "browser", "insight"].includes(id)) return;
        if (active() !== id) show(id);
        return requestAnimationFrame(() => {
          if (active() === id && !S.overlay && !S.dialog) startShare();
        });
      }
      if (command === "toggle") toggleScreen();
      if (command === "escape" && S.appFull && !S.overlay && !S.dialog)
        appScreen(null);
    });
  }, []);
  const [now, tick] = state(new Date());
  effect(() => {
    const t = setInterval(() => tick(new Date()), 10000);
    window.onresize = () => ui({});
    const finishSwitch = (e) => {
      if (!S.switcher || !["Control", "Enter"].includes(e.key)) return;
      const { ids, pos } = S.switcher;
      ui({ switcher: null });
      if (S.wins.some((w) => w.id === ids[pos])) show(ids[pos]);
    };
    const cancelSwitch = (e) => {
      if (S.switcher && !e?.target?.closest?.(".switcher"))
        ui({ switcher: null });
    };
    window.addEventListener("keyup", finishSwitch);
    window.addEventListener("pointerdown", cancelSwitch);
    window.addEventListener("blur", cancelSwitch);
    // Keep Ctrl+Enter and arrows in the switcher from reaching the editor
    // underneath it (e.g. running a notebook cell by accident).
    const switchKey = (e) => {
      if (e.isComposing || !S.ready || document.querySelector("dialog[open]"))
        return;
      if (
        !S.overlay &&
        !S.dialog &&
        !S.switcher &&
        e.ctrlKey &&
        e.shiftKey &&
        !e.altKey &&
        e.code === "KeyL"
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) startShare();
        return;
      }
      if (
        e.ctrlKey &&
        e.key === "Tab" &&
        !S.overlay &&
        !S.dialog &&
        S.wins.length
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        const ids = S.switcher?.ids || switchOrder().map((w) => w.id);
        const start = S.switcher?.pos ?? (active() || e.shiftKey ? 0 : -1);
        ui({
          switcher: {
            ids,
            pos: (start + ids.length + (e.shiftKey ? -1 : 1)) % ids.length,
          },
        });
        return;
      }
      if (S.switcher) {
        e.stopPropagation();
        const { ids, pos } = S.switcher;
        if (e.key === "Escape") ui({ switcher: null });
        else if (e.key === "Enter") finishSwitch(e);
        else if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
          const step = e.key === "ArrowLeft" ? -1 : 1;
          ui({
            switcher: { ids, pos: (pos + step + ids.length) % ids.length },
          });
        }
        e.preventDefault();
        return;
      }
    };
    window.addEventListener("keydown", switchKey, true);
    window.onkeydown = (e) => {
      if (!S.ready) return;
      if (e.isComposing || document.querySelector("dialog[open]")) return;
      if (
        S.overlay === "overview" &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        ["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(e.key)
      ) {
        e.preventDefault();
        const strip = document.activeElement.closest(".spaceList");
        const controls = strip
          ? [...strip.querySelectorAll(".spaceMini, .spacePlus")]
          : S.wins
              .filter(currentSpace)
              .map((w) =>
                document.querySelector(
                  '.win[data-app="' + w.id + '"] .overviewHit',
                ),
              )
              .filter(Boolean);
        if (!controls.length) return;
        const at = controls.indexOf(document.activeElement);
        const cols = Math.ceil(Math.sqrt(controls.length));
        const step = {
          ArrowLeft: -1,
          ArrowRight: 1,
          ArrowDown: cols,
          ArrowUp: -cols,
        }[e.key];
        const to =
          at < 0
            ? Math.max(
                0,
                controls.findIndex((el) => el.closest(".front")),
              )
            : (at + step + controls.length) % controls.length;
        controls[to].focus({ preventScroll: true });
        if (strip)
          controls[to].scrollIntoView({ block: "nearest", inline: "nearest" });
        return;
      }
      if (S.overlay === "peek" && !S.dialog) {
        const media = e.target.closest?.("video, audio");
        if (
          e.key === "Escape" ||
          (e.ctrlKey && e.key.toLowerCase() === "w") ||
          (e.key === " " &&
            !e.defaultPrevented &&
            !e.repeat &&
            !media &&
            !e.target.closest?.("button"))
        ) {
          e.preventDefault();
          dismissPeek();
          return;
        }
        if (!media && !e.altKey && !e.ctrlKey && !e.metaKey) {
          const step = {
            ArrowUp: -1,
            ArrowLeft: -1,
            ArrowDown: 1,
            ArrowRight: 1,
          }[e.key];
          if (step) {
            e.preventDefault();
            cyclePeek(step);
            return;
          }
          if (e.key === "Enter" && !e.target.closest?.("button")) {
            e.preventDefault();
            openFile(S.target);
            return;
          }
        }
      }
      if (e.key === "Tab" && (S.overlay || S.dialog)) {
        const scope = document.querySelector(
          S.overlay === "overview" ? ".overview" : ".shield",
        );
        if (scope) {
          const targets = [
            ...scope.querySelectorAll(
              S.overlay === "overview"
                ? ".overviewHit,.spacesRail button:not(:disabled)"
                : "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)",
            ),
          ].filter((n) => n.offsetWidth);
          e.preventDefault();
          if (targets.length) {
            const idx = targets.indexOf(document.activeElement);
            targets[
              (idx + (e.shiftKey ? (idx < 0 ? 0 : -1) : 1) + targets.length) %
                targets.length
            ].focus();
          }
          return;
        }
      }

      if (
        e.key === "Escape" &&
        S.appFull &&
        !S.dialog &&
        !S.overlay &&
        !e.defaultPrevented
      )
        return appScreen(null);
      if (e.key === "Escape")
        return S.dialog ? finish(null) : ui({ overlay: "" });
      if (S.dialog) return;
      if (S.overlay && e.ctrlKey && e.key.toLowerCase() === "w") {
        e.preventDefault();
        ui({ overlay: "" });
        return;
      }
      if (["kernels", "share"].includes(S.overlay)) return;
      if (e.altKey && e.code === "Space") {
        e.preventDefault();
        overlay("search");
        return;
      }
      if (!e.ctrlKey) return;
      if (
        !S.overlay &&
        !S.appFull &&
        e.code === "F3" &&
        !e.altKey &&
        !e.shiftKey
      ) {
        e.preventDefault();
        focusDock();
        return;
      }
      if (
        !S.overlay &&
        !S.appFull &&
        e.altKey &&
        !e.shiftKey &&
        e.code === "KeyD"
      ) {
        e.preventDefault();
        config({ dockAutoHide: !S.cfg.dockAutoHide });
        return;
      }
      if (
        !e.altKey &&
        ["ArrowLeft", "ArrowRight"].includes(e.key) &&
        !e.target.closest?.("input,textarea,select,[contenteditable=true]") &&
        (!S.overlay || S.overlay === "overview")
      ) {
        e.preventDefault();
        stepSpace(e.key === "ArrowRight" ? 1 : -1, e.shiftKey);
        return;
      }
      if (
        e.key === "ArrowUp" &&
        !e.target.closest?.("input,textarea,[contenteditable=true]")
      ) {
        e.preventDefault();
        overview();
        return;
      }
      if (e.altKey && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        tile(e.key === "ArrowRight");
        return;
      }
      const fn = {
        t: e.shiftKey && !S.overlay && reopenDocument,
        k: () => overlay("search"),
        j: () => show("ai"),
        ",": () => show("settings"),
        m: () => {
          if (active() && !S.overlay) windowPatch(active(), { min: true });
        },
        n: () => create(e.shiftKey ? "notebook" : "notes"),
        w: () => {
          const win = S.wins.find((w) => w.id === active());
          if (win?.id === "notebook" && win.quickReview && win.file)
            show("notebook", win.file);
          else close(active());
        },
        d: e.shiftKey && desktop,
      }[e.key.toLowerCase()];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    return () => {
      clearInterval(t);
      window.removeEventListener("keyup", finishSwitch);
      window.removeEventListener("keydown", switchKey, true);
      window.removeEventListener("pointerdown", cancelSwitch);
      window.removeEventListener("blur", cancelSwitch);
    };
  }, []);
  if (!ready) return null;
  const layout = classroom();
  const deskHeight = workspaceHeight();
  return (
    <div
      data-shell-full={S.shellFull || undefined}
      data-app-full={S.appFull || undefined}
      data-dock-menu={o === "dockmenu" || o === "dockstack" || undefined}
      data-dock-hide={cfg.dockAutoHide || undefined}
      className={
        "desktop " +
        (cfg.dark ? "dark " : "") +
        (cfg.clear ? "clear " : "") +
        (o === "overview" ? "overview" : "")
      }
      style={{
        "--opacity": (100 - (cfg.glass ?? 62)) / 100,
        "--desk-lower": innerHeight - deskHeight - 35 + "px",
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        ingest(e.dataTransfer.files).catch((e) => toast(e.message));
      }}
    >
      <div
        className={"wall wall" + cfg.wall}
        style={
          cfg.wall === 3 ? { backgroundImage: 'url("' + cfg.custom + '")' } : {}
        }
      />
      {S.snap && (
        <div
          className={"snapPreview " + S.snap}
          style={
            S.snap === "max"
              ? undefined
              : {
                  width:
                    (S.snap === "left" ? dividerX() : innerWidth - dividerX()) -
                    4,
                }
          }
        />
      )}
      {S.switcher &&
        S.switcher.ids.every((id) => wins.some((w) => w.id === id)) && (
          <Switcher />
        )}
      <Top now={now} />
      <Home
        trail={S.trail}
        now={now}
        items={S.items}
        tasks={S.tasks}
        cfg={cfg}
        width={innerWidth}
        height={deskHeight}
      />
      {renderOrder
        .filter((id) => wins.some((w) => w.id === id))
        .map((id) => {
          const index = wins.findIndex((w) => w.id === id),
            w = wins[index];
          return (
            <Window
              key={id}
              w={w}
              index={index}
              layout={layout}
              deskHeight={deskHeight}
            />
          );
        })}
      {S.appFull ? null : layout ? (
        <ClassHandles layout={layout} drag={drag} />
      ) : (
        <SplitHandle drag={drag} />
      )}
      {(S.shellFull || cfg.dockAutoHide) && (
        <div className="dockEdge" aria-hidden="true" />
      )}
      <Dock />
      {o === "overview" && <Spaces />}
      {o === "overview" && (
        <button
          className="overviewBg"
          aria-label="退出总览"
          onClick={() => ui({ overlay: "" })}
        >
          {wins.some(currentSpace)
            ? "拖动窗口到上方桌面，或点按窗口返回"
            : "这个桌面没有打开的窗口，点按此处返回"}
        </button>
      )}
      {((o && o !== "overview") || dialog) && (
        <div
          tabIndex={-1}
          className={
            "shield " +
            (o === "launch"
              ? "blur"
              : o === "share"
                ? "dim shareShield"
                : o === "search" || dialog
                  ? "dim"
                  : ["peek", "color"].includes(o)
                    ? ""
                    : "nonmodal")
          }
          onPointerDown={(e) => {
            if (e.target === e.currentTarget)
              dialog
                ? finish(null)
                : o === "peek"
                  ? dismissPeek()
                  : ui({ overlay: "" });
          }}
        >
          {dialog ? (
            <Dialog />
          ) : o === "launch" ? (
            <Launcher />
          ) : o === "dockstack" ? (
            <DockStack />
          ) : o === "search" ? (
            <Search />
          ) : o === "share" && S.transfer ? (
            <ShareSheet data={S.transfer} />
          ) : o === "kernels" ? (
            <SessionList />
          ) : o === "control" ? (
            <Controls desktop={desktop} />
          ) : o === "focus" ? (
            <FocusPanel />
          ) : o === "agenda" ? (
            <Agenda />
          ) : o === "peek" ? (
            <QuickLook />
          ) : o === "color" ? (
            <FolderColor />
          ) : (
            <Menu />
          )}
        </div>
      )}
      <UpdateSignal />
      {(notice || failure) && (
        <div className="toast" role={failure ? "alert" : "status"}>
          {failure || notice}
        </div>
      )}
    </div>
  );
}
createRoot(document.querySelector("#root")).render(<Desktop />);
boot().catch((e) => ui({ failure: "无法打开本地数据库 " + e.message }));
