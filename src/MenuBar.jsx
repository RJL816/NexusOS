import { filePath } from "./sourceLinks";
import { openDocuments } from "./ui";
import { version as nexusVersion } from "../package.json";
import React, {
  useState as state,
  useEffect as effect,
  useRef,
  useLayoutEffect,
} from "react";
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
  ask,
  time,
  date,
  remove,
  rename,
  names,
} from "./model";
import { ingest, pick, download } from "./storage";
import { I, B, Icon, FIcon, Brand } from "./ui";
import {
  spaces,
  addSpace,
  moveTo,
  switchSpace,
  saveLayout,
  restoreLayout,
} from "./spaces";
import { ShareStatus, startShare } from "./ShareSheet";
import { PythonStatus } from "./PythonPanel";
import { TimerStatus, peek } from "./deskscape";
import {
  collectFile,
  dockBounds,
  focusDockItem,
  findDockApp,
  pinToggle,
} from "./dockState";
import { pinsFor, canPin } from "./dockMath.mjs";
import {
  bound,
  desktop,
  overview,
  switchOrder,
  tile,
  appScreen,
  toggleScreen,
  currentWindow,
  sidebarButton,
  toggleSidebar,
  arrangeWindow,
  canArrange,
  canUndoArrangement,
} from "./windowOps";
const folder = async () => {
  const name = await ask("新建文件夹", "未命名文件夹");
  if (name) add("folder", name);
};
const topNames = () => [
  "Nexus OS",
  ...(active() ? ["app"] : []),
  "文件",
  "查看",
  "窗口",
  "帮助",
];
const appName = (w) =>
  w?.id === "paper" && item(w.file)?.format === "pptx"
    ? "课件阅读"
    : w?.id === "files"
      ? "访达"
      : apps[w?.id]?.[0] || "Nexus OS";
