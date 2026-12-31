import { useLayoutEffect, useRef, useMemo } from "react";
import { S, live, names, patch, resumeFile, show, ui } from "./model";
import { FIcon, I } from "./ui";
import { peek } from "./deskscape";
import { clamp } from "./dockMath.mjs";
import { dockBounds, focusDockItem, findDockApp } from "./dockState";

export function DockStack() {
  const panel = useRef(null);
  const favorites = useMemo(() => {
    const recency = new Map(S.trail.map((t, i) => [t.id, i]));
    const rank = (f) => recency.get(f.id) ?? Infinity;
    return live()
      .filter((f) => f.star)
      .sort((a, b) => rank(a) - rank(b) || (b.updated || 0) - (a.updated || 0));
  }, [S.items, S.trail]);
  const { x, top } = dockBounds("favorites") || {
    x: innerWidth / 2,
    top: innerHeight - 85,
  };
  const width = Math.min(344, innerWidth - 18);
  const left = clamp(x - width / 2, 9, innerWidth - width - 9);
  const targets = () => [...panel.current.querySelectorAll("[data-favorite]")];
  const focus = (el) => {
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest" });
  };
  useLayoutEffect(() => {
    if (!S.dockKeyboard && !S.dockSelection) return;
    const entries = targets();
    const current = entries.find(
      (el) => el.dataset.favorite === S.dockSelection,
    );
    focus(current || entries[0] || panel.current.querySelector("button"));
  }, []);
  const preview = (f) =>
    peek(f, { fromDock: true, files: favorites.map((file) => file.id) });
  function keys(e) {
    if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
    const key = e.key;
    if (key === "Escape") {
      e.stopPropagation();
      e.preventDefault();
      ui({ overlay: "" });
      if (S.dockKeyboard)
        requestAnimationFrame(() => focusDockItem(findDockApp("favorites")));
      return;
    }
    const entries = targets();
    if (!entries.length) return;
    const i = entries.indexOf(e.target);
    if (key === " " && i >= 0) {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) preview(favorites[i]);
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(key)) return;
    e.preventDefault();
    e.stopPropagation();
    const n = entries.length;
    const next =
      key === "Home"
        ? 0
        : key === "End"
          ? n - 1
          : key === "ArrowDown"
            ? (i + 1) % n
            : i <= 0
              ? n - 1
              : i - 1;
    focus(entries[next]);
  }
  return (
    <section
      ref={panel}
      role="dialog"
      aria-label="程序坞收藏"
      className="dockStack surface"
      style={{
        left,
        width,
        bottom: innerHeight - top + 8,
        maxHeight: top - 46,
        transformOrigin: x - left + "px bottom",
      }}
      onKeyDown={keys}
    >
      <div className="line stackHeading">
        <b className="flex">
          收藏 <small>{favorites.length || ""}</small>
        </b>
        <button onClick={() => show("files", "fav")}>
          在文件中打开
          <I n="ChevronRight" size={13} />
        </button>
      </div>
      {favorites.length ? (
        <div className="stackFiles">
          {favorites.map((f) => (
            <div className="stackRow" key={f.id}>
              <button
                data-favorite={f.id}
                className="stackOpen"
                title={f.name}
                onClick={() => resumeFile(f.id)}
              >
                <FIcon i={f} size={32} />
                <span className="flex ell">
                  {f.name}
                  <small className="ell">{names[f.type] || "文件"}</small>
                </span>
              </button>
              <button
                className="stackTool"
                aria-label={"快速查看 " + f.name}
                title="快速查看（空格）"
                onClick={() => preview(f)}
              >
                <I n="Eye" size={16} />
              </button>
              <button
                className="stackTool"
                aria-label={"取消收藏 " + f.name}
                title="取消收藏"
                onClick={() => {
                  const idx = targets().findIndex(
                    (el) => el.dataset.favorite === f.id,
                  );
                  patch(f.id, { star: false });
                  requestAnimationFrame(() => {
                    if (panel.current)
                      focus(
                        targets()[Math.min(idx, targets().length - 1)] ||
                          panel.current.querySelector("button"),
                      );
                  });
                }}
              >
                <I n="Star" size={15} fill="currentColor" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="stackEmpty">
          <I n="Star" size={29} />
          把文件拖到程序坞的星标文件夹
          <br />
          或在「文件」中点亮星标
        </div>
      )}
    </section>
  );
}
