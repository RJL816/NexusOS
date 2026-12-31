import { useDrawerFocus } from "./useDrawerFocus";
import { Dialog, KeyGuide, dismissDialog, FolderColor } from "./ChromeDialogs";
import { SidebarGrip } from "./SidebarGrip";
import { DocumentMenu } from "./DocumentMenu";
import { PlacementGuide } from "./WindowArrange";
import { Top, Menu, popup, openMenuBar } from "./MenuBar";
export { popup } from "./MenuBar";
import {
  bound,
  desktop,
  overview,
  switchOrder,
  tile,
  appScreen,
  toggleScreen,
  toggleSidebar,
  sidebarButton,
} from "./windowOps";
import React, { useState as state, useEffect as effect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  S,
  apps,
  item,
  active,
  currentSpace,
  windowPatch,
  show,
  dockIdentity,
  openFile,
  create,
  close,
  reopenDocument,
  trashed,
  ui,
  overlay,
  config,
  boot,
  useOS,
  finish,
  day,
  toast,
} from "./model";
import { ingest } from "./storage";
import { B, Icon, openDocuments } from "./ui";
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
  SplitHandle,
  dividerX,
  spaceDrag,
} from "./spaces";
import { Insight } from "./Insight";
import { UpdateSignal } from "./UpdatePanel";
import { Lecture } from "./lecture";
import "./fullscreen.css";
import { ShareSheet, startShare } from "./ShareSheet";
import { SessionList } from "./PythonPanel";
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
import { Search } from "./Spotlight";

import {
  Agenda,
  DesktopFiles,
  FocusPanel,
  Islands,
  QuickLook,
  cyclePeek,
  dismissPeek,
} from "./deskscape";
import { Lights, Controls } from "./glass";
import { Dock } from "./Dock";
import { DockStack } from "./DockStack";
import { workspaceHeight, focusDock } from "./dockState";
import { launcherIds } from "./dockMath.mjs";

