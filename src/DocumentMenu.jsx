import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { S, active, item, openFile, list, live, names, ui } from "./model";
import { filePath } from "./sourceLinks";
import { I, FIcon, newDoc } from "./ui";
import { bound } from "./windowOps";

const trigger = (reference) =>
  document.querySelector(
    reference
      ? ".win.front [data-reference-picker]"
      : ".win.front [data-document-picker]",
  );
function normalize(t) {
  return t.normalize("NFKC").toLocaleLowerCase();
}
export function DocumentMenu() {
  const { owner, reference } = S.docAnchor;
  const [{ left, top, bottom }, reanchor] = useState(S.docAnchor);
  const w = S.wins.find((win) => win.id === owner);
  const id = reference ? undefined : w?.file;
  const type = reference ? "资料" : names[owner];
  const [query, setQuery] = useState(""),
    [selected, setSelected] = useState(id);
  const input = useRef(null),
    panel = useRef(null);
  const docs = useMemo(
    () =>
      (reference
        ? live().filter((f) => !["folder", "board"].includes(f.type))
        : list(owner)
      ).map((f) => ({ f, path: filePath(f) })),
    [owner, reference, S.items],
  );
  const matches = useMemo(() => {
    const words = normalize(query).trim().split(/\s+/).filter(Boolean);
    return !words.length
      ? docs
      : docs.filter(({ f, path }) => {
          const title = normalize(f.name + " " + path);
          return words.every((keyword) => title.includes(keyword));
        });
  }, [docs, query]);
  const cursor = Math.max(
    0,
    matches.findIndex((x) => x.f.id === selected),
  );
  const viewport = useRef(null),
    [scroll, setScroll] = useState(0);
  const row = 45;
  const first = Math.max(
    0,
    Math.min(matches.length, Math.floor(scroll / row) - 5),
  );
  const rows = matches.slice(first, first + 24);
  const close = (restore = false) => {
    ui({ overlay: "", docAnchor: null });
    if (restore)
      requestAnimationFrame(() => {
        if (!S.overlay && !S.dialog && active() === owner)
          trigger(reference)?.focus({ preventScroll: true });
      });
  };
  const choose = (f) => {
    if (!f || !item(f.id)) return;
    if (reference) {
      const picker = trigger(true);
      close();
      if (picker) {
        picker.value = f.id;
        picker.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return;
    }
    close(f.id === id);
    if (f.id !== id) openFile(f.id);
  };
  const [keyboard, setKeyboard] = useState(true);
  useLayoutEffect(() => {
    if (!w || active() !== owner) {
      close();
      return;
    }
    input.current?.focus({ preventScroll: true });
    const selector = trigger(reference);
    if (!selector) {
      close();
      return;
    }
    const place = () => {
      if (!selector.isConnected || !selector.getClientRects().length) {
        if (S.overlay === "documents") close();
        return;
      }
      const { left, top, bottom } = selector.getBoundingClientRect();
      reanchor((prev) =>
        prev.left === left && prev.top === top && prev.bottom === bottom
          ? prev
          : { left, top, bottom },
      );
    };
    const frame = selector.closest(".win");
    const ro = new ResizeObserver(place);
    ro.observe(selector);
    ro.observe(frame);
    // A CSS transform affects the on-screen bounds without resizing the layout box.
    const settled = (e) => {
      if (e.target.contains(selector)) place();
    };
    frame.addEventListener("animationend", settled);
    frame.addEventListener("transitionend", settled);
    window.addEventListener("resize", place);
    selector.parentElement.addEventListener("scroll", place);
    const parent = selector.parentElement;
    return () => {
      ro.disconnect();
      frame.removeEventListener("animationend", settled);
      frame.removeEventListener("transitionend", settled);
      window.removeEventListener("resize", place);
      parent.removeEventListener("scroll", place);
    };
  }, [owner, active(), reference]);
  useLayoutEffect(() => {
    const list = viewport.current;
    if (!keyboard || !list) return;
    if (cursor * row < list.scrollTop) list.scrollTop = cursor * row;
    else if ((cursor + 1) * row > list.scrollTop + list.clientHeight)
      list.scrollTop = (cursor + 1) * row - list.clientHeight;
    setScroll(list.scrollTop);
  }, [query, cursor, keyboard]);
  function key(e) {
    if (e.nativeEvent.isComposing) return;
    const n = matches.length;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (query) {
        setQuery("");
        setSelected(id);
        setKeyboard(true);
        input.current.focus();
      } else close(true);
      return;
    }
    if (e.target.tagName === "BUTTON") return;
    const offset = { ArrowUp: -1, ArrowDown: 1, PageUp: -6, PageDown: 6 }[
      e.key
    ];
    if (
      !offset &&
      e.key !== "Enter" &&
      !((e.ctrlKey || !query) && ["Home", "End"].includes(e.key))
    )
      return;
    e.preventDefault();
    e.stopPropagation();
    if (!n) return;
    if (e.key === "Enter") {
      choose(matches[cursor].f);
      return;
    }
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? n - 1
          : Math.abs(offset) === 1
            ? (cursor + n + offset) % n
            : bound(cursor + offset, 0, n - 1);
    setKeyboard(true);
    setSelected(matches[next].f.id);
  }
  const above = innerHeight - bottom < 240 && top > innerHeight - bottom;
  const width = Math.min(358, innerWidth - 20);
  return (
    <div
      className="surface docMenu"
      ref={panel}
      role="dialog"
      aria-label={reference ? "引用资料" : "切换" + type}
      onKeyDown={key}
      style={{
        width,
        left: bound(left - 5, 8, innerWidth - width - 8),
        ...(above
          ? {
              bottom: innerHeight - top + 6,
              maxHeight: Math.min(438, top - 44),
            }
          : {
              top: bottom + 6,
              maxHeight: Math.min(438, innerHeight - bottom - 14),
            }),
      }}
    >
      <div className="line pickSearch">
        <I n="Search" size={16} />
        <input
          autoFocus
          ref={input}
          value={query}
          role="combobox"
          aria-label={"搜索" + type}
          aria-expanded="true"
          aria-controls="docOptions"
          aria-activedescendant={matches.length ? "pick-" + cursor : undefined}
          placeholder={"搜索" + type + "或路径"}
          onChange={(e) => {
            setQuery(e.target.value);
            setSelected(null);
            setKeyboard(true);
          }}
        />
        {query ? (
          <button
            onClick={() => {
              setQuery("");
              setSelected(id);
              setKeyboard(true);
              input.current.focus();
            }}
            aria-label="清空搜索"
          >
            <I n="X" size={14} />
          </button>
        ) : (
          <kbd>Esc</kbd>
        )}
      </div>
      <div
        className="pickOptions scroll"
        ref={viewport}
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
        role="listbox"
        id="docOptions"
        aria-label="可用文档"
      >
        <div style={{ height: row * matches.length, paddingTop: row * first }}>
          {rows.map(({ f, path }, k) => {
            const idx = k + first;
            return (
              <div
                role="option"
                aria-setsize={matches.length}
                aria-posinset={idx + 1}
                id={"pick-" + idx}
                key={f.id}
                aria-selected={cursor === idx}
                className="pickOption line"
                onPointerMove={(e) => {
                  if (
                    e.pointerType === "mouse" &&
                    (e.movementX || e.movementY)
                  ) {
                    setKeyboard(false);
                    setSelected(f.id);
                  }
                }}
                onClick={() => choose(f)}
              >
                <FIcon i={f} size={26} />
                <div className="flex" title={f.name + " · " + path}>
                  <div className="ell">{f.name}</div>
                  <small className="ell">{path}</small>
                </div>
                {f.id === id && <I n="Check" aria-label="当前文档" size={16} />}
              </div>
            );
          })}
        </div>
        {!matches.length && <div className="noPick">没有匹配的{type}</div>}
      </div>
      <div className="pickNew line">
        {reference ? (
          <small>插入到当前画布</small>
        ) : (
          <button
            onClick={() => {
              close();
              newDoc(owner);
            }}
          >
            <I n="Plus" size={15} />
            {owner === "paper" ? "导入文献" : "新建" + names[owner]}
          </button>
        )}
        <span className="flex" />
        <small>{matches.length} 项</small>
      </div>
    </div>
  );
}