function menuData(name) {
  const w = currentWindow(),
    id = w?.id,
    title = appName(w),
    file = item(w?.file);
  const settings = () => show("settings"),
    group = { group: true };
  const side = sidebarButton();
  const sidebar = side
    ? [
        [
          side.getAttribute("aria-expanded") === "true"
            ? "隐藏边栏"
            : "显示边栏",
          toggleSidebar,
          "Ctrl Shift S",
        ],
      ]
    : [];
  const picker = document.querySelector(".win.front [data-document-picker]");
  const choose = picker?.getClientRects().length
    ? [["切换" + names[id] + "…", () => openDocuments(), "Ctrl O"]]
    : [];
  const regular = { disabled: !w },
    canPlace = canArrange(w),
    placement = { disabled: !canPlace };
  switch (name) {
    case "Nexus OS":
      return [
        [
          "关于 Nexus OS",
          () => show("settings", "", { page: 3 }),
          null,
          { detail: nexusVersion },
        ],
        ["设置", settings, "Ctrl ,", group],
        ["应用启动台", () => overlay("launch")],
        ["全局搜索", () => overlay("search"), "Ctrl K"],
        ...(window.desktop
          ? [
              ["最小化 Nexus", () => window.desktop("min"), null, group],
              ["最大化或还原", () => window.desktop("max")],
              [
                S.shellFull ? "退出桌面全屏" : "桌面全屏",
                () => toggleScreen(true),
                "F11",
              ],
              ["退出 Nexus OS", () => window.desktop("close"), "Alt F4", group],
            ]
          : []),
      ];
    case "app": {
      if (!w) return [];
      const actions = {
        files: [
          ["全部文件", () => show("files", "all")],
          ["收藏", () => show("files", "fav")],
          ["回收站", () => show("files", "bin")],
        ],
        research: [["新建研究课题", () => create("research")]],
        lecture: [
          ["添加 B 站课程", addVideo],
          ["返回学习中心", () => show("notebook", "")],
        ],
        notebook: [
          ["学习中心", () => show("notebook", "")],
          ["新建 Python 笔记本", () => create("notebook"), "Ctrl Shift N"],
        ],
        notes: [["新建笔记", () => create("notes"), "Ctrl N"]],
        board: [["新建画布", () => create("board")]],
        paper: [
          [
            "导入论文或课件",
            () => pick((f) => ingest(f, "", true), ".pdf,.pptx"),
          ],
        ],
        studio: [["新建网页项目", () => create("studio")]],
        tasks: [
          ["今日待办", () => overlay("agenda")],
          ["专注计时", () => overlay("focus")],
        ],
        ai: [["AI 模型设置", () => show("settings", "", { page: 1 })]],
        settings: [
          ["桌面与外观", () => show("settings", "", { page: 0 })],
          ["检查更新…", () => show("settings", "", { page: 3 })],
        ],
      };
      const primary = [...(actions[id] || []), ...choose, ...sidebar];
      if (file && !trashed(file) && file.type === id)
        primary.push(
          ["重命名…", () => rename(file)],
          ["分享与关联", () => startShare("", file.id), "Ctrl Shift L"],
        );
      return [
        ...primary,
        ...(id !== "settings"
          ? [["设置…", settings, "Ctrl ,", { group: !!primary.length }]]
          : []),
        ...(["lecture", "insight"].includes(id)
          ? [
              [
                pinsFor(S.cfg).includes(id) ? "从程序坞移除" : "保留在程序坞",
                () => pinToggle(id),
              ],
            ]
          : []),
        [
          "最小化" + title,
          () => windowPatch(id, { min: true }),
          "Ctrl M",
          group,
        ],
        ["关闭" + title, () => close(id), "Ctrl W"],
      ];
    }
    case "文件": {
      const recent = S.trail
        .map((t) => item(t.id))
        .filter((f) => f && !trashed(f))
        .slice(0, 10);
      return [
        ["新建笔记", () => create("notes"), "Ctrl N"],
        ["新建 Python 笔记本", () => create("notebook"), "Ctrl Shift N"],
        ["新建画布", () => create("board")],
        ["新建文件夹", folder],
        ["导入文件", () => pick((f) => ingest(f)), null, group],
        ["添加 B 站课程", addVideo],
        ...choose,
        [
          "最近打开",
          null,
          null,
          { group: true, submenu: recent, disabled: !recent.length },
        ],
        [
          "重新打开刚关闭的文档",
          reopenDocument,
          "Ctrl Shift T",
          {
            disabled: !S.recentlyClosed.some(
              (k) => item(k) && !trashed(item(k)),
            ),
          },
        ],
        ["分享与关联", () => startShare(), "Ctrl Shift L", group],
      ];
    }
    case "查看":
      return [
        ["全局搜索", () => overlay("search"), "Ctrl K"],
        ...sidebar,
        ["显示桌面", desktop, "Ctrl Shift D", group],
        [
          "桌面组件",
          () => config({ widgets: !S.cfg.widgets }),
          null,
          { checked: S.cfg.widgets },
        ],
        [
          "桌面文件",
          () => config({ hideFiles: !S.cfg.hideFiles }),
          null,
          { checked: !S.cfg.hideFiles },
        ],
        [
          "桌面时钟",
          () => config({ clock: !S.cfg.clock }),
          null,
          { checked: S.cfg.clock },
        ],
        [
          "深色模式",
          () => config({ dark: !S.cfg.dark }),
          null,
          { checked: S.cfg.dark, group: true },
        ],
        [
          "自动隐藏程序坞",
          () => config({ dockAutoHide: !S.cfg.dockAutoHide }),
          "Ctrl Alt D",
          { checked: !!S.cfg.dockAutoHide },
        ],
        [
          "程序坞设置…",
          () => show("settings", "", { page: 0, dockPanel: true }),
        ],
      ];
    case "窗口":
      return [
        ["窗口总览", overview, "Ctrl ↑"],
        [
          "切换到上个窗口",
          () => {
            const prev = switchOrder().find((a) => a.id !== active());
            if (prev) show(prev.id);
          },
          "Ctrl Tab",
          { disabled: !S.wins.some((a) => a.id !== id) },
        ],
        [
          "平铺到左侧",
          () => tile(false),
          "Ctrl Alt ←",
          { ...placement, group: true },
        ],
        ["平铺到右侧", () => tile(true), "Ctrl Alt →", placement],
        ["居中", () => arrangeWindow(w, "center"), null, placement],
        ["填满", () => arrangeWindow(w, "full"), null, placement],
        ...(canUndoArrangement(w)
          ? [["恢复上次排列", () => arrangeWindow(w, "undo"), null, placement]]
          : []),
        ["当前应用全屏", () => appScreen(id), null, regular],
        [
          "最小化当前窗口",
          () => windowPatch(id, { min: true }),
          "Ctrl M",
          { ...regular, group: true },
        ],
        ["关闭当前窗口", () => close(id), "Ctrl W", regular],
        ["新建桌面", () => addSpace(true), null, group],
        ["记住桌面布局", saveLayout, null, regular],
        [
          "恢复桌面布局",
          restoreLayout,
          null,
          { disabled: !S.cfg.layouts?.[S.space] },
        ],
        ...spaces()
          .filter((d) => d.id !== S.space)
          .flatMap((d) => [
            ["前往" + d.name, () => switchSpace(d.id)],
            ...(id
              ? [
                  [
                    "移到" + d.name,
                    () => {
                      moveTo(id, d.id);
                      switchSpace(d.id);
                    },
                  ],
                ]
              : []),
          ]),
        ...[...S.wins]
          .reverse()
          .map((win, k) => [
            apps[dockIdentity(win)][0],
            () => show(win.id),
            null,
            {
              group: !k,
              checked: win.id === id,
              min: win.min,
              detail: win.min ? "已最小化" : item(win.file)?.name,
            },
          ]),
      ];
    case "帮助":
      return [
        [
          "使用指南",
          () =>
            item("hello") && !trashed(item("hello"))
              ? openFile("hello")
              : show("settings", "", { page: 3 }),
        ],
        ["键盘快捷键", () => overlay("keyGuide"), "Ctrl Shift /"],
        ["询问 Nexus AI", () => show("ai"), "Ctrl J", group],
      ];
    case "desktop":
      return [
        ["新建文件夹", folder],
        ["新建笔记", () => create("notes")],
        ["新建画布", () => create("board")],
        ["导入文件", () => pick((f) => ingest(f)), null, group],
        ["立即搜索", () => overlay("search"), "Ctrl K"],
        ["整理图标", () => config({ places: {} }), null, group],
        ["显示或隐藏文件", () => config({ hideFiles: !S.cfg.hideFiles })],
        ["个性化桌面", () => show("settings", "", { page: 0 })],
      ];
    default:
      return [];
  }
}
const addVideo = () =>
  show("lecture", "", {
    stamp: Date.now(),
    prefill: "",
    suggested: "",
    parent: "",
  });
