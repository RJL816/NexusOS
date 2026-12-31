import { canPin, pinsFor } from "./dockMath.mjs";
import { pinToggle, workspaceHeight } from "./dockState";
import { useState, useEffect, useRef } from "react";
import { apps, S, showDockApp, active } from "./model";
import { Icon, I } from "./ui";

// Keep the popover inside the window so that changing windows dismisses it.
export function Arrange({ w, onChange }) {
  const [visible, set] = useState(false),
    anchor = useRef();
  useEffect(() => {
    if (active() !== w.id || S.overlay || w.min) {
      set(false);
      return;
    }
    const green = anchor.current.parentElement.querySelector(
      ".lights button:last-child",
    );
    let timer;
    const schedule = (v, ms) => {
      clearTimeout(timer);
      timer = setTimeout(() => set(v), ms);
    };
    // Moving between native fullscreen and the old desktop can synthesize
    // pointerenter at the old button coordinates. Wait for deliberate motion.
    const begin = () => {
      if (!document.fullscreenElement) schedule(true, 390);
    };
    const end = () => schedule(false, 160);
    const open = (e) => {
      e.preventDefault();
      clearTimeout(timer);
      set(true);
    };
    const dismiss = () => {
      clearTimeout(timer);
      set(false);
    };
    const key = (e) => {
      if (e.key === "Escape") dismiss();
    };
    const root = anchor.current;
    const hold = () => clearTimeout(timer);
    const outside = (e) => {
      if (!root.contains(e.target)) dismiss();
    };
    const listeners = [
      [green, "pointermove", begin],
      [green, "pointerleave", end],
      [green, "click", dismiss],
      [green, "contextmenu", open],
      [root, "pointerenter", hold],
      [root, "pointerleave", end],
      [window, "pointerdown", outside],
      [window, "keydown", key],
      // Fullscreen can hide the title bar before pointerleave fires.
      [document, "fullscreenchange", dismiss],
    ];
    for (const [el, name, fn] of listeners) el.addEventListener(name, fn);
    return () => {
      clearTimeout(timer);
      for (const [el, name, fn] of listeners) el.removeEventListener(name, fn);
    };
  }, [w.id, w.min, active(), S.overlay]);
  return (
    <div
      ref={anchor}
      className="arrange"
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {visible && (
        <section className="surface arrangePanel">
          <b>移动与调整大小</b>
          <div>
            {[
              ["left", "左半屏"],
              ["right", "右半屏"],
              ["full", "填满"],
              ["center", "居中"],
            ].map(([key, label]) => (
              <button
                key={key}
                title={label}
                onClick={() => {
                  const center = key === "center";
                  onChange({
                    tile: ["left", "right"].includes(key) ? key : null,
                    max: key === "full",
                    ...(center
                      ? {
                          x: Math.max(0, (innerWidth - w.w) / 2),
                          y: Math.max(0, (workspaceHeight() - w.h) / 2),
                        }
                      : {}),
                  });
                  set(false);
                }}
              >
                <i data-key={key} />
                {label}
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
export function AppShelf({ ids }) {
  const [q, set] = useState("");
  const [editing, edit] = useState(false);
  const [cursor, select] = useState(-1);
  const [context, point] = useState(null);
  const grid = useRef(null),
    search = useRef(null);
  const pinned = pinsFor(S.cfg);
  const found = ids.filter((id) =>
    (apps[id][0] + " " + id + " " + (shelfAliases[id] || ""))
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  const clear = () => {
    set("");
    select(-1);
    point(null);
    search.current?.focus();
  };
  const toggleEdit = () => {
    edit(!editing);
    select(-1);
    point(null);
    search.current?.focus();
  };
  function choose(id) {
    if (!id) return;
    if (!editing) return showDockApp(id);
    if (canPin(id)) pinToggle(id);
  }
  const itemLabel = (id) =>
    pinned.includes(id) ? "从程序坞移除" : "保留在程序坞";
  function showActions(e, id) {
    e.preventDefault();
    e.stopPropagation();
    if (!canPin(id) || editing) return;
    const bounds = e.currentTarget.getBoundingClientRect();
    const panel = e.currentTarget
      .closest(".launchPanel")
      .getBoundingClientRect();
    const x = Math.min(
      panel.width - 194,
      Math.max(10, bounds.left - panel.left + bounds.width * 0.55 - 20),
    );
    const y = Math.min(
      panel.height - 98,
      Math.max(8, bounds.top - panel.top + bounds.height * 0.55),
    );
    point({ id, x, y });
  }
  useEffect(() => {
    if (context)
      grid.current?.parentElement
        .querySelector(".shelfActions button")
        ?.focus({ preventScroll: true });
  }, [context]);
  function dismissActions() {
    point(null);
    search.current?.focus({ preventScroll: true });
  }
  function navigate(e) {
    if (e.nativeEvent.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape" && (context || editing)) {
      e.stopPropagation();
      e.preventDefault();
      if (context) dismissActions();
      else toggleEdit();
      return;
    }
    if (context) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp" || e.key === "Tab") {
        e.stopPropagation();
        e.preventDefault();
        const actions = grid.current?.parentElement.querySelectorAll(
          ".shelfActions button",
        );
        actions[Number(actions[0] === document.activeElement)]?.focus();
      }
      return;
    }
    if (!found.length) return;
    const id = e.target.closest?.("button[data-app]")?.dataset.app;
    const at = id ? found.indexOf(id) : cursor;
    if (e.key === "Enter" && e.target === search.current) {
      e.preventDefault();
      choose(found[Math.max(0, at)]);
      return;
    }
    if (e.key === "F10" && e.shiftKey && at >= 0) {
      e.preventDefault();
      grid.current.children[at].dispatchEvent(
        new MouseEvent("contextmenu", { bubbles: true, cancelable: true }),
      );
      return;
    }
    const horiz = e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (horiz && q && at < 0) return;
    if (!horiz && e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    const cols = getComputedStyle(grid.current).gridTemplateColumns.split(
      " ",
    ).length;
    const step =
      (horiz ? 1 : cols) *
      (["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1);
    let next = at < 0 ? 0 : at + step;
    if (at >= 0 && next < 0)
      next = horiz
        ? found.length - 1
        : at + Math.floor((found.length - 1 - at) / cols) * cols;
    if (next >= found.length) next = horiz ? 0 : (next % cols) % found.length;
    select(next);
    const btn = grid.current.children[next];
    btn.scrollIntoView({ block: "nearest" });
    if (e.target !== search.current)
      search.current?.focus({ preventScroll: true });
  }
  return (
    <div className="launchPanel surface" onKeyDown={navigate}>
      <div className="shelfTop">
        <label className="shelfSearch">
          <I n="Search" size={19} />
          <input
            ref={search}
            autoFocus
            className="flex"
            placeholder="查找应用"
            aria-label="查找应用"
            value={q}
            aria-controls="shelfApps"
            aria-activedescendant={
              cursor >= 0 ? "shelf-" + found[cursor] : undefined
            }
            onChange={(e) => {
              set(e.target.value);
              select(-1);
              point(null);
            }}
          />
          {q && (
            <button className="shelfClear" aria-label="清除" onClick={clear}>
              <I n="X" size={12} />
            </button>
          )}
        </label>
        <button
          className="shelfEdit"
          onClick={toggleEdit}
          aria-pressed={editing}
        >
          {editing ? "完成" : "编辑程序坞"}
        </button>
      </div>
      <section
        id="shelfApps"
        ref={grid}
        data-editing={editing || undefined}
        aria-label={editing ? "编辑程序坞" : "应用程序"}
        onScroll={() => point(null)}
      >
        {found.map((id, index) => {
          const fixed = !canPin(id),
            belongs = pinned.includes(id);
          const name = apps[id][0];
          return (
            <button
              key={id}
              data-app={id}
              id={"shelf-" + id}
              aria-label={
                editing
                  ? fixed
                    ? name + " · 始终保留"
                    : name + " · " + itemLabel(id)
                  : name
              }
              aria-disabled={(editing && fixed) || undefined}
              className={cursor === index ? "highlight" : ""}
              onPointerMove={() => select(-1)}
              onContextMenu={(e) => showActions(e, id)}
              onClick={() => {
                if (context) {
                  point(null);
                  return;
                }
                choose(id);
              }}
            >
              <span className="shelfBadge">
                <Icon id={id} size="var(--shelf-icon)" />
                {editing && !fixed && (
                  <span className={"shelfPin " + (belongs ? "kept" : "")}>
                    <I
                      n={belongs ? "Minus" : "Plus"}
                      size={14}
                      strokeWidth={2.6}
                    />
                  </span>
                )}
              </span>
              <span>{name}</span>
            </button>
          );
        })}
        {!found.length && (
          <div className="empty" role="status">
            <I n="SearchX" size={30} />
            没有匹配的应用
          </div>
        )}
      </section>
      {context && (
        <>
          <div
            className="shelfDismiss"
            onPointerDown={dismissActions}
            onContextMenu={(e) => e.preventDefault()}
          />
          <div
            className="shelfActions"
            role="menu"
            aria-label={apps[context.id][0]}
            style={{ left: context.x, top: context.y }}
          >
            <button role="menuitem" onClick={() => showDockApp(context.id)}>
              <I n="ArrowUpRight" size={15} />
              打开
            </button>
            <button
              role="menuitem"
              onClick={() => {
                pinToggle(context.id);
                dismissActions();
              }}
            >
              <I n={pinned.includes(context.id) ? "Minus" : "Plus"} size={15} />
              {itemLabel(context.id)}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
const shelfAliases = {
  files: "Finder 文件管理 访达",
  browser: "网页 web Safari",
  notes: "备忘录 笔记 note 便签",
  research: "实验 课题 复现 科研助手 知识图谱 tex latex",
  tasks: "待办 提醒 日历 calendar",
  board: "白板 思维导图 whiteboard canvas",
  insight: "论文精读 文献库 翻译",
  lecture: "bilibili 哔哩哔哩 B站 视频",
  notebook: "jupyter python 笔记本 复习 课程",
  paper: "PDF PPT 课件 阅读器",
  ai: "聊天 对话 助手",
  studio: "代码 编程 code",
  settings: "偏好 系统设置 更新",
};