import "./chrome.css";
import "./chromePanels.css";
import "./systemMenus.css";
import "./chromeDialogs.css";
import "./preferences.css";
import "./dailyApps.css";
import "./spotlight.css";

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
  function onKey(e) {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    stop(e);
  }
  function stop(ev) {
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", onKey, true);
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
  window.addEventListener("keydown", onKey, true);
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
  const compact =
    ["settings", "tasks", "tools"].includes(id) && (max ? W : width) < 590;
  const noSide = compact ? !w.compactSidebar : w.noSidebar;
  const frame = useRef(null);
  useDrawerFocus(
    frame,
    compact && !noSide,
    ":scope > .content > .split > .side",
    ":scope > .content > .split > .side + .flex",
  );
  const setSide = (open) =>
    windowPatch(id, compact ? { compactSidebar: open } : { noSidebar: !open });
  const rollbackFrame = () =>
    windowPatch(id, {
      x: frameX,
      y: frameY,
      w: frameW,
      h: frameH,
      tile: w.tile,
      max: w.max,
    });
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
        if (!commit && moving) rollbackFrame();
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
      ref={frame}
      className={"win surface " + (active() === id ? "front" : "")}
      data-app={id}
      data-expanded={expanded || undefined}
      data-class-pane={inClass ? id : undefined}
      data-drop-target={S.classDrop === id || undefined}
      tabIndex={-1}
      data-sidebar={noSide ? "hidden" : "open"}
      data-compact-sidebar={compact || undefined}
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
        {["files", "settings", "tools", "tasks"].includes(id) && (
          <B
            c="sidebarSwitch"
            onPointerDown={(e) => {
              if (e.button === 0) e.preventDefault();
            }}
            data-toggle-sidebar=""
            aria-expanded={!noSide}
            n="PanelLeft"
            t={noSide ? "显示边栏" : "隐藏边栏"}
            fn={() => setSide(!!noSide)}
          />
        )}
        {!expanded && <Arrange w={w} />}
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
        {compact && !noSide && (
          <button
            className="sideShade"
            tabIndex={-1}
            aria-label="收起浮动边栏"
            onClick={() => setSide(false)}
          />
        )}
      </div>
      <SidebarGrip
        id={id}
        key={
          ["research", "paper"].includes(id)
            ? id + "-" + (w.file || "")
            : id === "notebook"
              ? w.file && !w.quickReview
                ? "editor"
                : "hub"
              : id
        }
      />
      {!max &&
        !pane &&
        ["n", "s", "w", "e", "nw", "ne", "sw", "se"].map((dir) => (
          <div
            key={dir}
            className={dir === "se" ? "resizer" : "winEdge"}
            data-edge={dir}
            onPointerDown={(e) =>
              drag(
                e,
                (a, b) => {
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
                },
                (commit) => {
                  if (!commit) rollbackFrame();
                },
              )
            }
          />
        ))}
    </article>
  );
}
// Keep the mounted DOM stable. Moving a webview or iframe in the document reloads it.
const renderOrder = Object.keys(components);
// Native webviews keep pointer events inside their guest. Only a focused,
// visible guest on the current desktop should activate its host window.
function guestOwner(guest) {
  if (
    !guest?.matches?.("webview") ||
    !guest.getClientRects().length ||
    guest.closest("[inert], [data-start-hidden]") ||
    S.overlay ||
    S.dialog ||
    S.switcher ||
    document.querySelector("dialog[open],.pwStage")
  )
    return;
  const id = guest.closest(".win")?.dataset.app;
  if (!id || (S.appFull && S.appFull !== id)) return;
  if (S.wins.some((w) => w.id === id && !w.min && currentSpace(w))) return id;
}
function useWindowFocus(o, dialog) {
  const nativeClick = useRef(null);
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
    const guest = nativeClick.current;
    nativeClick.current = null;
    // Restoring the address bar here would steal the caret just placed in
    // a webpage. Chromium can still report the previously focused guest.
    if (guest && guestOwner(guest) === front) return;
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
            '.chatDrafts input, .chatHistory input, .chatSources input, .chatPreview [tabindex="0"], .composer textarea',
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
  return nativeClick;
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
  const nativeClick = useWindowFocus(o, dialog);
  effect(installLessonKeys, []);
  effect(() => {
    if (!window.onScreenCommand) return;
    window.desktop("shell-full").then((shellFull) => ui({ shellFull }));
    return window.onScreenCommand((command, guestId) => {
      // A presentation manages its own screen session and exit shortcut.
      if (document.querySelector(".pwStage")) return;
      if (command === "toggle") return toggleScreen();
      const guest = [...document.querySelectorAll(".win webview")].find(
        (el) => {
          try {
            return el.getWebContentsId() === guestId;
          } catch {
            return false;
          }
        },
      );
      const id = guestOwner(guest);
      if (!id) return;
      if (command === "guest-activate") {
        if (active() !== id) {
          nativeClick.current = guest;
          show(id);
        }
        return;
      }
      if (active() !== id) {
        if (document.activeElement !== guest && command !== "share") return;
        show(id);
      }
      if (command === "share") {
        return requestAnimationFrame(() => {
          if (active() === id && guestOwner(guest) === id) startShare();
        });
      }
      // The guest may own an inner layer such as Find. Let that layer
      // consume Escape before the workspace exits application full screen.
      if (
        id === "browser" &&
        !guest.dispatchEvent(
          new CustomEvent("nexus-browser-key", {
            cancelable: true,
            detail: command,
          }),
        )
      )
        return;
      if (command === "escape" && S.appFull === id) appScreen(null);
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
                : "button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), .guideResults",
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
        !e.defaultPrevented &&
        !S.dialog &&
        !S.overlay &&
        document.querySelector(".win.front .sideShade")
      ) {
        e.preventDefault();
        toggleSidebar();
        return;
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
      if (!S.overlay && !e.altKey && !e.defaultPrevented) {
        if (!e.shiftKey && e.code === "F2" && !S.appFull) {
          e.preventDefault();
          if (!e.repeat) openMenuBar();
          return;
        }
        if (e.shiftKey && e.code === "Slash") {
          e.preventDefault();
          if (!e.repeat) overlay("keyGuide");
          return;
        }
        if (e.shiftKey && e.code === "KeyS" && sidebarButton()) {
          e.preventDefault();
          if (!e.repeat) toggleSidebar();
          return;
        }
        if (!e.shiftKey && e.code === "KeyO" && openDocuments()) {
          e.preventDefault();
          return;
        }
      }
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
        "--opacity": (100 - (S.glassPreview ?? cfg.glass ?? 62)) / 100,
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
      <PlacementGuide />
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
                : o === "search" || o === "keyGuide" || o === "color" || dialog
                  ? "dim"
                  : o === "peek"
                    ? ""
                    : "nonmodal")
          }
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) {
              e.preventDefault();
              dialog
                ? dismissDialog()
                : o === "peek"
                  ? dismissPeek()
                  : ui({ overlay: "" });
            }
          }}
        >
          {dialog ? (
            <Dialog key={S.dialog.title} />
          ) : o === "keyGuide" ? (
            <KeyGuide />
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
          ) : o === "documents" ? (
            <DocumentMenu />
          ) : o === "color" ? (
            <FolderColor />
          ) : (
            <Menu key={o} />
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