export function popup(name, e, top = false, file) {
  const r = e.currentTarget.getBoundingClientRect();
  const x = top ? r.left : e.clientX,
    y = top ? 34 : e.clientY;
  ui({
    overlay: S.overlay === name && top ? "" : name,
    px: bound(x, 5, innerWidth - 50),
    py: Math.max(3, y),
    target: file,
  });
}
export function openMenuBar() {
  const btn = document.querySelector("header .logo");
  if (btn?.offsetWidth) popup("Nexus OS", { currentTarget: btn }, true);
}
let heldMenu;
const armMenu = (e, name) => {
  if (e.button !== 0 || e.isPrimary === false) return;
  e.preventDefault();
  heldMenu = { id: e.pointerId, x: e.clientX, y: e.clientY };
  popup(name, e, true);
};
const symbols = {
  新建笔记: "NotebookPen",
  "新建 Python 笔记本": "CodeXml",
  新建画布: "Shapes",
  新建文件夹: "FolderPlus",
  导入文件: "FolderInput",
  "添加 B 站课程": "Play",
  立即搜索: "Search",
  整理图标: "LayoutGrid",
  显示或隐藏文件: "Eye",
  个性化桌面: "Wallpaper",
  打开: "FolderOpen",
  快速查看: "Eye",
  重命名: "Pencil",
  更换文件夹颜色: "Palette",
  分享与关联: "Upload",
  导出: "Download",
  收藏到程序坞: "Star",
  在程序坞显示收藏: "Star",
  取消收藏: "StarOff",
  移到回收站: "Trash2",
  最近打开: "Clock",
  重新打开刚关闭的文档: "RotateCcw",
};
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
function useMenuNavigation(section, sub, setSub, timer) {
  const root = useRef(null),
    help = useRef(null),
    children = useRef(null);
  const top = topNames().includes(section);
  const hide = () => {
    clearTimeout(timer.current);
    setSub(null);
  };
  const open = (node, files, keyboard = false) => {
    if (!files?.length) return;
    clearTimeout(timer.current);
    const r = node.getBoundingClientRect(),
      width = Math.min(288, innerWidth - 16);
    setSub({
      files,
      node,
      width,
      left:
        r.right + width + 9 <= innerWidth
          ? r.right + 5
          : Math.max(8, r.left - width - 5),
      top: bound(
        r.top - 5,
        36,
        Math.max(36, innerHeight - Math.min(44 * files.length + 12, 420) - 8),
      ),
    });
    if (keyboard)
      requestAnimationFrame(() =>
        children.current
          ?.querySelector("button")
          ?.focus({ preventScroll: true }),
      );
  };
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    function position() {
      if (section === "dockmenu") return;
      const edge = 8;
      const b = el.getBoundingClientRect();
      const x = top
        ? (document
            .querySelector('header [data-system-menu="' + section + '"]')
            ?.getBoundingClientRect().left ?? S.px)
        : S.px;
      el.style.left = bound(x, edge, innerWidth - el.offsetWidth - edge) + "px";
      const y = top
        ? 34
        : S.py + el.offsetHeight > innerHeight - edge
          ? S.py - el.offsetHeight
          : S.py;
      el.style.top =
        bound(y, S.appFull ? edge : 34, innerHeight - el.offsetHeight - edge) +
        "px";
    }
    position();
    const ro = new ResizeObserver(position);
    ro.observe(el);
    window.addEventListener("resize", position);
    if (section === "帮助") help.current?.focus({ preventScroll: true });
    if (section === "dockmenu" && S.dockKeyboard)
      el.querySelector("button:not(:disabled)")?.focus({ preventScroll: true });
    return () => {
      clearTimeout(timer.current);
      ro.disconnect();
      window.removeEventListener("resize", position);
    };
  }, [section, S.dockTarget, S.dockKeyboard]);
  effect(() => {
    const headers = [...document.querySelectorAll("header [data-system-menu]")];
    const switchTo = (button) => {
      const name = button?.dataset.systemMenu;
      if (name && S.overlay !== name)
        popup(name, { currentTarget: button }, true);
    };
    let hover, over;
    const stop = () => {
      clearTimeout(hover);
      over = null;
    };
    const move = (e) => {
      if (!top || e.pointerType !== "mouse") return;
      const next = e.target.closest?.("header [data-system-menu]");
      if (over === next) return;
      stop();
      over = next;
      if (next && next.dataset.systemMenu !== section)
        hover = setTimeout(() => switchTo(next), e.buttons ? 28 : 70);
    };
    const up = (e) => {
      const press = heldMenu;
      heldMenu = null;
      if (
        !press ||
        press.id !== e.pointerId ||
        !top ||
        Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5
      )
        return;
      const row = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest(".shellRows button:not(:disabled)");
      if (row) {
        e.preventDefault();
        row.click();
      }
    };
    function navigate(e) {
      if (
        e.isComposing ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.defaultPrevented
      )
        return;
      const key = e.key;
      const inside = children.current?.contains(document.activeElement);
      const branch = root.current?.querySelector(
        "[aria-haspopup=menu]:not(:disabled)",
      );
      if (sub && (key === "ArrowLeft" || key === "Escape")) {
        e.preventDefault();
        e.stopPropagation();
        hide();
        branch?.focus({ preventScroll: true });
        return;
      }
      if (key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        const id = S.dockTarget;
        ui({ overlay: "" });
        if (section === "dockmenu" && S.dockKeyboard)
          requestAnimationFrame(() =>
            focusDockItem(
              id === "divider"
                ? document.querySelector(".dockSizer")
                : findDockApp(id),
            ),
          );
        return;
      }
      if (
        key === "ArrowRight" &&
        branch &&
        (document.activeElement === branch || sub)
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (!inside) {
          branch.click();
          requestAnimationFrame(() =>
            children.current
              ?.querySelector("button")
              ?.focus({ preventScroll: true }),
          );
        }
        return;
      }
      const input = e.target === help.current;
      if (
        input &&
        help.current?.value &&
        !["ArrowUp", "ArrowDown", "Enter"].includes(key)
      )
        return;
      if (top && ["ArrowLeft", "ArrowRight"].includes(key)) {
        e.preventDefault();
        e.stopPropagation();
        const idx = headers.findIndex(
          (el) => el.dataset.systemMenu === section,
        );
        switchTo(
          headers[
            (idx + (key === "ArrowRight" ? 1 : -1) + headers.length) %
              headers.length
          ],
        );
        return;
      }
      const container = inside ? children.current : root.current;
      const entries = [
        ...(container?.querySelectorAll(":scope > button:not(:disabled)") ||
          []),
      ];
      if (input && key === "Enter") {
        e.preventDefault();
        entries[0]?.click();
        return;
      }
      if (
        !entries.length ||
        !["ArrowUp", "ArrowDown", "Home", "End"].includes(key)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      const pos = entries.indexOf(document.activeElement);
      if (help.current && key === "ArrowUp" && pos === 0) {
        help.current.focus();
        return;
      }
      const n = entries.length;
      const to =
        key === "Home"
          ? 0
          : key === "End"
            ? n - 1
            : key === "ArrowUp"
              ? pos <= 0
                ? n - 1
                : pos - 1
              : (pos + 1) % n;
      if (!inside && entries[to] !== branch) hide();
      entries[to].focus({ preventScroll: true });
      entries[to].scrollIntoView({ block: "nearest" });
    }
    const closeOnBlur = () => {
      heldMenu = null;
      stop();
      if (S.overlay === section && !S.dialog) ui({ overlay: "" });
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerdown", stop);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("keydown", navigate);
    window.addEventListener("blur", closeOnBlur);
    return () => {
      stop();
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerdown", stop);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("keydown", navigate);
      window.removeEventListener("blur", closeOnBlur);
    };
  }, [section, sub, S.dockTarget, S.dockKeyboard]);
  return { root, children, help, top, open, hide };
}
export function Menu() {
  const section = S.overlay;
  const [sub, setSub] = state(null),
    [search, setSearch] = state("");
  const timer = useRef();
  const { root, children, help, top, open, hide } = useMenuNavigation(
    section,
    sub,
    setSub,
    timer,
  );
  const helpText = search.trim().toLowerCase();
  const fileContext = section === "file" || section === "desktop";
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
        : menuData(section);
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
  const anchor = section === "dockmenu" && dockBounds(S.dockTarget),
    dockTop = anchor?.top;
  let rows = items;
  if (section === "帮助" && helpText) {
    const parts = helpText.split(/\s+/);
    rows = topNames()
      .filter((k) => k !== "帮助")
      .flatMap((k) =>
        menuData(k)
          .filter(
            ([name, fn, hot, meta]) =>
              fn &&
              !meta?.disabled &&
              parts.every((t) =>
                (k + " " + name + " " + (hot || "")).toLowerCase().includes(t),
              ),
          )
          .map(([name, fn, hot]) => [
            name,
            fn,
            hot,
            { parent: k === "app" ? appName(currentWindow()) : k },
          ]),
      );
  }
  const closeAction = (fn) => {
    hide();
    ui({ overlay: "" });
    fn?.();
  };
  const leave = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(hide, 215);
  };
  return (
    <>
      <div
        ref={root}
        className={
          "menu surface shellRows" +
          (dockTop ? " dockActions" : top ? " barMenu" : " contextMenu") +
          (section === "帮助" ? " helpCommands" : "")
        }
        role="menu"
        aria-label={
          dockTop
            ? "程序坞操作"
            : top
              ? section === "app"
                ? appName(currentWindow())
                : section
              : "快捷操作"
        }
        data-section={section}
        onScroll={() => {
          if (sub) hide();
        }}
        style={
          dockTop
            ? {
                left: bound(anchor.x - 115, 7, innerWidth - 237),
                bottom: innerHeight - dockTop + 8,
                maxHeight: dockTop - 44,
              }
            : {
                left: S.px,
                top: S.py,
                maxHeight: Math.max(90, innerHeight - 44),
              }
        }
      >
        {section === "帮助" && (
          <div className="menuSearch line">
            <I n="Search" size={15} />
            <input
              aria-label="搜索菜单命令"
              type="search"
              ref={help}
              autoFocus
              value={search}
              placeholder="搜索菜单命令"
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (
                  !e.nativeEvent.isComposing &&
                  e.key === "Escape" &&
                  search
                ) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSearch("");
                }
              }}
            />
          </div>
        )}
        {!rows.length && <div className="emptyMenu">没有可用的命令</div>}
        {rows.map(([name, fn, hot, entry = {}], index) => {
          const action = !!entry.submenu;
          const checked = entry.checked != null;
          const symbol =
            fileContext || section === "文件" ? symbols[name] : null;
          return (
            <React.Fragment key={name + index}>
              {(entry.group ||
                (section === "file" &&
                  ["重命名", "移到回收站"].includes(name))) && (
                <div className="dockMenuLine" role="separator" />
              )}
              {entry.first && <div className="recentHead">最近打开</div>}
              <button
                role={checked ? "menuitemcheckbox" : "menuitem"}
                aria-checked={checked ? !!entry.checked : undefined}
                className={
                  entry.file
                    ? "recentMenu"
                    : entry.hero
                      ? "appMenuTitle"
                      : undefined
                }
                aria-haspopup={action ? "menu" : undefined}
                aria-expanded={action ? !!sub : undefined}
                title={entry.file ? name : entry.detail}
                disabled={entry.disabled}
                onPointerEnter={(e) => {
                  if (e.pointerType !== "mouse") return;
                  const btn = e.currentTarget;
                  if (action) {
                    clearTimeout(timer.current);
                    timer.current = setTimeout(
                      () => open(btn, entry.submenu),
                      138,
                    );
                  } else if (sub) leave();
                  else clearTimeout(timer.current);
                }}
                onPointerMove={(e) => {
                  if (
                    e.pointerType === "mouse" &&
                    document.activeElement !== help.current &&
                    root.current?.contains(document.activeElement) &&
                    document.activeElement !== e.currentTarget
                  )
                    e.currentTarget.focus({ preventScroll: true });
                }}
                onPointerLeave={action ? leave : undefined}
                onClick={(e) =>
                  action
                    ? open(e.currentTarget, entry.submenu, e.detail === 0)
                    : closeAction(fn)
                }
              >
                {entry.hero ? (
                  <>
                    <Icon id={entry.hero} size={31} />
                    <span className="flex ell">
                      {name}
                      {entry.document && (
                        <small className="ell">{entry.document}</small>
                      )}
                    </span>
                  </>
                ) : entry.file ? (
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
                    <span className="menuMark" aria-hidden="true">
                      {checked && entry.checked ? (
                        <I n="Check" size={14} strokeWidth={2.4} />
                      ) : entry.min ? (
                        <span className="miniMark" />
                      ) : symbol ? (
                        <I n={symbol} size={15} />
                      ) : null}
                    </span>
                    <span className="choiceName ell">
                      {entry.parent && <small>{entry.parent}</small>}
                      {name}
                    </span>
                    {entry.detail && (
                      <small className="choiceDetail ell">{entry.detail}</small>
                    )}
                    {hot && <kbd className="menuKey">{hot}</kbd>}
                    {action && <I n="ChevronRight" size={14} />}
                  </>
                )}
              </button>
            </React.Fragment>
          );
        })}
      </div>
      {sub && (
        <div
          role="menu"
          aria-label="最近打开"
          ref={children}
          className="menu surface shellRows recentBranch"
          style={{
            left: sub.left,
            top: sub.top,
            width: sub.width,
            maxHeight: Math.min(420, innerHeight - sub.top - 8),
          }}
          onPointerEnter={() => clearTimeout(timer.current)}
          onPointerLeave={leave}
        >
          {sub.files.map((f) => (
            <button
              key={f.id}
              role="menuitem"
              onClick={() => closeAction(() => resumeFile(f.id))}
              title={f.name + " · " + filePath(f)}
            >
              <FIcon i={f} size={24} />
              <span className="flex ell">
                {f.name}
                <small className="ell">{filePath(f)}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
export function Top({ now }) {
  const current = S.wins.find((w) => w.id === active());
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
    <header className="systemBar">
      <div className="systemMenus" role="menubar" aria-label="主菜单">
        {topNames().map((m, i) => {
          const label = m === "app" ? appName(current) : m;
          return (
            <button
              className={
                i ? (m === "app" ? "menub appTitle" : "menub") : "logo line"
              }
              aria-expanded={S.overlay === m}
              aria-label={label}
              aria-haspopup="menu"
              role="menuitem"
              data-system-menu={m}
              tabIndex={i === 0 ? 0 : -1}
              key={m}
              onPointerDown={(e) => armMenu(e, m)}
              onClick={(e) => {
                if (e.detail === 0) popup(m, e, true);
              }}
              onKeyDown={(e) => {
                if (
                  !["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(
                    e.key,
                  ) ||
                  S.overlay
                )
                  return;
                e.preventDefault();
                e.stopPropagation();
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  popup(m, e, true);
                  requestAnimationFrame(() =>
                    [
                      ...document.querySelectorAll(
                        ".shellRows>button:not(:disabled)",
                      ),
                    ]
                      .at(e.key === "ArrowDown" ? 0 : -1)
                      ?.focus(),
                  );
                } else {
                  const b = [
                    ...e.currentTarget.parentElement.querySelectorAll("button"),
                  ];
                  b[
                    (i + (e.key === "ArrowRight" ? 1 : -1) + b.length) %
                      b.length
                  ].focus();
                }
              }}
            >
              {!i && <Brand />}
              {i || !current ? label : null}
            </button>
          );
        })}
      </div>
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
        aria-expanded={S.overlay === "control"}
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
        aria-expanded={S.overlay === "agenda"}
        title="今日待办"
        onClick={() => overlay("agenda")}
      >
        {date(now)} 周{"日一二三四五六"[now.getDay()]} <b>{time(now)}</b>
      </button>
    </header>
  );
}
