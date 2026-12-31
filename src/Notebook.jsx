import { focusStep, plainStudyKey, stepButtons } from "./studyNavigation";
import { startShare } from "./ShareSheet";
import {
  useBookRuntime,
  keepSession,
  releaseSession,
  usePythonSessions,
  notifySessions,
  releaseAll,
  sessionFor,
  maxSessions,
} from "./pythonSessions";
import { PythonStatus } from "./PythonPanel";
import { RecordMetric } from "./RecordMetric";
import { useState, useEffect, useRef, memo, useCallback } from "react";
import {
  Columns2,
  FileSpreadsheet,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronDown,
  ChevronRight,
  Link2,
  FilePen,
  Download,
  Plus,
  Trash2,
  Copy,
  Play,
  FastForward,
  Square,
  RotateCcw,
  Sparkles,
  Eraser,
  Undo2,
  Clipboard,
  Check,
  LoaderCircle,
  NotebookPen,
  Ellipsis,
} from "lucide-react";
import { CodeCell } from "./CodeCell";
import NotebookFind from "./NotebookFind";
import { Markdown } from "./library";
import { pairLesson } from "./lecture";
import { labRecord, lessonPartner } from "./noteTools";
import {
  S,
  ui,
  active,
  currentProject,
  patch,
  patchCell,
  item,
  ask,
  windowPatch,
  config,
  add,
  toast,
  show,
  openFile,
  trashed,
} from "./model";
import { download } from "./storage";
import { studyCourse } from "./learning";
import { cell, tableType } from "./notebookFormat";
import { simple, outputText, track } from "./runSnapshot";
const errorText = (e) => e.message.replace(/^.*?Error: /, "");

