import { useEffect, useLayoutEffect, useRef, Fragment } from "react";
import {
  S,
  active,
  apps,
  dockIdentity,
  item,
  openFile,
  remove,
  showDockApp,
  ui,
  windowPatch,
  config,
} from "./model";
import { attach, Icon } from "./ui";
import { startShare } from "./ShareSheet";
import {
  canPin,
  clamp,
  automaticSize,
  MIN_SIZE,
  MAX_SIZE,
} from "./dockMath.mjs";
import {
  collectFile,
  openCollection,
  dockPopup,
  dockView,
  findDockApp,
  focusDockItem,
  placeApp,
  resetDock,
} from "./dockState";
import { mountLens } from "./dockMotion";
import "./dock.css";

const dropActions = {
  favorites: "加入收藏",
  research: "关联科研项目",
  notes: "摘录到笔记",
  tasks: "加入日程",
  board: "放到画布",
  ai: "附加到提问",
  bin: "移到回收站",
};
function drop(e, id) {
  delete e.currentTarget.dataset.dropping;
  const f = item(e.dataTransfer.getData("application/x-nexus"));
  if (!f) return;
  e.preventDefault();
  e.stopPropagation();
  if (id === "favorites") collectFile(f);
  else if (id === "bin") remove(f);
  else if (id === "ai" && f.type !== "folder") attach(f);
  else if (
    ["research", "notes", "tasks", "board"].includes(id) &&
    !["folder", id].includes(f.type) &&
    !f.catalog
  )
    startShare(id, f.id);
  else openFile(f.id);
}

