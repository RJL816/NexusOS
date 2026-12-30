import { useState, useEffect, useRef } from "react";
import { apps, S, show, active } from "./model";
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
                          y: Math.max(0, (innerHeight - 131 - w.h) / 2),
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
  const [q, set] = useState(""),
    [cursor, select] = useState(-1);
  const found = ids.filter((id) =>
    (
      apps[id][0] +
      id +
      (id === "insight" ? "论文精读文献库翻译" : "") +
      (id === "lecture" ? "bilibili哔哩哔哩B站" : "") +
      (id === "notebook" ? "jupyter python 笔记本" : "")
    )
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  return (
    <div
      className="launchPanel surface"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || !found.length) return;
        if (e.key === "Enter" && e.target.tagName === "INPUT") {
          e.preventDefault();
          show(found[Math.max(0, cursor)]);
        }
        const step = {
          ArrowRight: 1,
          ArrowLeft: -1,
          ArrowUp: -6,
          ArrowDown: 6,
        }[e.key];
        if (step && (!q || cursor >= 0 || Math.abs(step) === 6)) {
          e.preventDefault();
          select(
            cursor < 0 ? 0 : (cursor + step + found.length * 6) % found.length,
          );
        }
      }}
    >
      <label className="line">
        <I n="Search" size={19} />
        <input
          autoFocus
          className="flex"
          placeholder="查找应用"
          value={q}
          onChange={(e) => {
            set(e.target.value);
            select(-1);
          }}
        />
        {q && (
          <button
            aria-label="清除"
            onClick={() => {
              set("");
              select(-1);
            }}
          >
            <I n="X" />
          </button>
        )}
      </label>
      <section>
        {found.map((id, index) => (
          <button
            key={id}
            className={cursor === index ? "highlight" : ""}
            onPointerMove={() => select(-1)}
            onClick={() => show(id)}
          >
            <Icon id={id} size={55} />
            <span>{apps[id][0]}</span>
          </button>
        ))}
      </section>
      {!found.length && (
        <div className="empty">
          <I n="SearchX" size={32} />
          没有匹配的应用
        </div>
      )}
    </div>
  );
}