function OutputCopy({ outputs, stale, record }) {
  const [copied, setCopied] = useState(false);
  const reset = useRef(null);
  useEffect(() => {
    setCopied(false);
    return () => clearTimeout(reset.current);
  }, [outputs]);
  const canCopy = outputs.some(
    (o) =>
      o.output_type === "error" ||
      o.text ||
      o.data?.[tableType] ||
      o.data?.["text/plain"],
  );
  if (!canCopy) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(outputText(outputs));
      setCopied(true);
      clearTimeout(reset.current);
      reset.current = setTimeout(() => setCopied(false), 1600);
    } catch {
      toast("未能复制，请选中输出后按 Ctrl + C");
    }
  };
  return (
    <span className="nbOutActions">
      <button
        className="nbRecord"
        disabled={stale}
        title={stale ? "重新运行后再摘录" : "将代码和文本输出摘录到配套笔记"}
        onClick={record}
      >
        <NotebookPen />
        摘录
      </button>
      <button
        className="nbCopyOutput"
        title="复制输出文本"
        aria-label={copied ? "已复制输出" : "复制输出文本"}
        onClick={copy}
      >
        {copied ? <Check /> : <Clipboard />}
      </button>
    </span>
  );
}
const Output = memo(function Output({ o }) {
  const d = o.data,
    t = d?.[tableType];
  if (t)
    return (
      <div className="nbTable">
        <table>
          <thead>
            <tr>
              {t.columns.map((x, j) => (
                <th key={j}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {t.rows.map((r, k) => (
              <tr key={k}>
                {r.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <small>
          {t.total} 行
          {t.rows.length < t.total ? "，仅显示前 " + t.rows.length + " 行" : ""}
        </small>
      </div>
    );
  for (const type of ["image/png", "image/jpeg"])
    if (d?.[type])
      return (
        <img src={"data:" + type + ";base64," + d[type]} alt="Python 图表" />
      );
  return (
    <pre
      className={
        o.output_type === "error" || o.name === "stderr" ? "nbError" : ""
      }
    >
      {simple(o)}
    </pre>
  );
});

// A single observer shared by all cells in this notebook. Record the real
// height before unmounting so scrolling back to a chart doesn't jump.
function useCellObserver(scroll) {
  const pool = useRef(null);
  const watch = useCallback(
    (node, change) => {
      if (!pool.current) {
        const actions = new Map();
        const observer = new IntersectionObserver(
          (entries) => {
            for (const e of entries)
              actions.get(e.target)?.(
                e.isIntersecting,
                e.boundingClientRect.height,
              );
          },
          { root: scroll.current, rootMargin: "600px 0px" },
        );
        pool.current = { observer, actions };
      }
      const { observer, actions } = pool.current;
      actions.set(node, change);
      observer.observe(node);
      return () => {
        observer.unobserve(node);
        actions.delete(node);
      };
    },
    [scroll],
  );
  useEffect(
    () => () => {
      pool.current?.observer.disconnect();
      pool.current = null;
    },
    [],
  );
  return watch;
}
function estimateHeight(c) {
  const lines = 1 + (c.source.match(/\n/g)?.length || 0);
  const content = 32 + lines * 23;
  if (c.cell_type !== "code" || !c.outputs.length) return content;
  if (c.fold) return content + 32;
  const picture = c.outputs.some(
    (o) => o.data?.["image/png"] || o.data?.["image/jpeg"],
  );
  return content + (picture ? 250 : 66);
}
const Cell = memo(function Cell({
  c,
  j,
  active,
  focus,
  busy,
  running,
  editing,
  controls,
  dark,
  watch,
  long,
}) {
  const code = c.cell_type === "code",
    raw = c.cell_type === "raw",
    md = !raw && !code;
  const ref = useRef(null);
  const [seen, visible] = useState(!long || j < 6);
  const height = useRef(0),
    edited = useRef(false);
  const act = () => controls.current;
  useEffect(() => {
    if (!long) return;
    return watch(ref.current, (present, pixels) => {
      if (!present && pixels > 0) height.current = pixels;
      visible(present);
    });
  }, [long, watch]);
  useEffect(() => {
    if (focus) {
      const box = focus.errorMatch
        ? ref.current.querySelector(".nbOut")
        : ref.current;
      box?.scrollIntoView({ block: focus.jump ? "center" : "nearest" });
      if (editing || raw) ref.current.querySelector("textarea")?.focus();
      else if (md)
        ref.current.querySelector(".nbRead")?.focus({ preventScroll: true });
    }
  }, [focus, editing, raw]);
  const run = (mode) => act().run(c.id, mode);
  const change = (source) => {
    // A touched CodeMirror owns the user's undo history and cursor.
    if (code) edited.current = true;
    act().edit(c.id, {
      source,
      stale: code && (c.execution_count !== null || c.outputs.length > 0),
    });
  };
  if (long && !seen && !active && !editing && !edited.current) {
    height.current ||= estimateHeight(c);
    return (
      <article
        ref={ref}
        aria-hidden="true"
        data-cell-id={c.id}
        className={"nbCell pending" + (code ? " python" : " proseCell")}
        style={{ height: height.current }}
        onPointerDown={() => act().select(c.id)}
      />
    );
  }
  return (
    <article
      ref={ref}
      data-cell-id={c.id}
      className={
        "nbCell" +
        (active ? " current" : "") +
        (running ? " running" : "") +
        (code ? " python" : " proseCell")
      }
      onFocus={() => act().select(c.id)}
      onPointerDown={() => act().select(c.id)}
    >
      <div className="nbGutter">
        {code ? (
          <button
            disabled={busy}
            onClick={() => run("stay")}
            title="运行单元 (Ctrl + Enter)"
          >
            {running ? (
              <LoaderCircle className="nbSpinner" />
            ) : (
              <Play fill="currentColor" />
            )}
            <span>[{running ? "*" : (c.execution_count ?? " ")}]</span>
          </button>
        ) : (
          <span>{j + 1}</span>
        )}
      </div>
      <div className="nbInner">
        {code ? (
          <CodeCell
            source={c.source}
            onChange={change}
            onRun={run}
            dark={dark}
            focus={focus}
          />
        ) : md && !editing ? (
          <div
            className="nbRead"
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter") {
                e.preventDefault();
                if (e.shiftKey || e.ctrlKey || e.altKey)
                  run(e.shiftKey ? "next" : e.altKey ? "insert" : "stay");
                else act().write(c.id);
              }
            }}
            title="双击编辑 Markdown"
            onDoubleClick={() => act().write(c.id)}
          >
            <Markdown math text={c.source || "双击编辑 Markdown"} />
          </div>
        ) : (
          <textarea
            className="nbText"
            aria-label={raw ? "原始文本" : "编辑 Markdown"}
            value={c.source}
            onChange={(e) => change(e.target.value)}
            placeholder="输入 Markdown，按 Shift + Enter 预览"
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === "Enter" && (e.ctrlKey || e.shiftKey || e.altKey)) {
                e.preventDefault();
                run(e.shiftKey ? "next" : e.altKey ? "insert" : "stay");
              }
            }}
          />
        )}
        {code && c.outputs.length > 0 && (
          <div className="nbOut">
            <OutputCopy
              outputs={c.outputs}
              stale={c.stale || running}
              record={() => act().record(c)}
            />
            <button
              className="nbFold"
              title={c.fold ? "展开输出" : "折叠输出"}
              aria-expanded={!c.fold}
              onClick={() => act().edit(c.id, { fold: !c.fold })}
            >
              {c.fold ? <ChevronRight /> : <ChevronDown />}输出{" "}
              {c.elapsedMs ? " · " + c.elapsedMs + " ms" : ""}
              {c.stale && <em>代码已修改，请重新运行</em>}
            </button>
            {!c.fold && (
              <div>
                {c.outputs.map((o, j) => (
                  <Output o={o} key={j} />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </article>
  );
});

export function Notebook({ book, compact, returnSection }) {
  const id = book.id;
  const runtime = useBookRuntime(id);
  const sessions = usePythonSessions();
  const running = runtime.running,
    session = runtime.loaded;
  const [arrangeOpen, setArrange] = useState(false);
  const arrangeButton = useRef(null),
    arrangePanel = useRef(null);
  function openActions(last = false) {
    setArrange(true);
    requestAnimationFrame(() => {
      if (active() === "notebook" && !S.dialog && !S.overlay)
        focusStep(arrangePanel.current, last ? "End" : "Home");
    });
  }
  function toolKeys(e) {
    if (!plainStudyKey(e)) return;
    if (
      e.target === arrangeButton.current &&
      ["ArrowDown", "ArrowUp"].includes(e.key)
    ) {
      e.preventDefault();
      e.stopPropagation();
      openActions(e.key === "ArrowUp");
      return;
    }
    if (compact && arrangePanel.current?.contains(e.target))
      stepButtons(e, "both", { root: arrangePanel.current });
    else
      stepButtons(e, "horizontal", {
        selector: compact ? ":scope > button:enabled" : "button:enabled",
      });
  }
  useEffect(() => {
    if (!compact) setArrange(false);
  }, [compact]);
  useEffect(() => {
    if (!arrangeOpen) return;
    const outside = (e) => {
      if (
        !arrangePanel.current?.contains(e.target) &&
        !arrangeButton.current?.contains(e.target)
      )
        setArrange(false);
    };
    const escape = (e) => {
      if (
        e.key !== "Escape" ||
        S.dialog ||
        S.overlay ||
        e.isComposing ||
        active() !== "notebook" ||
        !arrangeButton.current?.getClientRects().length
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      setArrange(false);
      arrangeButton.current.focus({ preventScroll: true });
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("focusin", outside);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", escape, true);
    };
  }, [arrangeOpen]);
  const [sel, select] = useState(
    book.cells.find((c) => c.id === book.position)?.id ||
      book.cells.find((c) => c.cell_type === "code")?.id ||
      book.cells[0].id,
  );
  const [focus, focusOn] = useState({}),
    [writing, write] = useState(""),
    [python, info] = useState(null),
    [completed, setCompleted] = useState(0),
    [removed, undo] = useState([]);
  const { busy, trace, trusted } = runtime;
  const alive = useRef(true),
    controls = useRef({}),
    scroll = useRef();
  const watch = useCellObserver(scroll);
  const cells = book.cells,
    ix = Math.max(
      0,
      cells.findIndex((c) => c.id === sel),
    ),
    current = cells[ix];
  const context = S.wins.find((w) => w.id === "notebook")?.projectId;
  const projectLink = currentProject(id, context);
  const source = item(book.sourceId);
  useEffect(() => {
    if (!completed) return;
    const timer = setTimeout(() => setCompleted(0), 3000);
    return () => clearTimeout(timer);
  }, [completed]);
  const call = (name, data = {}) =>
    window.desktop("python:" + name, { bookId: id, ...data });
  useEffect(() => {
    alive.current = true;
    if (S.cfg.recentBook !== id) config({ recentBook: id });
    if (window.desktop)
      call("info")
        .then(info)
        .catch((e) => info({ error: errorText(e) }));
    else info({ error: "请在桌面版运行 Python" });
    if (book.position)
      scroll.current
        ?.querySelector(".current")
        ?.scrollIntoView({ block: "center" });
    return () => {
      alive.current = false;
      // A switch unmounts the editor, not its independent Python process.
    };
  }, [id]);
  function target(c, edit = false, jump) {
    select(c.id);
    write(edit ? c.id : "");
    focusOn({
      id: c.id,
      jump: !!jump,
      selection: jump?.selection,
      errorMatch: jump?.errorMatch,
    });
  }
  const sent = S.wins.find((w) => w.id === "notebook")?.practiceCell;
  useEffect(() => {
    if (!sent) return;
    windowPatch("notebook", { practiceCell: null });
    if (sent.file !== id || active() !== "notebook") return;
    const row = cells.find((c) => c.id === sent.id);
    if (row) {
      const end = row.source.length;
      target(row, false, { selection: { anchor: end, head: end } });
    }
  }, [sent]);
  const edit = (key, values) => patchCell(id, key, values);
  function insert(kind = "code", after = current.id, copy) {
    const arr = item(id).cells.slice(),
      at = arr.findIndex((c) => c.id === after) + 1;
    const row = cell(copy || "", kind);
    arr.splice(at, 0, row);
    patch(id, { cells: arr, position: row.id });
    target(row, kind === "markdown");
  }
  function move(step) {
    const arr = cells.slice();
    arr.splice(ix, 1);
    arr.splice(ix + step, 0, current);
    patch(id, { cells: arr, position: sel });
    target(current, writing === sel);
  }
  function erase() {
    const arr = cells.filter((c) => c !== current);
    if (!arr.length) arr.push(cell());
    undo((stack) => [
      ...stack.slice(-19),
      { ix, current, blank: cells.length === 1 ? arr[0].id : null },
    ]);
    const next = arr[Math.min(ix, arr.length - 1)];
    patch(id, { cells: arr, position: next.id });
    target(next);
  }
  function restore() {
    const last = removed.at(-1);
    if (!last) return;
    const arr = cells.filter(
      (c) =>
        c.id !== last.blank ||
        c.source ||
        c.outputs.length ||
        c.cell_type !== "code",
    );
    arr.splice(last.ix, 0, last.current);
    patch(id, { cells: arr, position: last.current.id });
    target(last.current);
    undo((stack) => stack.slice(0, -1));
  }
  async function run(key, mode) {
    if (busy.current) return;
    const token = runtime.generation;
    const valid = () =>
      token === runtime.generation &&
      item(id)?.type === "notebook" &&
      !trashed(item(id));
    const isAll = mode === "all",
      jobs = isAll
        ? item(id).cells.filter(
            (c) => c.cell_type === "code" && c.source.trim(),
          )
        : item(id).cells.filter((c) => c.id === key);
    if (!jobs.length) return toast("请先输入 Python 代码");
    // Running a slow cell must not move the caret out of a paired note,
    // a different cell or the find field while the student is typing.
    const canFollow = () =>
      alive.current &&
      active() === "notebook" &&
      S.wins.some(
        (w) => w.id === "notebook" && w.file === id && !w.quickReview,
      ) &&
      !S.dialog &&
      !S.overlay &&
      !document.activeElement?.closest(".nbFinder") &&
      controls.current.selected === key;
    busy.current = true;
    setCompleted(0);
    try {
      if (jobs.some((c) => c.cell_type === "code" && c.source.trim())) {
        // The first shortcut may arrive before the interpreter probe completes.
        // The main process shares the pending probe with python:info.
        const environment = python ?? (window.desktop && (await call("info")));
        if (!alive.current || S.dialog) return;
        if (!environment?.available)
          return toast(environment?.error || "请在桌面版运行 Python");
        if (!sessionFor(id) && sessions.length >= maxSessions) {
          ui({ overlay: "kernels" });
          return toast("已有 " + maxSessions + " 个内核，请先结束一个再运行");
        }
        if (!trusted.current) {
          if (
            !(await ask(
              "允许此笔记本运行 Python？",
              null,
              "代码将以你的本机权限执行，可以读写文件和访问网络。请先检查代码，只运行可信内容。",
            ))
          )
            return;
          if (!alive.current) return;
          trusted.current = true;
        }
        if (!valid() || !keepSession(runtime, projectLink?.id)) return;
      }
      write("");
      for (const c of jobs) {
        if (!valid()) return;
        if (c.cell_type !== "code" || !c.source.trim()) continue;
        if (item(id).cells.find((t) => t.id === c.id)?.source !== c.source) {
          toast("单元内容已改变，已暂停运行");
          return;
        }
        runtime.running = c.id;
        notifySessions();
        const viewport = mode === "stay" ? scroll.current : null;
        const top = viewport?.scrollTop;
        const result = await call("run", {
          code: c.source,
          track: projectLink?.type === "research",
        });
        if (!valid()) return;
        track(trace, c.source, result);
        const live = item(id).cells.find((t) => t.id === c.id);
        runtime.loaded = true;
        if (!live || live.cell_type !== "code") return;
        edit(c.id, {
          outputs: result.outputs,
          elapsedMs: result.elapsedMs,
          execution_count: result.count,
          fold: false,
          stale: live.source !== c.source,
        });
        if (result.outputs.some((o) => o.output_type === "error")) {
          if (!canFollow()) return;
          select(c.id);
          requestAnimationFrame(() =>
            scroll.current
              ?.querySelector(".current .nbOut")
              ?.scrollIntoView({ block: "nearest" }),
          );
          return;
        }
        // Ctrl+Enter keeps this cell selected. In a short classroom pane
        // a successful result may otherwise appear entirely below the fold.
        // Scroll only this notebook, and only if the user stayed put.
        if (
          viewport &&
          result.outputs.length &&
          live.source === c.source &&
          canFollow()
        ) {
          requestAnimationFrame(() => {
            if (
              !canFollow() ||
              scroll.current !== viewport ||
              Math.abs(viewport.scrollTop - top) > 1 ||
              item(id)?.cells.find((cell) => cell.id === c.id)?.source !==
                c.source
            )
              return;
            const cell = viewport.querySelector(".nbCell.current");
            const out = cell?.querySelector(".nbOut");
            if (!out || cell.dataset.cellId !== c.id) return;
            const pane = viewport.getBoundingClientRect();
            const resultBox = out.getBoundingClientRect();
            if (
              cell.getBoundingClientRect().top >= pane.bottom ||
              resultBox.top <= pane.top
            )
              return;
            // For a tall table, keep its header and the start of the result
            // visible instead of jumping to the bottom of the output.
            const wanted = Math.min(
              resultBox.height,
              Math.max(60, pane.height - 48),
            );
            const delta = resultBox.top + wanted + 6 - pane.bottom;
            if (delta > 1) viewport.scrollTop += Math.ceil(delta);
          });
        }
      }
      if (isAll) {
        if (alive.current) {
          setCompleted(jobs.length);
          patch(id, { position: controls.current.selected });
        }
      } else if ((mode === "next" || mode === "insert") && canFollow()) {
        const arr = item(id).cells,
          next = arr[arr.findIndex((c) => c.id === key) + 1];
        if (mode === "insert" || !next) insert("code", key);
        else target(next);
      }
    } catch (e) {
      if (valid()) {
        releaseSession(id, { forget: false });
        toast((alive.current ? "" : book.name + " · ") + errorText(e));
      }
    } finally {
      if (valid()) {
        busy.current = false;
        if (runtime.running) {
          runtime.running = "";
          notifySessions();
          if (!alive.current && isAll) toast(book.name + " · 已结束运行");
        }
      }
    }
  }
  controls.current = {
    selected: sel,
    run,
    record,
    edit,
    write: (id) => target({ id }, true),
    select: (key) => {
      select(key);
      if (key !== focus.id && focus.id) focusOn({});
      if (key !== writing) write("");
    },
  };
  async function choose() {
    if (!window.desktop) return toast("请在桌面版选择本机解释器");
    if (
      sessions.length > 0 &&
      !(await ask(
        "切换 Python 环境？",
        null,
        "切换解释器会结束所有打开的 Python 内核，正在执行的代码会停止。已保存的代码和输出保留。",
      ))
    )
      return;
    try {
      const next = await call("choose");
      info(next);
      if (next.path !== python?.path) releaseAll();
    } catch (e) {
      toast(errorText(e));
    }
  }
  async function reset() {
    if (
      !session ||
      (await ask(
        "重启 Python 内核？",
        null,
        "当前变量会被清空，已有输出保留。",
      ))
    ) {
      await call("reset");
      releaseSession(id, { notify: false, forget: false });
      toast("已清空变量，运行时会启动新内核");
    }
  }
  function ai() {
    const err = current.outputs.some((o) => o.output_type === "error");
    show("ai", "", {
      stamp: Date.now(),
      draft: err
        ? "请解释报错的原因，并给出最小修改和验证方法。"
        : "请像助教一样解释这个单元，给我一道可自行练习的题。",
      context: current.source + "\n" + current.outputs.map(simple).join("\n"),
      refId: "",
    });
  }
  async function dataset() {
    if (!window.desktop) return toast("请在桌面版选择本地数据文件");
    try {
      const file = await call("dataFile");
      if (!file || !alive.current) return;
      const ext = file.path.split(".").at(-1).toLowerCase();
      const read =
        ext === "xlsx"
          ? "read_excel"
          : ext === "json"
            ? "read_json"
            : "read_csv";
      const sep = ext === "tsv" ? ", sep='\\t'" : "";
      insert(
        "code",
        sel,
        "# 文件路径会随笔记本一起导出，分享前请检查\nimport pandas as pd\ndf = pd." +
          read +
          "(" +
          JSON.stringify(file.path) +
          sep +
          ")\ndf.head()",
      );
    } catch (e) {
      toast(errorText(e));
    }
  }
  function note(split = false) {
    function reveal(sourceId) {
      openFile(sourceId);
      if (split) {
        windowPatch("notebook", { tile: "left", max: false });
        windowPatch("notes", { tile: "right", max: false });
      }
    }
    if (source?.type === "notes" && !trashed(source)) return reveal(source.id);
    const sourceId = add("notes", book.name + " · 课堂笔记", book.parent, {
      text:
        "# " +
        book.name +
        "\n\n## 实验记录\n\n" +
        (current.cell_type === "code"
          ? "```python\n" + current.source + "\n```"
          : current.source) +
        "\n\n## 结论与疑问\n",
    });
    patch(id, { sourceId });
    reveal(sourceId);
  }
  function record(c) {
    const output = outputText(c.outputs);
    if (!output) return toast("当前单元没有文本输出");
    const lecture = lessonPartner(source, "notebook");
    let file = source?.type === "notes" && !trashed(source) ? source.id : null;
    if (!file) {
      file = add("notes", book.name + " · 课堂笔记", book.parent, {
        text: "# " + book.name + "\n\n",
      });
      patch(id, { sourceId: file });
    }
    if (lecture) pairLesson(lecture, "notes");
    else {
      openFile(file);
      const right = S.wins.find((w) => w.id === "notebook")?.tile === "right";
      windowPatch("notebook", { max: false, tile: right ? "right" : "left" });
      windowPatch("notes", { max: false, tile: right ? "left" : "right" });
    }
    windowPatch("notes", {
      labRecord: { file, text: labRecord(c.source, output) },
    });
  }
  return (
    <div className="nbDesk" data-compact={compact || undefined}>
      <div className="nbTop">
        <button
          title="返回学习中心"
          onClick={() =>
            show("notebook", "", {
              section: returnSection ?? studyCourse(book.parent),
            })
          }
        >
          <ChevronLeft /> <span>学习中心</span>
        </button>
        <button
          className="nbName"
          title="重命名笔记本"
          onClick={async () => {
            const name = await ask("重命名笔记本", book.name);
            if (name) patch(id, { name });
          }}
        >
          <strong className="ell">{book.name}</strong>
        </button>
        <div className="flex" />
        {projectLink?.type === "research" && !trashed(projectLink) && (
          <>
            <RecordMetric
              trace={trace}
              key={projectLink.id}
              project={projectLink}
              book={book}
              current={current}
              output={outputText(current.outputs || [])}
            />
            <button
              className="metricProject"
              title="返回实验对比"
              onClick={() =>
                show("research", projectLink.id, { projectTab: "results" })
              }
            >
              课题
            </button>
          </>
        )}
        <NotebookFind
          cells={cells}
          onJump={(row) => {
            if (row.errorMatch && row.cell.fold)
              edit(row.cell.id, { fold: false });
            else patch(id, { position: row.cell.id });
            target(row.cell, false, row);
          }}
        />
        <button
          className="nbPython"
          title={
            (python?.path || python?.error || "") +
            "　·　选择本机 Python 解释器"
          }
          onClick={choose}
          disabled={!!running}
        >
          <i className={running ? "busy" : python?.available ? "ok" : ""} />
          {!python
            ? "查找 Python…"
            : python.available
              ? "Python " + python.version
              : "选择 Python"}
          <ChevronDown />
        </button>
        <button
          title="载入本机数据 · CSV、TSV、Excel 或 JSON"
          onClick={dataset}
          disabled={!!running}
        >
          <FileSpreadsheet />
        </button>
        <button title="导出 .ipynb" onClick={() => download(book)}>
          <Download />
        </button>
      </div>
      <div
        className="nbTools"
        role="group"
        aria-label="笔记本工具"
        onKeyDown={toolKeys}
      >
        <button
          className="nbRun"
          title={running ? "停止运行并清空变量" : "运行单元 (Shift + Enter)"}
          onClick={() => (running ? call("stop") : run(sel, "next"))}
        >
          {running ? (
            <Square fill="currentColor" />
          ) : (
            <Play fill="currentColor" />
          )}
          {running ? "停止" : "运行"}
        </button>
        <button
          disabled={!!running}
          title="全部运行"
          onClick={() => run(sel, "all")}
        >
          <FastForward />
          <span>全部运行</span>
        </button>
        <button
          disabled={!!running || !window.desktop}
          title="重启内核"
          onClick={reset}
        >
          <RotateCcw />
        </button>
        <i />
        <button
          title="插入代码单元"
          disabled={!!running}
          onClick={() => insert()}
        >
          <Plus />
          代码
        </button>
        <button
          aria-label="插入 Markdown 单元"
          title="插入 Markdown 单元"
          disabled={!!running}
          onClick={() => insert("markdown")}
        >
          <Plus />
          <span className="nbMdLabel">Markdown</span>
          <span className="nbMdShort" aria-hidden="true">
            MD
          </span>
        </button>
        <i />
        <button
          className="nbMoreTools"
          ref={arrangeButton}
          title="单元操作"
          aria-label="单元操作"
          aria-controls="notebook-cell-actions"
          aria-haspopup="dialog"
          aria-expanded={arrangeOpen}
          onClick={(e) => {
            if (arrangeOpen) setArrange(false);
            else if (e.detail) setArrange(true);
            else openActions();
          }}
        >
          <Ellipsis />
        </button>
        <div
          className="nbArrange"
          id="notebook-cell-actions"
          ref={arrangePanel}
          role={compact ? "dialog" : "group"}
          aria-label="单元编辑"
          onClick={(e) => {
            if (!arrangeOpen || !e.target.closest("button")) return;
            setArrange(false);
            if (!e.detail && !S.dialog)
              arrangeButton.current?.focus({ preventScroll: true });
          }}
        >
          <select
            title="单元类型"
            aria-label="单元类型"
            disabled={!!running}
            value={current.cell_type}
            onChange={(e) => {
              const kind = e.target.value;
              edit(sel, {
                cell_type: kind,
                outputs: [],
                execution_count: null,
                stale: false,
              });
              target(current, kind === "markdown");
            }}
          >
            <option value="code">代码</option>
            <option value="markdown">Markdown</option>
            <option value="raw">原始文本</option>
          </select>
          <button
            title="上移单元"
            disabled={!!running || !ix}
            onClick={() => move(-1)}
          >
            <ArrowUp />
          </button>
          <button
            title="下移单元"
            disabled={!!running || ix === cells.length - 1}
            onClick={() => move(1)}
          >
            <ArrowDown />
          </button>
          <button
            title="复制单元"
            disabled={!!running}
            onClick={() => insert(current.cell_type, sel, current.source)}
          >
            <Copy />
          </button>
          <button title="删除单元" disabled={!!running} onClick={erase}>
            <Trash2 />
          </button>
          {removed.length > 0 && (
            <button title="撤销删除" disabled={!!running} onClick={restore}>
              <Undo2 />
            </button>
          )}
          <button
            title="清除全部输出"
            disabled={!!running}
            onClick={async () => {
              if (await ask("清除全部输出？", null, "保留代码和当前变量。"))
                patch(id, {
                  cells: cells.map((c) => ({
                    ...c,
                    outputs: [],
                    stale: false,
                    execution_count: null,
                    elapsedMs: 0,
                  })),
                });
            }}
          >
            <Eraser />
          </button>
        </div>
        <div className="flex" />
        <button
          className="nbPair"
          title="与配套笔记并排"
          onClick={() => note(true)}
        >
          <Columns2 />
        </button>
        <button title="打开配套笔记" onClick={() => note()}>
          <FilePen />
          <span>笔记</span>
        </button>
        <button className="nbAi" title="用 AI 解释当前单元" onClick={ai}>
          <Sparkles />
          <span>解释</span>
        </button>
      </div>
      <div className="nbScroll" ref={scroll}>
        <div className="nbPage">
          {python?.error && (
            <button className="nbNotice" onClick={choose}>
              {python.error}
            </button>
          )}
          {cells.map((c, j) => (
            <Cell
              key={c.id}
              c={c}
              j={j}
              active={c.id === sel}
              busy={!!running}
              running={running === c.id}
              editing={writing === c.id}
              focus={focus.id === c.id && c.id === sel ? focus : null}
              controls={controls}
              dark={S.cfg.dark}
              watch={watch}
              long={cells.length > 36}
            />
          ))}
          <button
            className="nbMore"
            disabled={!!running}
            onClick={() => insert("code", cells.at(-1).id)}
          >
            <Plus />
            添加单元
          </button>
        </div>
      </div>
      <footer>
        <PythonStatus compact />
        <span role="status">
          {running ? "正在执行…" : session ? "内核空闲" : "变量未载入"}　·　
          {ix + 1} / {cells.length} 单元
          {!!completed && session && "　·　已运行 " + completed + " 个单元"}
        </span>
        <div className="flex" />
        <button
          className="linkBook line"
          title={
            projectLink ? "切换课题 · " + projectLink.name : "关联科研项目"
          }
          onClick={() => startShare("research")}
        >
          <Link2 size={13} />
          <span className="ell">{projectLink?.name || "关联课题"}</span>
        </button>
        <span>
          Shift + Enter 运行并前进　　Ctrl + Enter 仅运行　　Alt + Enter
          运行并插入
        </span>
      </footer>
    </div>
  );
}