// The divider owns the gesture even when the pointer moves outside the Dock.
// Preview is ephemeral. Commit only the released size to the workspace.
function trackPointer(e, move, end) {
  const target = e.currentTarget,
    pointer = e.pointerId;
  // The native range control owns its pointer capture.
  if (move) target.setPointerCapture(pointer);
  const events = new AbortController();
  const listen = (el, name, fn) =>
    el.addEventListener(name, fn, { signal: events.signal, capture: true });
  function finish(commit) {
    if (events.signal.aborted) return;
    events.abort();
    if (move && target.hasPointerCapture(pointer))
      target.releasePointerCapture(pointer);
    end(commit);
  }
  if (move)
    listen(window, "pointermove", (ev) => {
      if (ev.pointerId === pointer) move(ev);
    });
  listen(window, "pointerup", (ev) => {
    if (ev.pointerId === pointer) finish(true);
  });
  listen(target, "lostpointercapture", (ev) => {
    if (ev.pointerId === pointer) finish(false);
  });
  listen(window, "pointercancel", (ev) => {
    if (ev.pointerId === pointer) finish(false);
  });
  // A pointer press also blurs the previous button during capture. Only
  // leaving the application should cancel this drag.
  listen(window, "blur", (ev) => {
    if (ev.target === window) finish(false);
  });
  listen(window, "keydown", (ev) => {
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      finish(false);
    }
  });
  return () => finish(false);
}
function setSize(size) {
  const preferred =
    size === null ? null : clamp(Math.round(size), MIN_SIZE, MAX_SIZE);
  config({ dockSize: preferred });
}
export function Dock() {
  const history = useRef(null),
    root = useRef(null),
    lens = useRef(null),
    gesture = useRef(null),
    ignore = useRef(false),
    priorFocus = useRef(null);
  const { all, other, pinned, metrics } = dockView();
  const { size, pitch, gap, divider, top, bottom, total, scroll } = metrics;
  const menu = S.overlay === "dockmenu" || S.overlay === "dockstack";
  const key = all.join(" ") + "/" + other.length;
  const locked = !!(
    S.overlay ||
    S.dialog ||
    S.appFull ||
    S.cfg.still ||
    S.dockPreview
  );
  useLayoutEffect(() => {
    lens.current = mountLens(root.current, metrics, !locked, history);
    return () => lens.current.dispose();
  }, [
    key,
    size,
    total,
    innerWidth,
    locked,
    S.shellFull,
    S.appFull,
    S.cfg.dockAutoHide,
  ]);
  useEffect(() => () => gesture.current?.(), [key]);
  useEffect(() => {
    const el = root.current;
    const reveal = (e) => {
      if (e.dataTransfer.types.includes("application/x-nexus"))
        el.dataset.receiving = "true";
    };
    const end = () => {
      if (!el.dataset.receiving) return;
      delete el.dataset.receiving;
      el.querySelectorAll("[data-dropping]").forEach(
        (node) => delete node.dataset.dropping,
      );
    };
    document.addEventListener("dragstart", reveal);
    document.addEventListener("dragend", end, true);
    window.addEventListener("blur", end);
    return () => {
      document.removeEventListener("dragstart", reveal);
      document.removeEventListener("dragend", end, true);
      window.removeEventListener("blur", end);
    };
  }, []);
  useLayoutEffect(() => {
    if (menu || S.overlay || S.dialog) lens.current?.reset();
  }, [menu, S.overlay, S.dialog]);
  function openMenu(e, id, keyboard = false) {
    e.preventDefault();
    e.stopPropagation();
    if (gesture.current) return;
    lens.current?.reset();
    dockPopup(id, keyboard);
  }
  function resize(e) {
    if (e.button !== 0 || gesture.current) return;
    e.preventDefault();
    e.stopPropagation();
    const el = root.current,
      start = e.clientY;
    let preview = null;
    if (S.overlay) ui({ overlay: "" });
    lens.current.reset();
    el.dataset.gesture = "resize";
    gesture.current = trackPointer(
      e,
      (ev) => {
        if (preview == null && Math.abs(start - ev.clientY) < 2) return;
        const value = clamp(
          Math.round(size + (start - ev.clientY) * 0.7),
          MIN_SIZE,
          MAX_SIZE,
        );
        if (value !== preview) {
          preview = value;
          ui({ dockPreview: value });
        }
      },
      (commit) => {
        gesture.current = null;
        delete el.dataset.gesture;
        if (commit && preview != null) setSize(preview);
        if (S.dockPreview != null) ui({ dockPreview: null });
      },
    );
  }
  function press(e, id) {
    if (e.button === 0 && e.isPrimary && !gesture.current)
      ignore.current = false;
    if (id === "research") void import("./research").catch(() => {});
    if (e.button !== 0 || !e.isPrimary || gesture.current) return;
    if (e.ctrlKey) {
      ignore.current = true;
      return openMenu(e, id);
    }
    const el = root.current,
      button = e.currentTarget,
      x = e.clientX,
      y = e.clientY;
    const from = pinned.indexOf(id),
      sortable = canPin(id) && !scroll;
    // A stationary press opens shortcuts. A deliberate move takes priority.
    const hold = setTimeout(() => {
      if (!gesture.current) return;
      gesture.current();
      lens.current?.reset();
      dockPopup(id);
    }, 480);
    let drag = false,
      dest = from,
      slots,
      left,
      cancel = false;
    gesture.current = trackPointer(
      e,
      (ev) => {
        if (!drag) {
          if (Math.hypot(ev.clientX - x, ev.clientY - y) < 6) return;
          clearTimeout(hold);
          if (!sortable) {
            gesture.current?.();
            return;
          }
          drag = true;
          if (S.overlay) ui({ overlay: "" });
          lens.current.reset();
          const bounds = el.getBoundingClientRect();
          left = bounds.left + button.offsetLeft + pitch / 2;
          slots = pinned.map((otherId) => findDockApp(otherId));
          el.dataset.gesture = "sort";
          button.dataset.lifted = "true";
        }
        const bounds = el.getBoundingClientRect();
        const remove = ev.clientY < bounds.top - 45;
        const index = Math.round(
          (ev.clientX - bounds.left + el.scrollLeft - 6) / pitch - 2.5,
        );
        dest = clamp(index, 0, pinned.length - (from >= 0 ? 1 : 0));
        cancel =
          from < 0 &&
          (remove ||
            ev.clientX > bounds.left + 6 + pitch * (2.9 + pinned.length));
        if (remove && from >= 0) dest = null;
        const dx = clamp(
          ev.clientX - left,
          pitch * 0.65 - left,
          innerWidth - left - pitch * 0.65,
        );
        const dy = clamp(ev.clientY - y, -size * 1.3, 10);
        button.style.transform =
          "translate(" + dx + "px," + dy + "px) scale(1.12)";
        button.dataset.dragLabel = cancel
          ? "松开取消"
          : dest === null
            ? "从程序坞移除"
            : from < 0
              ? "固定到程序坞"
              : "";
        slots.forEach((slot, k) => {
          if (slot === button) return;
          const compact = k - (from >= 0 && k > from ? 1 : 0);
          const target =
            compact + (dest !== null && !cancel && compact >= dest ? 1 : 0);
          slot.style.transform = "translateX(" + (target - k) * pitch + "px)";
        });
      },
      (commit) => {
        gesture.current = null;
        clearTimeout(hold);
        if (!drag && commit) return;
        // Escape can release capture long before the physical button comes up.
        // Suppress that click until the next distinct pointer press.
        ignore.current = true;
        if (!drag) return;
        delete el.dataset.gesture;
        delete button.dataset.lifted;
        delete button.dataset.dragLabel;
        button.style.removeProperty("transform");
        for (const slot of slots) slot.style.removeProperty("transform");
        if (commit && !cancel && from !== dest) placeApp(id, dest);
      },
    );
  }
  function keyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || S.overlay)
      return;
    const id = e.currentTarget.dataset.dockId,
      k = e.key;
    if (k === "ArrowUp" || k === "ContextMenu" || (k === "F10" && e.shiftKey))
      return openMenu(e, id, true);
    if (k === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      const prev = priorFocus.current;
      if (prev?.isConnected && prev.offsetParent)
        prev.focus({ preventScroll: true });
      else {
        e.currentTarget.blur();
        document.querySelector(".win.front")?.focus({ preventScroll: true });
      }
      return;
    }
    const dir = k === "ArrowLeft" ? -1 : k === "ArrowRight" ? 1 : 0;
    if (!dir && k !== "Home" && k !== "End") return;
    e.preventDefault();
    e.stopPropagation();
    if (dir && e.shiftKey && pinned.includes(id)) {
      placeApp(id, pinned.indexOf(id) + dir);
      return;
    }
    const next =
      k === "Home"
        ? 0
        : k === "End"
          ? all.length - 1
          : (all.indexOf(id) + dir + all.length) % all.length;
    const target = findDockApp(all[next]);
    focusDockItem(target);
  }
  const dividerKey = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const delta = { ArrowUp: 2, ArrowDown: -2, ArrowLeft: -2, ArrowRight: 2 }[
      e.key
    ];
    if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey))
      return openMenu(e, "divider", true);
    if (!delta && !["Home", "End", "Enter"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    setSize(
      delta
        ? (S.cfg.dockSize ?? size) + delta
        : e.key === "Home"
          ? MIN_SIZE
          : e.key === "End"
            ? MAX_SIZE
            : null,
    );
  };
  return (
    <nav
      className="dock glass"
      ref={root}
      aria-label="程序坞"
      data-menu={menu || undefined}
      data-size-preview={S.dockPreview != null || undefined}
      data-scroll={scroll || undefined}
      style={{
        "--dock": size + "px",
        "--pitch": pitch + "px",
        "--dock-gap": gap + "px",
        "--dock-divider": divider + "px",
        "--dock-top": top + "px",
        "--dock-bottom": bottom + "px",
        width: total,
      }}
      onPointerDownCapture={(e) => {
        delete e.currentTarget.dataset.keyboard;
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget))
          delete e.currentTarget.dataset.keyboard;
      }}
      onFocus={(e) => {
        if (
          !root.current.contains(e.relatedTarget) &&
          !e.relatedTarget?.closest?.(".menu")
        )
          priorFocus.current = e.relatedTarget;
      }}
      onContextMenu={(e) => openMenu(e, "divider")}
    >
      <span className="dockPlate" aria-hidden="true" />
      {all.map((id) => {
        const name = id === "favorites" ? "收藏" : apps[id][0];
        const open = S.wins.find((w) => dockIdentity(w) === id);
        const running = !!open;
        return (
          <Fragment key={id}>
            {id === other[0] && (
              <span className="dockRule dockGroup" aria-hidden="true" />
            )}
            {id === (S.cfg.dockFavorites ? "favorites" : "bin") && (
              <span
                role="slider"
                className="dockRule dockSizer"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="调整程序坞大小"
                aria-valuemin={MIN_SIZE}
                aria-valuemax={MAX_SIZE}
                aria-valuenow={Math.max(MIN_SIZE, size)}
                aria-valuetext={size + " 像素"}
                title="上下拖动调整大小，双击恢复自动大小"
                onPointerDown={resize}
                onKeyDown={dividerKey}
                onDoubleClick={() => setSize(null)}
                onContextMenu={(e) => openMenu(e, "divider")}
              >
                {S.dockPreview != null && (
                  <output className="dockTip">{size} px</output>
                )}
              </span>
            )}
            <button
              type="button"
              data-dock-id={id}
              data-pinned={pinned.includes(id) || undefined}
              data-front={(running && active() === open.id) || undefined}
              className={running ? "running" : ""}
              aria-label={name}
              aria-description={
                running ? (open.min ? "已最小化" : "正在运行") : undefined
              }
              aria-haspopup={id === "favorites" ? "dialog" : "menu"}
              aria-expanded={menu && S.dockTarget === id}
              onKeyDown={keyDown}
              onPointerDown={(e) => press(e, id)}
              onDragOver={(e) => {
                e.preventDefault();
                if (e.dataTransfer.types.includes("application/x-nexus")) {
                  e.currentTarget.dataset.dropping = "true";
                  if (id !== "bin" && e.dataTransfer.effectAllowed === "all")
                    e.dataTransfer.dropEffect = "link";
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget))
                  delete e.currentTarget.dataset.dropping;
              }}
              onDrop={(e) => drop(e, id)}
              onContextMenu={(e) => openMenu(e, id)}
              onClick={(e) => {
                if (ignore.current && e.detail) {
                  e.preventDefault();
                  return;
                }
                if (!e.detail) e.currentTarget.blur();
                if (id === "favorites") return openCollection(!e.detail);
                if (open && active() === open.id) {
                  ui({ overlay: "" });
                  windowPatch(open.id, { min: true });
                } else showDockApp(id);
              }}
            >
              <Icon id={id} size="var(--dock)" />
              <span aria-hidden className="dockFeedback">
                <span className="dockTip dockName">{name}</span>
                <span className="dockTip dockDropHint">
                  {dropActions[id] || "打开资料"}
                </span>
              </span>
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}

export function DockPreferences() {
  const c = S.cfg;
  const drag = useRef(null);
  const preferred = S.dockPreview ?? c.dockSize;
  const auto = !Number.isFinite(preferred);
  const size = auto
    ? automaticSize(innerWidth)
    : clamp(preferred, MIN_SIZE, MAX_SIZE);
  const actual = dockView().metrics.size;
  const fill = ((size - MIN_SIZE) / (MAX_SIZE - MIN_SIZE)) * 100;
  useEffect(() => () => drag.current?.(), []);
  function startSize(e) {
    if (e.button !== 0 || drag.current) return;
    drag.current = trackPointer(e, null, (commit) => {
      drag.current = null;
      if (S.dockPreview == null) return;
      if (commit) setSize(S.dockPreview);
      ui({ dockPreview: null });
    });
  }
  return (
    <section className="dockPreferences" aria-label="程序坞偏好">
      <div className="dockPrefHead line">
        <b className="flex">程序坞</b>
        <button className="dockLink" onClick={resetDock}>
          恢复默认
        </button>
      </div>
      <div className="pref line">
        <div className="flex">
          图标大小<small>{actual} px</small>
        </div>
        <input
          aria-label="程序坞大小"
          aria-valuetext={size + " 像素"}
          type="range"
          min={MIN_SIZE}
          max={MAX_SIZE}
          value={size}
          style={{ "--dock-fill": fill + "%" }}
          onPointerDown={startSize}
          onChange={(e) => {
            const next = Number(e.target.value);
            if (drag.current) ui({ dockPreview: next });
            else setSize(next);
          }}
        />
        <button
          className="dockAutomatic"
          aria-pressed={auto}
          aria-label="自动调整程序坞大小"
          title={auto ? "使用当前大小" : "根据窗口自动调整大小"}
          onClick={() => setSize(auto ? Math.max(actual, MIN_SIZE) : null)}
        >
          自动
        </button>
      </div>
      {[
        ["still", "放大图标", !c.still],
        ["dockAutoHide", "自动隐藏程序坞", !!c.dockAutoHide],
        ["dockFavorites", "在程序坞显示收藏", !!c.dockFavorites],
      ].map(([field, label, checked]) => (
        <div key={field} className="pref line">
          <span className="flex">{label}</span>
          <button
            className={"switch " + (checked ? "on" : "")}
            aria-label={label}
            aria-pressed={checked}
            onClick={() => config({ [field]: !c[field] })}
          />
        </div>
      ))}
      <div className="dockHelp">
        <small>
          {!auto && actual < size
            ? "当前窗口较窄，已临时缩小图标。首选大小为 " + size + " px。"
            : "拖动图标排序，右键可固定或移除。按 Ctrl + F3 聚焦程序坞。"}
        </small>
      </div>
    </section>
  );
}
