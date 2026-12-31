import React, { useState as state, useEffect as effect, useRef } from "react";
import { S, item, show, ui, toast, patch } from "./model";
import { I, B, FIcon, Icon } from "./ui";
import { startShare } from "./ShareSheet";
import { filePath } from "./sourceLinks";
import { suggestions } from "./commands";
import { peek } from "./deskscape";
import { collectFile } from "./dockState";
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

const showInFolder = (f) =>
  show("files", f.parent || "", { revealInFiles: f.id });
function SearchActions({ file, open, preview, close }) {
  const ref = useRef();
  const actions = [
    ["打开", "CornerDownLeft", open, "Enter"],
    ["快速查看", "Eye", preview, "Ctrl Space"],
    ["在文件中显示", "FolderOpen", () => showInFolder(file), "Ctrl Enter"],
    ...(file.type === "folder" || file.catalog
      ? []
      : [["分享与关联", "Upload", () => startShare("", file.id)]]),
    [
      file.star && S.cfg.dockFavorites
        ? "取消收藏"
        : file.star
          ? "在程序坞显示收藏"
          : "收藏到程序坞",
      "Star",
      () => {
        ui({ overlay: "" });
        if (file.star && S.cfg.dockFavorites) patch(file.id, { star: false });
        else collectFile(file);
      },
    ],
    [
      "复制名称",
      "Copy",
      async () => {
        try {
          await navigator.clipboard.writeText(file.name);
          toast("已复制名称");
          close();
        } catch {
          toast("未能复制，请重试");
        }
      },
    ],
  ];
  React.useLayoutEffect(() => {
    const root = ref.current;
    const position = () => {
      const anchor = root.parentElement;
      const top = anchor.offsetTop;
      const below = anchor.offsetHeight + 6;
      const above = anchor.offsetHeight - root.offsetHeight - 46;
      const place =
        top + above >= 40
          ? above
          : top + below + root.offsetHeight <= innerHeight - 8
            ? below
            : Math.max(8 - top, innerHeight - root.offsetHeight - top - 10);
      root.style.top = place + "px";
      root.style.bottom = "auto";
      root.style.transformOrigin =
        place >= below ? "top right" : "bottom right";
    };
    position();
    const ro = new ResizeObserver(position);
    ro.observe(root);
    ro.observe(root.parentElement);
    window.addEventListener("resize", position);
    root.querySelector("button")?.focus({ preventScroll: true });
    const outside = (e) => {
      if (!root.contains(e.target) && !e.target.closest(".spotMore")) close();
    };
    document.addEventListener("pointerdown", outside, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", position);
      ro.disconnect();
    };
  }, []);
  return (
    <section
      className="spotActions"
      ref={ref}
      role="menu"
      aria-label="搜索结果操作"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape" || (e.altKey && e.key === "Enter")) {
          e.preventDefault();
          e.stopPropagation();
          close();
          return;
        }
        const cells = [...ref.current.querySelectorAll("button")],
          i = cells.indexOf(e.target);
        if (["ArrowUp", "ArrowDown", "Home", "End", "Tab"].includes(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          const to =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? cells.length - 1
                : (i +
                    cells.length +
                    (e.key === "ArrowUp" || e.shiftKey ? -1 : 1)) %
                  cells.length;
          cells[to].focus();
        }
      }}
    >
      <div className="line spotActionHead">
        <FIcon i={file} size={30} />
        <div className="flex">
          <b className="ell">{file.name}</b>
          <small className="ell">{filePath(file)}</small>
        </div>
      </div>
      {actions.map(([label, glyph, fn, key]) => (
        <button key={label} role="menuitem" onClick={fn} className="line">
          <I n={glyph} size={15} />
          <span className="flex">{label}</span>
          {key && <kbd>{key}</kbd>}
        </button>
      ))}
    </section>
  );
}
export function Search() {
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

  const [actions, openActions] = state(false);
  const field = useRef(null);
  const current = matches[index];
  const file = item(current?.file);
  const close = () => {
    openActions(false);
    field.current?.focus({ preventScroll: true });
  };
  const preview = () =>
    peek(file, {
      query: q,
      files: matches.filter((m) => m.file).map((m) => m.file),
    });
  const handle = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (file && e.key === "Enter" && e.altKey) {
      e.preventDefault();
      e.stopPropagation();
      if (actions) close();
      else openActions(true);
      return;
    }
    if (file && e.ctrlKey && ["Enter", " "].includes(e.key)) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter") showInFolder(file);
      else preview();
    }
  };
  effect(() => {
    if (index >= matches.length && index) select(0);
    const el = document.getElementById("spot-result-" + index);
    el?.scrollIntoView({ block: "nearest" });
  }, [index, matches]);
  const update = (value) => {
    set(value);
    select(0);
    openActions(false);
  };
  return (
    <div
      className="search surface spotlight"
      role="dialog"
      aria-modal="true"
      aria-label="全局搜索"
      onKeyDownCapture={handle}
    >
      <div className="line spotQuery">
        <I n="Search" size={22} />
        <input
          autoFocus
          ref={field}
          className="flex"
          type="text"
          role="combobox"
          aria-expanded={true}
          aria-controls="spot-list"
          aria-activedescendant={current ? "spot-result-" + index : undefined}
          aria-label="全局搜索"
          placeholder="搜索文件、文献、实验和课程，或输入算式"
          value={q}
          onChange={(e) => update(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              current?.click();
              return;
            }
            if (!matches.length) return;
            const page = Math.max(
              1,
              Math.floor(
                (document.getElementById("spot-list")?.clientHeight || 320) /
                  43,
              ) - 1,
            );
            const step = {
              ArrowDown: 1,
              ArrowUp: -1,
              PageDown: page,
              PageUp: -page,
            }[e.key];
            if (step) {
              e.preventDefault();
              e.stopPropagation();
              select(
                Math.abs(step) === 1
                  ? (index + step + matches.length) % matches.length
                  : Math.max(0, Math.min(matches.length - 1, index + step)),
              );
            }
          }}
        />
        {q ? (
          <B
            c="clearSpot"
            t="清除搜索"
            n="X"
            fn={() => {
              update("");
              field.current.focus();
            }}
          />
        ) : (
          <kbd>Esc</kbd>
        )}
      </div>
      <div
        className="scroll"
        role="listbox"
        id="spot-list"
        aria-label="搜索结果"
      >
        {!matches.length && <div className="noAction">没有匹配的快捷操作</div>}
        {matches.map((m, k) => (
          <button
            key={k}
            id={"spot-result-" + k}
            role="option"
            aria-selected={index === k}
            tabIndex={-1}
            title={m.file ? m.name + " · " + filePath(item(m.file)) : m.name}
            onPointerMove={(e) => {
              if (
                e.pointerType === "mouse" &&
                !actions &&
                (e.movementX || e.movementY) &&
                index !== k
              )
                select(k);
            }}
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
      <div className="searchHint spotHint">
        <span>
          <kbd>↑ ↓</kbd> 选择
        </span>
        <span>
          <kbd>Enter</kbd> 打开
        </span>
        {file && (
          <span>
            <kbd>Ctrl Space</kbd> 预览
          </span>
        )}
        <span className="flex" />
        {!q && (
          <button
            className="spotQuick"
            onClick={() => {
              update(">");
              field.current.focus();
            }}
          >
            快捷操作 <kbd>&gt;</kbd>
          </button>
        )}
        {file && (
          <button
            className="spotMore"
            aria-haspopup="menu"
            aria-expanded={actions}
            aria-label="搜索结果操作"
            onClick={() => {
              if (actions) close();
              else openActions(true);
            }}
          >
            操作 <kbd>Alt ↵</kbd>
          </button>
        )}
        {!file && q && !q.startsWith(">") && (
          <span>
            输入 <kbd>&gt;</kbd> 查看快捷操作
          </span>
        )}
      </div>
      {actions && file && (
        <SearchActions
          file={file}
          open={current.click}
          preview={preview}
          close={close}
        />
      )}
    </div>
  );
}
