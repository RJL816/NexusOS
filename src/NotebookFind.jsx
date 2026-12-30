import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  X,
  Code2,
  Heading,
  AlertCircle,
  AlignLeft,
} from "lucide-react";
import { active, S } from "./model";
import "./notebookFind.css";

const modes = ["全部", "大纲", "报错"];
const heading = /^ {0,3}#{1,6}\s+([^\n]+)/m;

// Search the model, not just mounted cells. This also locates collapsed errors.
function find(cells, query, mode) {
  const term = query.trim().toLowerCase();
  const rows = [];
  cells.forEach((cell, index) => {
    const code = cell.cell_type === "code";
    const title = !code && cell.source.match(heading)?.[1];
    const error = cell.outputs.find((o) => o.output_type === "error");
    const detail = error
      ? [error.ename, error.evalue].filter(Boolean).join(" · ")
      : "";
    if ((mode === 1 && !title) || (mode === 2 && !error)) return;
    const source = mode === 1 ? title : cell.source;
    const offset = term ? source.toLowerCase().indexOf(term) : 0;
    const errorMatch =
      !!error &&
      (mode === 2 || offset < 0) &&
      detail.toLowerCase().includes(term);
    if (offset < 0 && !errorMatch) return;
    const label = errorMatch
      ? detail
      : term
        ? source.slice(Math.max(0, offset - 18), offset + term.length + 70)
        : title || source;
    rows.push({
      cell,
      index,
      errorMatch,
      Icon: errorMatch
        ? AlertCircle
        : code
          ? Code2
          : title
            ? Heading
            : AlignLeft,
      label:
        (term
          ? label.replace(/\s+/g, " ").trim()
          : label.trim().split("\n", 1)[0]) || "空白单元",
      selection:
        term && code && !errorMatch && offset >= 0
          ? { anchor: offset, head: offset + term.length }
          : undefined,
    });
  });
  return rows;
}

export default function NotebookFind({ cells, onJump }) {
  const [open, setOpen] = useState(false),
    [query, set] = useState(""),
    [mode, filter] = useState(0),
    [at, select] = useState(0),
    [limit, show] = useState(64);
  const input = useRef(),
    button = useRef(),
    panel = useRef();
  const results = useMemo(
    () => (open ? find(cells, query, mode) : []),
    [open, cells, query, mode],
  );
  const current = Math.max(0, Math.min(at, results.length - 1));
  useEffect(() => {
    const shortcut = (e) => {
      if (
        e.isComposing ||
        active() !== "notebook" ||
        S.dialog ||
        S.overlay ||
        !button.current?.getClientRects().length
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(true);
        input.current?.select();
      } else if (open && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        button.current?.focus();
      }
    };
    const away = (e) => {
      if (
        !button.current?.contains(e.target) &&
        !panel.current?.contains(e.target)
      )
        setOpen(false);
    };
    window.addEventListener("keydown", shortcut, true);
    if (open) document.addEventListener("pointerdown", away, true);
    return () => {
      window.removeEventListener("keydown", shortcut, true);
      document.removeEventListener("pointerdown", away, true);
    };
  }, [open]);
  useEffect(() => {
    if (open) input.current?.select();
    else show(64);
  }, [open]);
  useEffect(
    () =>
      panel.current
        ?.querySelector(".chosen")
        ?.scrollIntoView({ block: "nearest" }),
    [current, open, mode, query],
  );
  function jump(row) {
    if (!row) return;
    setOpen(false);
    onJump(row);
  }
  return (
    <>
      <button
        aria-expanded={open}
        ref={button}
        onClick={() => setOpen(!open)}
        title="查找与大纲 (Ctrl + F)"
      >
        <Search />
      </button>
      {open && (
        <div
          ref={panel}
          className="nbFinder"
          role="region"
          aria-label="笔记本导航"
        >
          <div className="nbFindBar">
            <Search size={16} />
            <input
              ref={input}
              value={query}
              aria-label="查找单元"
              placeholder="查找代码、讲义或报错"
              onChange={(e) => {
                set(e.target.value);
                select(0);
                show(64);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  if (results.length)
                    select(
                      (current +
                        (e.key === "ArrowDown" ? 1 : -1) +
                        results.length) %
                        results.length,
                    );
                }
                if (e.key === "Enter") {
                  e.preventDefault();
                  jump(results[current]);
                }
              }}
            />
            <button
              title="关闭查找"
              onClick={() => {
                setOpen(false);
                button.current?.focus();
              }}
            >
              <X />
            </button>
          </div>
          <div className="nbFindModes">
            {modes.map((m, j) => (
              <button
                key={m}
                aria-pressed={mode === j}
                onClick={() => {
                  filter(j);
                  select(0);
                  show(64);
                  input.current?.focus();
                }}
              >
                {m}
              </button>
            ))}
          </div>
          <div
            className="nbMatches"
            key={mode}
            onScroll={({ currentTarget: el }) => {
              if (
                limit < results.length &&
                el.scrollHeight - el.scrollTop - el.clientHeight < 220
              )
                show((n) => n + 64);
            }}
          >
            {results
              .slice(0, Math.max(current + 24, limit))
              .map(({ cell, index, label, Icon, errorMatch }, j) => (
                <button
                  key={cell.id}
                  className={current === j ? "chosen" : ""}
                  onClick={() => jump(results[j])}
                >
                  <span>{index + 1}</span>
                  <Icon
                    color={errorMatch && current !== j ? "#de5649" : undefined}
                  />
                  <b className="ell">{label}</b>
                </button>
              ))}
            {!results.length && (
              <p>
                {query
                  ? "没有匹配的单元"
                  : mode === 2
                    ? "没有报错单元"
                    : "Markdown 标题会显示在这里"}
              </p>
            )}
          </div>
          <div className="nbFindCount">
            {results.length} 个单元 <span>↑ ↓ 选择　Enter 跳转</span>
          </div>
        </div>
      )}
    </>
  );
}
