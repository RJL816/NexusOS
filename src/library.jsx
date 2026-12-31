import { DockPreferences } from "./Dock";
import { popup } from "./main";
import { NoteSources, DatePicker } from "./ShareSheet";
import { sourceInfo, openSource, taskLocation } from "./sourceLinks";
import {
  lazy,
  Suspense,
  memo,
  useMemo,
  useState,
  useEffect,
  useRef,
} from "react";
import { Pin, Tag, ListTree, ListChecks, Layers, Sigma } from "lucide-react";
import { Versions, useSaveVersion } from "./Versions";
import { useEditorPosition } from "./editorPosition";
import { HandoutLinks } from "./handout";
import { LectureLinks, pairLesson } from "./lecture";
import { cell } from "./notebookFormat";
import { makeBook } from "./learning";
import {
  NoteTemplates,
  NoteTags,
  NoteOutline,
  CardEditor,
  noteTags,
  scrollEditorTo,
  markMatch,
  notebookContent,
  lessonPartner,
  practiceSnippet,
} from "./noteTools";
import DOMPurify from "dompurify";
import { marked } from "marked";
import {
  S,
  taskVisible,
  overdue,
  reschedule,
  revealStep,
  clearWorkHistory,
  linkedStep,
  planStep,
  unscheduleUndo,
  list,
  live,
  create,
  show,
  item,
  openFile,
  add,
  update,
  ask,
  rename,
  patch,
  remove,
  purge,
  day,
  date,
  task,
  toggle,
  toast,
  config,
  windowPatch,
  content,
  names,
  uid,
} from "./model";
import {
  I,
  B,
  Icon,
  FIcon,
  Month,
  Todo,
  Empty,
  SelectDoc,
  toBoard,
  original,
  newDoc,
} from "./ui";
import { pick, download, blob, ingest, backup, restore } from "./storage";
import "./libraryUX.css";
import "./notesUX.css";

function trail(id) {
  const path = [];
  for (let node = item(id); node; node = item(node.parent)) path.unshift(node);
  return path;
}
const fullPath = (id) => ["桌面", ...trail(id).map((i) => i.name)].join(" / ");

function UndoStrip({ message, undo, dismiss }) {
  useEffect(() => {
    const timeout = setTimeout(dismiss, 6500);
    return () => clearTimeout(timeout);
  }, [message]);
  return (
    <div className="line undoStrip" role="status">
      <span className="flex ell" title={message}>
        {message}
      </span>
      <B n="Undo2" fn={undo}>
        撤销
      </B>
      <B n="X" t="收起" fn={dismiss} />
    </div>
  );
}

function MovePicker({ file, folders, cancel, onMove }) {
  const [q, set] = useState("");
  const choices = [{ id: "", name: "桌面" }, ...folders]
    .filter((f) => !trail(f.id).some((p) => p.id === file.id))
    .map((f) => ({ ...f, path: fullPath(f.id) }))
    .sort((a, b) => a.path.localeCompare(b.path, "zh-CN"));
  const matches = choices.filter((f) =>
    f.path.toLowerCase().includes(q.trim().toLowerCase()),
  );
  const select = async (f) => {
    if (choices.some((other) => other.id !== f.id && other.name === f.name)) {
      if (
        !(await ask(
          "确认移动「" + file.name + "」？",
          null,
          "目标位置　" + f.path,
        ))
      )
        return;
    }
    onMove(f.id);
  };
  return (
    <div
      className="moveShade"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) cancel();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancel();
      }}
    >
      <div
        className="folderPicker surface"
        role="dialog"
        aria-label="选择目标文件夹"
      >
        <div className="line">
          <strong className="ell flex">将「{file.name}」移动到</strong>
          <B n="X" t="取消移动" fn={cancel} />
        </div>
        <input
          autoFocus
          type="search"
          placeholder="搜索文件夹或路径"
          value={q}
          onChange={(e) => set(e.target.value)}
        />
        <div className="bar folderChoices">
          {matches.map((f) => (
            <button
              className="line"
              key={f.id}
              title={f.path}
              disabled={f.id === file.parent}
              onClick={() => select(f)}
            >
              <FIcon i={{ ...f, type: "folder" }} size={30} />
              <span className="flex">
                <b>{f.name}</b>
                <small>{f.path}</small>
              </span>
              {f.id === file.parent ? (
                <small>当前位置</small>
              ) : (
                <I n="ChevronRight" size={14} />
              )}
            </button>
          ))}
          {!matches.length && <p>未找到匹配的文件夹</p>}
        </div>
      </div>
    </div>
  );
}

// Keep long collections searchable without building thousands of rows on first open.
function ProgressiveList({ rows, children }) {
  const [limit, setLimit] = useState(80);
  const more = useRef(null);
  useEffect(() => {
    if (!more.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setLimit((n) => n + 80);
      },
      { root: more.current.parentElement, rootMargin: "300px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [limit, rows.length]);
  return (
    <>
      {rows.slice(0, limit).map(children)}
      {limit < rows.length && (
        <button
          className="moreRows"
          ref={more}
          onClick={() => setLimit((n) => n + 80)}
        >
          加载更多
        </button>
      )}
    </>
  );
}
export function Files({ w }) {
  const [q, set] = useState(""),
    [grid, view] = useState(!!S.cfg.fileGrid),
    [sort, order] = useState({ field: "updated", dir: -1 }),
    [undo, remember] = useState(null),
    [moving, move] = useState("");
  const id = w.file,
    bin = id === "bin",
    parent = item(id) ? id : "";
  useEffect(() => {
    set("");
    move("");
  }, [w.file]);
  const places = [
    ["", "House", "桌面"],
    ["all", "Files", "全部文件"],
    ["fav", "Star", "收藏"],
    ["bin", "Trash2", "回收站"],
  ];
  const nav = (v) => {
    show("files", v);
    set("");
    move("");
  };
  const folders = list("folder").sort((a, b) =>
    fullPath(a.id).localeCompare(fullPath(b.id), "zh-CN"),
  );
  const byColumn = (a, b) =>
    sort.field === "updated"
      ? a.updated - b.updated
      : (sort.field === "name" ? a.name : names[a.type]).localeCompare(
          sort.field === "name" ? b.name : names[b.type],
          "zh-CN",
          { numeric: true },
        );
  const term = q.trim().toLowerCase();
  const rows = (
    bin
      ? S.items.filter((i) => i.deleted)
      : live().filter(
          (i) => id === "all" || (id === "fav" ? i.star : i.parent === parent),
        )
  )
    .filter((i) => !term || content(i).toLowerCase().includes(term))
    .sort(
      (a, b) =>
        Number(b.type === "folder") - Number(a.type === "folder") ||
        sort.dir * byColumn(a, b),
    );
  const valid = (f) => {
    while (f) {
      if (f.id === moving) return false;
      f = item(f.parent);
    }
    return true;
  };
  const dest = (f) => {
    const src = item(moving);
    if (
      !src ||
      !valid(item(f)) ||
      (f && !list("folder").some((folder) => folder.id === f))
    )
      return move("");
    remember({
      id: src.id,
      from: src.parent,
      to: f,
      message: "已移至 " + fullPath(f),
    });
    patch(moving, { parent: f });
    move("");
    nav(f);
  };
  function rollback() {
    const { id, from, to } = undo;
    remember(null);
    if (
      !live().some((f) => f.id === id && f.parent === to) ||
      (from && !list("folder").some((f) => f.id === from)) ||
      trail(from).some((p) => p.id === id)
    )
      return toast("文件位置已更改，无法撤销");
    patch(id, { parent: from });
    nav(from);
  }
  const importFiles = (folder) =>
    pick((f) => ingest(f, parent), "", true, folder);
  return (
    <div
      className="split fileBrowser"
      onDrop={(e) => {
        e.stopPropagation();
        e.preventDefault();
        ingest(e.dataTransfer.files, parent).catch((e) => toast(e.message));
      }}
    >
      <aside className="side">
        {places.map(([k, n, t]) => (
          <B key={k} n={n} c={k === id ? "sel" : ""} fn={() => nav(k)}>
            {t}
          </B>
        ))}
        <h5>文件夹</h5>
        {folders.map((i) => (
          <B
            key={i.id}
            t={fullPath(i.id)}
            style={{
              paddingLeft: 12 + Math.min(3, trail(i.parent).length) * 14,
            }}
            c={i.id === id ? "sel" : ""}
            fn={() => nav(i.id)}
          >
            <FIcon i={i} size={20} />
            <span className="ell">{i.name}</span>
          </B>
        ))}
      </aside>
      <div className="col flex">
        <div className="filesTop bar">
          <B
            n="ArrowUp"
            t="上一级"
            disabled={!id}
            fn={() => nav(item(id)?.parent || "")}
          />
          <div className="filePath flex line" title={fullPath(parent)}>
            {parent && (
              <button className="ell" onClick={() => nav(item(id).parent)}>
                {item(item(id).parent)?.name || "桌面"}{" "}
                <I n="ChevronRight" size={13} />
              </button>
            )}
            <b className="ell">
              {item(id)?.name || places.find((p) => p[0] === id)?.[2]}
            </b>
          </div>
          <input
            className="find"
            placeholder="搜索当前位置"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
          <B
            t="切换视图"
            n={grid ? "List" : "LayoutGrid"}
            fn={() => {
              view(!grid);
              config({ fileGrid: !grid });
            }}
          />
        </div>
        <div className="filesActions bar">
          {bin ? (
            <B n="Trash2" fn={() => purge()}>
              清空回收站
            </B>
          ) : (
            <>
              <B n="FilePlus" fn={() => create("notes", parent)}>
                新建笔记
              </B>
              <B
                n="FolderPlus"
                fn={async () => {
                  const name = await ask("新建文件夹", "未命名文件夹");
                  if (name) add("folder", name, parent);
                }}
              >
                文件夹
              </B>
              <div className="flex" />
              <B n="FolderInput" fn={() => importFiles(true)}>
                导入目录
              </B>
              <B c="primary" n="Upload" fn={() => importFiles(false)}>
                导入文件
              </B>
            </>
          )}
        </div>
        {!grid && (
          <div className="fileHead">
            {[
              ["name", "名称"],
              ["updated", "修改日期"],
              ["type", "种类"],
            ].map(([field, label]) => (
              <button
                key={field}
                onClick={() =>
                  order({
                    field,
                    dir:
                      sort.field === field
                        ? -sort.dir
                        : field === "updated"
                          ? -1
                          : 1,
                  })
                }
              >
                {label}
                {sort.field === field && (
                  <I
                    n="ArrowUp"
                    size={12}
                    style={{ transform: sort.dir < 0 ? "rotate(180deg)" : "" }}
                  />
                )}
              </button>
            ))}
          </div>
        )}
        <div className={"flex scroll " + (grid ? "gridFiles" : "listFiles")}>
          <ProgressiveList
            rows={rows}
            key={JSON.stringify([id, q, grid, sort])}
          >
            {(i) => (
              <div
                className="fileRow"
                key={i.id}
                onKeyDown={(e) => {
                  if (
                    !bin &&
                    e.key === " " &&
                    e.target.classList.contains("flex")
                  ) {
                    e.preventDefault();
                    ui({
                      target: i.id,
                      overlay: "peek",
                      peekOrder: rows.map((f) => f.id),
                      peekSearch: null,
                      fromFiles: true,
                    });
                  }
                }}
              >
                <button
                  disabled={bin}
                  className="line flex"
                  title={fullPath(i.id)}
                  data-file={i.id}
                  draggable={!bin}
                  onDragStart={(e) => {
                    if (bin) return e.preventDefault();
                    e.dataTransfer.setData("application/x-nexus", i.id);
                    e.dataTransfer.effectAllowed = "all";
                  }}
                  onContextMenu={(e) => {
                    if (bin) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.focus();
                    popup("file", e, false, i.id);
                  }}
                  onClick={() => openFile(i.id)}
                >
                  <FIcon i={i} size={grid ? 56 : 31} />
                  <span className="ell">
                    {i.name}
                    {["all", "fav"].includes(id) && !grid && (
                      <small className="ell where">{fullPath(i.parent)}</small>
                    )}
                  </span>
                </button>
                {grid ? (
                  <small>
                    {names[i.type]}　{date(i.updated)}
                  </small>
                ) : (
                  <>
                    <small className="modified">
                      {date(i.updated)}
                      {"\u2002"}
                      {new Date(i.updated).toTimeString().slice(0, 5)}
                    </small>
                    <small className="kind">{names[i.type]}</small>
                  </>
                )}
                <div className="line actions">
                  {bin ? (
                    <>
                      <B
                        n="Undo2"
                        t="恢复"
                        fn={() =>
                          patch(i.id, {
                            deleted: false,
                            parent: live().some((f) => f.id === i.parent)
                              ? i.parent
                              : "",
                          })
                        }
                      />
                      <B n="Trash2" t="永久删除" fn={() => purge(i)} />
                    </>
                  ) : (
                    <>
                      <B
                        n="Star"
                        c={i.star ? "star" : ""}
                        t="收藏"
                        fn={() => patch(i.id, { star: !i.star })}
                      />
                      <B n="Pencil" t="重命名" fn={() => rename(i)} />
                      <B n="FolderInput" t="移动" fn={() => move(i.id)} />
                      {i.type !== "folder" && (
                        <B n="Download" t="导出" fn={() => download(i)} />
                      )}
                      <B n="Trash2" t="移到回收站" fn={() => remove(i)} />
                    </>
                  )}
                </div>
              </div>
            )}
          </ProgressiveList>
          {!rows.length && (
            <Empty id={bin ? "bin" : "folder"}>
              {q ? "没有匹配的文件" : bin ? "回收站为空" : "这里还没有文件"}
            </Empty>
          )}
        </div>
        {undo ? (
          <UndoStrip
            message={undo.message}
            undo={rollback}
            dismiss={() => remember(null)}
          />
        ) : (
          <small className="foot">{rows.length} 个项目　·　保存在本机</small>
        )}
      </div>
      {item(moving) && (
        <MovePicker
          file={item(moving)}
          folders={folders}
          cancel={() => move("")}
          onMove={dest}
        />
      )}
    </div>
  );
}
const MathMarkdown = lazy(() => import("./mathMarkdown"));
export const Markdown = memo(function Markdown({
  text,
  notes = false,
  math = false,
}) {
  const policy = {
    ALLOWED_TAGS: [
      "p",
      "b",
      "i",
      "u",
      "em",
      "strong",
      "ul",
      "ol",
      "li",
      "hr",
      "pre",
      "code",
      "blockquote",
      "h1",
      "h2",
      "h3",
      "h4",
      "br",
      "del",
      "table",
      "tr",
      "td",
      "th",
      "tbody",
      "thead",
      ...(notes || math ? ["h5", "h6", "sup", "sub", "mark"] : []),
    ],
    ALLOWED_ATTR: [],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  };
  if (math && text?.includes("$")) {
    return (
      <Suspense fallback={<Markdown text={text} notes={notes} />}>
        <MathMarkdown text={text} notes={notes} policy={policy} />
      </Suspense>
    );
  }
  const renderer = new marked.Renderer();
  if (notes || math)
    renderer.checkbox = ({ checked }) => (checked ? "☑ " : "☐ ");
  return (
    <div
      className="markdown"
      dangerouslySetInnerHTML={{
        __html: DOMPurify.sanitize(
          marked.parse(text || "", { renderer, breaks: notes }),
          policy,
        ),
      }}
    />
  );
});
export function Notes({ i, w }) {
  const [q, set] = useState(""),
    [mode, change] = useState(i?.id === "hello" ? 1 : 0),
    [formatOpen, toggleFormat] = useState(false),
    [width, measure] = useState(w.w),
    [drawer, open] = useState(false),
    [collapsed, collapse] = useState(false),
    [panel, pop] = useState(""),
    [selection, select] = useState(""),
    [term, find] = useState(null),
    [match, choose] = useState(-1),
    findBox = useRef(),
    scrollRatio = useRef(0),
    ref = useRef(),
    root = useRef(),
    read = useRef(),
    searchBox = useRef();
  const narrow = width < 760,
    compact = width < 600;
  const view = compact && mode === 2 ? 0 : mode;
  useEditorPosition(ref, i?.id, "notes", view !== 1);
  useSaveVersion(i, "text", i?.text);
  const search = q.trim().toLowerCase();
  const matches = useMemo(() => {
    if (!term || !i) return [];
    const source = i.text.replace(/\r\n?/g, "\n");
    const pattern = new RegExp(RegExp.escape(term), "giu");
    return Array.from(source.matchAll(pattern), (m) => m.index);
  }, [term, i?.text]);
  function findHere() {
    close();
    toggleFormat(false);
    open(false);
    const seed =
      selection && selection.length <= 80 && !selection.includes("\n");
    find(seed ? selection : term || "");
    choose(-1);
    if (view === 1) switchView(0);
    requestAnimationFrame(() => {
      findBox.current?.focus();
      findBox.current?.select();
    });
  }
  function finishFind() {
    find(null);
    ref.current?.focus({ preventScroll: true });
  }
  function stepMatch(step) {
    if (!matches.length) return;
    const n = matches.length;
    const next = ((match < 0 ? (step > 0 ? -1 : 0) : match) + step + n) % n;
    choose(next);
    const start = matches[next];
    ref.current.setSelectionRange(start, start + term.length);
    select(ref.current.value.slice(start, start + term.length));
    findBox.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    const editor = ref.current;
    const start = matches[match];
    if (!editor || start == null || view === 1) return;
    const observer = new ResizeObserver(() =>
      markMatch(editor, start, start + term.length),
    );
    observer.observe(editor);
    return () => {
      observer.disconnect();
      editor.style.removeProperty("--find-mark");
    };
  }, [matches, match, view, i?.id]);
  const notes = useMemo(
    () =>
      list("notes")
        .filter((note) => {
          if (!search) return true;
          const tags = noteTags(note).join(" ").toLowerCase();
          if (search.startsWith("#"))
            return !!tags && tags.includes(search.slice(1));
          return (
            tags.includes(search) ||
            content(note).toLowerCase().includes(search) ||
            item(note.parent)?.name.toLowerCase().includes(search)
          );
        })
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned)),
    [S.items, search],
  );
  const tags = noteTags(i);
  const parent = item(i?.parent);
  const close = () => pop("");
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width) measure(entry.contentRect.width);
    });
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    open(false);
    close();
    find(null);
    scrollRatio.current = 0;
    change(i?.id === "hello" ? 1 : 0);
  }, [i?.id]);
  useEffect(() => {
    select("");
  }, [view, i?.id]);
  useEffect(() => {
    const dest = w.locateNote;
    if (!dest) return;
    if (dest.file !== i?.id) {
      windowPatch("notes", { locateNote: null });
      return;
    }
    if (view === 1) {
      change(0);
      return;
    }
    const editor = ref.current;
    if (!editor) return;
    windowPatch("notes", { locateNote: null });
    const at = Math.min(editor.value.length, dest.offset),
      end = Math.max(at, Math.min(editor.value.length, dest.end));
    find(null);
    editor.focus({ preventScroll: true });
    scrollEditorTo(editor, at);
    editor.setSelectionRange(at, end);
    editor.scrollTop -= editor.clientHeight * 0.32;
    select(editor.value.slice(at, end));
  }, [w.locateNote, view, i?.id]);
  useEffect(() => {
    const quote = w.reviewQuote;
    if (!quote) return;
    windowPatch("notes", { reviewQuote: null });
    const el = ref.current;
    if (!el || view === 1 || i?.id !== quote.file || !quote.text) return;
    const at = el.value.indexOf(quote.text);
    if (at < 0 || at !== el.value.lastIndexOf(quote.text)) return;
    find(null);
    scrollEditorTo(el, at);
    el.scrollTop -= el.clientHeight * 0.32;
    el.setSelectionRange(at, at + quote.text.length);
    select(quote.text);
  }, [w.reviewQuote]);
  useEffect(() => {
    const record = w.labRecord;
    if (!record) return;
    const editor = ref.current;
    if (!editor || record.file !== i?.id) {
      windowPatch("notes", { labRecord: null });
      return;
    }
    if (view === 1) {
      change(0);
      return;
    }
    // Always append, even if the student had a selection when switching
    // windows. One native undo removes the record, keeping earlier edits.
    windowPatch("notes", { labRecord: null });
    close();
    open(false);
    find(null);
    select("");
    // Outside React's commit phase, each native input event reaches the
    // controlled textarea before it is reconciled with the stored value.
    queueMicrotask(() => {
      if (
        !editor.isConnected ||
        editor.hidden ||
        editor.dataset.note !== record.file
      )
        return;
      const before = editor.value;
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(before.length, before.length);
      if (before.trimEnd().endsWith(record.text.trimEnd())) {
        editor.scrollTop = editor.scrollHeight;
        toast("这条实验记录已在笔记末尾");
        return;
      }
      const gap =
        !before || before.endsWith("\n\n")
          ? ""
          : before.endsWith("\n")
            ? "\n"
            : "\n\n";
      if (!document.execCommand("insertText", false, gap + record.text)) {
        toast("摘录未成功，请复制输出后手动粘贴");
        return;
      }
      editor.scrollTop = editor.scrollHeight;
      toast("已摘录到笔记末尾 · Ctrl + Z 撤销");
    });
  }, [w.labRecord, view, i?.id]);
  useEffect(() => {
    if (!narrow) open(false);
  }, [narrow]);
  function switchView(next) {
    if (view === next) return;
    const old = view === 1 ? read.current : ref.current;
    const ratio =
      old?.scrollTop / Math.max(1, old?.scrollHeight - old?.clientHeight);
    scrollRatio.current = ratio || 0;
    if (next === 1) {
      find(null);
      toggleFormat(false);
    }
    change(next);
    const id = i.id;
    requestAnimationFrame(() => {
      const pane = next === 1 ? read.current : ref.current;
      if (!pane || pane.dataset.note !== id) return;
      if (next !== 1) pane.focus({ preventScroll: true });
      pane.scrollTop =
        scrollRatio.current * (pane.scrollHeight - pane.clientHeight);
      if (next === 2) sync();
    });
  }
  function sync() {
    const from = ref.current,
      to = read.current;
    if (!from || !to || view !== 2) return;
    to.scrollTop =
      (from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight)) *
      (to.scrollHeight - to.clientHeight);
  }
  useEffect(() => {
    if (view === 2) sync();
  }, [view, width]);
  function format(a, b = "", prefix = false) {
    const el = ref.current,
      start = el.selectionStart,
      end = el.selectionEnd;
    const at = prefix ? el.value.slice(0, start).lastIndexOf("\n") + 1 : start;
    const selected = el.value.slice(at, end);
    const next = prefix
      ? selected.replace(/^(?!$)/gm, a) || a
      : a + selected + b;
    el.focus();
    el.setSelectionRange(at, end);
    // Native editing keeps toolbar changes in the same undo history as typing.
    if (!document.execCommand("insertText", false, next)) {
      el.setRangeText(next, at, end, "end");
      patch(i.id, { text: el.value });
    }
    if (start === end) el.setSelectionRange(start + a.length, start + a.length);
    select("");
  }
  function newNote(template) {
    set("");
    close();
    if (template)
      openFile(add("notes", template.name, i?.parent, { text: template.text }));
    else create("notes", i?.parent);
  }
  function filter(value) {
    set(value);
    collapse(false);
    open(narrow);
    requestAnimationFrame(() => searchBox.current?.focus());
  }
  function jump(offset, index) {
    close();
    select("");
    if (view !== 1) scrollEditorTo(ref.current, offset);
    else {
      const container = read.current;
      const heading = container.querySelectorAll(
        ".markdown > :is(h1,h2,h3,h4,h5,h6)",
      )[index];
      if (heading)
        container.scrollTop +=
          heading.getBoundingClientRect().top -
          container.getBoundingClientRect().top -
          12;
    }
  }
  function chooseText() {
    const range = window.getSelection();
    select(
      range?.toString().trim() &&
        read.current?.contains(range.anchorNode) &&
        read.current?.contains(range.focusNode)
        ? range.toString()
        : "",
    );
  }
  function explain() {
    close();
    show("ai", "", {
      refId: selection ? "" : i.id,
      context: selection || "",
      draft: "请用通俗的语言解释这段笔记，举一个具体例子，再给出一道自测题。",
      stamp: Date.now(),
    });
  }
  function toBook(markdownOnly = false) {
    close();
    const source = selection || i.text;
    makeBook({
      sourceId: i.id,
      name: i.name + " · 练习",
      ...(markdownOnly
        ? { markdown: source, code: "" }
        : notebookContent(source, !!selection)),
    });
  }
  function practice() {
    const code = practiceSnippet(selection, ref.current);
    if (!code.trim()) {
      toast("请选中代码，或将光标放在 Python 代码块中");
      return;
    }
    close();
    const lecture = lessonPartner(i, "notes");
    const openBook = item(S.wins.find((w) => w.id === "notebook")?.file);
    const books = list("notebook").filter((b) => b.sourceId === i.id);
    const book = books.includes(openBook) ? openBook : books[0];
    let row = book?.cells.findLast(
      (c) => c.cell_type === "code" && c.source.trimEnd() === code.trimEnd(),
    );
    let bookId = book?.id;
    if (book) {
      if (!row) {
        const cells = book.cells.slice();
        const blank = cells.at(-1);
        if (
          blank.cell_type === "code" &&
          !blank.source &&
          !blank.outputs.length &&
          blank.execution_count === null
        ) {
          row = { ...blank, source: code };
          cells[cells.length - 1] = row;
        } else {
          row = cell(code);
          cells.push(row);
        }
        patch(book.id, { cells, position: row.id });
      } else patch(book.id, { position: row.id });
      openFile(book.id);
    } else {
      row = cell(code);
      bookId = makeBook({
        name: i.name + " · 练习",
        sourceId: i.id,
        cells: [row],
      });
    }
    if (lecture) pairLesson(lecture, "notebook");
    else {
      const right = w.tile !== "left";
      windowPatch("notes", { max: false, tile: right ? "right" : "left" });
      windowPatch("notebook", { max: false, tile: right ? "left" : "right" });
    }
    windowPatch("notebook", { practiceCell: { file: bookId, id: row.id } });
  }
  const card = () => pop("card");
  const canStudy = !!(selection || i?.text)?.trim();
  return (
    <div
      className={
        "split notebook courseNotes " +
        (formatOpen ? "toolsShown " : "") +
        (narrow ? "narrow " : "") +
        ((narrow ? !drawer : collapsed) && i ? "folded" : "")
      }
      ref={root}
      onPointerDown={(e) => {
        if (
          !e.target.closest(
            ".noteFoot, .noteLearn, .notePopover, .noteShade, .noteBody, .format, .noteCompactFormat",
          )
        )
          select("");
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          if (panel) close();
          else if (term !== null) finishFind();
          else open(false);
        }
        if (term !== null && e.key === "F3") {
          e.preventDefault();
          stepMatch(e.shiftKey ? -1 : 1);
          return;
        }
        if (panel || !(e.ctrlKey || e.metaKey)) return;
        const key = e.key.toLowerCase();
        if (
          e.target === ref.current &&
          key === "enter" &&
          !e.shiftKey &&
          !e.altKey
        ) {
          e.preventDefault();
          if (!e.repeat) practice();
        } else if (key === "f") {
          e.preventDefault();
          if (i && !e.shiftKey && e.target !== searchBox.current)
            return findHere();
          find(null);
          filter(q);
          requestAnimationFrame(() => searchBox.current?.select());
        } else if (e.target === ref.current && ["b", "i"].includes(key)) {
          e.preventDefault();
          const wrap = key === "b" ? "**" : "*";
          format(wrap, wrap);
        }
      }}
    >
      {narrow && drawer && i && (
        <button
          aria-label="收起列表"
          className="noteBackdrop"
          onClick={() => open(false)}
        />
      )}
      <aside className="side wide">
        <div className="line noteCreate">
          <B c="flex" n="NotebookPen" fn={() => newNote()}>
            新建笔记
          </B>
          <B
            n="ChevronDown"
            t="笔记模板"
            aria-expanded={panel === "templates"}
            fn={() => pop("templates")}
          />
        </div>
        <div className="line noteSearch">
          <I n="Search" size={15} />
          <input
            ref={searchBox}
            value={q}
            placeholder="搜索笔记"
            aria-label="搜索笔记"
            title="搜索全部笔记 · Ctrl + Shift + F"
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (
                !e.nativeEvent.isComposing &&
                e.key === "Enter" &&
                notes.length
              ) {
                e.preventDefault();
                openFile(notes[0].id);
                open(false);
              }
            }}
          />
          {q && <B n="X" t="清空搜索" fn={() => filter("")} />}
        </div>
        <div className="line noteGroup">
          <span className="flex">{search ? "搜索结果" : "全部笔记"}</span>
          <span>{notes.length}</span>
        </div>
        <ProgressiveList rows={notes} key={q}>
          {(f) => (
            <button
              className={"record " + (i === f ? "sel" : "")}
              key={f.id}
              title={f.name}
              onClick={() => {
                openFile(f.id);
                open(false);
              }}
            >
              <b className="ell">
                {f.pinned && <Pin size={13} fill="currentColor" />}{" "}
                {f.name || "未命名笔记"}
              </b>
              <small className="ell">
                {f.text
                  ?.slice(0, 130)
                  .replace(/^[#>\s]+/, "")
                  .replace(/\s+/g, " ") || "空白笔记"}
              </small>
              <small className="ell line noteStamp">
                {date(f.updated)}
                <span className="ell">
                  {[item(f.parent)?.name, ...noteTags(f).map((t) => "#" + t)]
                    .filter(Boolean)
                    .join("  ")}
                </span>
              </small>
            </button>
          )}
        </ProgressiveList>
        {!notes.length && q && <small>没有匹配的笔记</small>}
      </aside>
      {i ? (
        <div className="col flex notePage">
          <div className="bar noteBar">
            <B
              n="PanelLeft"
              t="笔记列表"
              aria-expanded={narrow ? drawer : !collapsed}
              fn={() => (narrow ? open(!drawer) : collapse(!collapsed))}
            />
            <div className="line noteModes">
              {(compact ? ["编辑", "阅读"] : ["编辑", "阅读", "分栏"]).map(
                (t, k) => (
                  <B
                    key={k}
                    c={view === k ? "sel" : ""}
                    aria-pressed={view === k}
                    fn={() => switchView(k)}
                  >
                    {t}
                  </B>
                ),
              )}
            </div>
            <div className="flex" />
            <B
              c="noteCompactFormat"
              t="格式与标签"
              aria-expanded={formatOpen}
              fn={() => {
                if (view === 1) switchView(0);
                if (term !== null) find(null);
                toggleFormat((v) => !v);
              }}
            >
              Aa
            </B>
            <B
              t="笔记大纲"
              aria-expanded={panel === "outline"}
              fn={() => pop("outline")}
            >
              <ListTree size={17} />
            </B>
            <B
              c="noteBoard"
              n="Shapes"
              t="发送到画布"
              fn={() => toBoard(i, i.name + "\n" + i.text)}
            />
            <B
              c="noteLearn"
              t="学习工具"
              n="GraduationCap"
              aria-expanded={panel === "learn"}
              fn={() => pop("learn")}
            >
              {!compact && (
                <>
                  学习
                  <I n="ChevronDown" size={13} />
                </>
              )}
            </B>
            <B
              n="Ellipsis"
              t="更多笔记操作"
              aria-expanded={panel === "more"}
              fn={() => pop("more")}
            />
          </div>
          <div className="noteContext">
            <div className="line noteHeading">
              <input
                key={i.id}
                className="docTitle flex"
                title={i.name}
                value={i.name}
                aria-label="笔记标题"
                onChange={(e) => patch(i.id, { name: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing)
                    view === 1 ? switchView(0) : ref.current?.focus();
                }}
                onBlur={() => {
                  if (!i.name.trim()) patch(i.id, { name: "未命名笔记" });
                }}
              />
              <B t="编辑标签" fn={() => pop("tags")}>
                <Tag size={16} />
              </B>
              <B
                t={i.pinned ? "取消置顶" : "置顶笔记"}
                aria-pressed={!!i.pinned}
                fn={() => patch(i.id, { pinned: !i.pinned })}
              >
                <Pin size={16} fill={i.pinned ? "currentColor" : "none"} />
              </B>
            </div>
            <NoteSources key={i.id} doc={i} />
            {(parent || tags.length > 0) && (
              <div className="line noteTags">
                {parent && (
                  <B
                    n="Folder"
                    t={"打开目录 " + parent.name}
                    fn={() =>
                      parent.course
                        ? show("notebook", "", { section: parent.id })
                        : openFile(parent.id)
                    }
                  >
                    <span className="ell">{parent.name}</span>
                  </B>
                )}
                {tags.map((tag, index) => (
                  <B key={index} fn={() => filter("#" + tag)}>
                    <span className="ell">#{tag}</span>
                  </B>
                ))}
              </div>
            )}
            {i.handoutId && <HandoutLinks note={i} />}
            {i.lectureId && <LectureLinks note={i} />}
          </div>
          {view !== 1 && (
            <div className="line format">
              {[
                ["Heading2", "二级标题", "## ", "", true],
                ["Bold", "粗体 · Ctrl+B", "**", "**"],
                ["Italic", "斜体 · Ctrl+I", "*", "*"],
                ["List", "项目列表", "- ", "", true],
                ["ListChecks", "待办清单", "- [ ] ", "", true],
                ["Quote", "引用", "> ", "", true],
                ["CodeXml", "行内代码", "\x60", "\x60"],
              ].map(([n, title, a, b, prefix]) => (
                <B
                  key={n}
                  n={n === "ListChecks" ? null : n}
                  t={title}
                  fn={() => format(a, b, prefix)}
                >
                  {n === "ListChecks" && <ListChecks size={17} />}
                </B>
              ))}
              <B
                t="插入公式 · 行内 $…$，独立行 $$…$$"
                fn={() => format("$", "$")}
              >
                <Sigma size={17} />
              </B>
              <div className="flex" />
              <B
                c="insertPython"
                n="Braces"
                t="插入 Python 代码块"
                fn={() => format("\n~~~python\n", "\n~~~\n")}
              >
                {!compact && "Python"}
              </B>
            </div>
          )}
          {term !== null && (
            <div className="line noteFind">
              <I n="Search" size={15} />
              <input
                ref={findBox}
                value={term}
                aria-label="查找本篇"
                placeholder="查找本篇笔记"
                onChange={(e) => {
                  find(e.target.value);
                  choose(-1);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    stepMatch(e.shiftKey ? -1 : 1);
                  }
                }}
              />
              <small aria-live="polite">
                {term
                  ? matches.length
                    ? match < 0
                      ? matches.length + " 处"
                      : match + 1 + " / " + matches.length
                    : "无匹配"
                  : ""}
              </small>
              <B
                n="ChevronLeft"
                t="上一处 · Shift + F3"
                disabled={!matches.length}
                fn={() => stepMatch(-1)}
              />
              <B
                n="ChevronRight"
                t="下一处 · F3"
                disabled={!matches.length}
                fn={() => stepMatch(1)}
              />
              <B n="X" t="关闭查找 · Esc" fn={finishFind} />
            </div>
          )}
          <div className="split flex noteBody">
            <textarea
              key={i.id}
              data-note={i.id}
              ref={ref}
              className="flex write"
              hidden={view === 1}
              autoFocus={view !== 1}
              aria-label="笔记正文"
              placeholder="开始写作，支持 Markdown…"
              value={i.text}
              onScroll={sync}
              onSelect={({ currentTarget: el }) => {
                const text = el.value.slice(el.selectionStart, el.selectionEnd);
                select(text.trim() ? text : "");
              }}
              onChange={(e) => {
                select("");
                choose(-1);
                patch(i.id, { text: e.target.value });
              }}
            />
            {view !== 0 && (
              <div
                key={i.id + "-read"}
                data-note={i.id}
                ref={read}
                tabIndex={-1}
                className="flex scroll read"
                onMouseUp={chooseText}
                onKeyUp={chooseText}
              >
                <Markdown text={i.text} notes math />
                {!i.text.trim() && (
                  <B n="Pencil" fn={() => switchView(0)}>
                    开始写作
                  </B>
                )}
              </div>
            )}
          </div>
          <div
            className="foot noteFoot"
            onMouseDown={(e) => e.preventDefault()}
          >
            {selection ? (
              <>
                {!compact && (
                  <span className="ell">
                    已选 {selection.trim().length} 字符
                  </span>
                )}
                <B t="生成复习卡" fn={card}>
                  <Layers size={15} />
                  复习卡
                </B>
                <B
                  c="notePractice"
                  n="CodeXml"
                  t="选区作为 Python 代码"
                  fn={practice}
                >
                  送到练习
                </B>
                <B n="Sparkles" t="解释选中内容" fn={explain}>
                  AI 解释
                </B>
              </>
            ) : (
              <>
                <span>{i.text.length} 字符</span>
                {!compact && (
                  <span>
                    {/(?:~~~|```)(?:py|python|python3)\b/i.test(i.text)
                      ? "代码块内 Ctrl + Enter 送到练习"
                      : "选中文字可制作复习卡"}
                  </span>
                )}
                <span className="line">
                  <I n="CheckCheck" size={14} />
                  本地自动保存
                </span>
              </>
            )}
          </div>
        </div>
      ) : (
        <Empty id="notes">创建第一篇笔记</Empty>
      )}
      {panel && (
        <>
          <button
            className="noteShade"
            aria-label="关闭笔记面板"
            onClick={close}
          />
          <div
            role="dialog"
            className={"notePopover note-" + panel}
            key={panel}
          >
            {panel === "templates" && (
              <NoteTemplates parent={i?.parent} create={newNote} />
            )}
            {panel === "outline" && i && (
              <NoteOutline text={i.text} jump={jump} />
            )}
            {panel === "tags" && i && <NoteTags note={i} close={close} />}
            {panel === "card" && i && (
              <CardEditor
                note={i}
                excerpt={selection || i.text}
                close={close}
              />
            )}
            {panel === "learn" && i && (
              <>
                <b>{selection ? "选中内容" : "学习工具"}</b>
                <B disabled={!canStudy} fn={card}>
                  <Layers size={16} />
                  生成复习卡
                </B>
                <B disabled={!canStudy} n="CodeXml" fn={practice}>
                  {selection ? "选区作为 Python 代码" : "当前代码块送到练习"}
                </B>
                <B disabled={!canStudy} n="BookOpen" fn={() => toBook()}>
                  {selection ? "选区新建笔记本" : "转为 Python 笔记本"}
                </B>
                <B disabled={!canStudy} n="BookOpen" fn={() => toBook(true)}>
                  作为笔记本讲义
                </B>
                <B disabled={!canStudy} n="Sparkles" fn={explain}>
                  {selection ? "解释选中内容" : "询问 AI"}
                </B>
                <hr />
                <B n="FilePlus" fn={() => pop("templates")}>
                  从模板新建笔记
                </B>
              </>
            )}
            {panel === "more" && i && (
              <>
                <Versions
                  doc={i}
                  field="text"
                  value={i.text}
                  onRestored={close}
                />
                <B
                  c="noteBoardCompact"
                  n="Shapes"
                  fn={() => {
                    close();
                    toBoard(i, i.name + "\n" + i.text);
                  }}
                >
                  发送到画布
                </B>
                <B n="Search" t="查找本篇 · Ctrl + F" fn={findHere}>
                  查找本篇
                </B>
                <B
                  n="Pencil"
                  t="重命名"
                  fn={() => {
                    close();
                    rename(i);
                  }}
                >
                  重命名
                </B>
                <B
                  n="Download"
                  t="导出"
                  fn={() => {
                    close();
                    download(i);
                  }}
                >
                  导出
                </B>
                <B
                  n="Search"
                  fn={() => {
                    close();
                    filter("");
                  }}
                >
                  搜索笔记
                </B>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
function TaskSource({ loc }) {
  const source = sourceInfo(loc);
  return source ? (
    <button
      className="sourceTask"
      title={"打开来源 · " + source.title}
      onClick={() => openSource(loc)}
    >
      <I n="ArrowUpRight" size={14} />
      <span className="ell">{source.title + " · " + source.detail}</span>
    </button>
  ) : (
    <small>来源已移除</small>
  );
}
function ChangeDate({ task, onSave, onClose }) {
  const ref = useRef(null),
    [next, pick] = useState(task.date);
  useEffect(() => {
    const sheet = ref.current;
    sheet.showModal();
    return () => sheet.close();
  }, []);
  return (
    <dialog
      className="dateSheet surface"
      ref={ref}
      aria-label="更改待办日期"
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (next && next !== task.date) onSave(next);
        }}
      >
        <h3>更改日期</h3>
        <p>{task.name}</p>
        <DatePicker value={next} onDate={pick} />
        <div className="line dateActions">
          <button type="button" className="btn" onClick={onClose}>
            取消
          </button>
          <button
            type="submit"
            className="btn primary"
            disabled={!next || next === task.date}
          >
            保存
          </button>
        </div>
      </form>
    </dialog>
  );
}
export function Tasks({ w }) {
  const d = w.date || day(),
    dt = new Date(d + "T12:00"),
    now = new Date(),
    offset =
      (dt.getFullYear() - now.getFullYear()) * 12 +
      dt.getMonth() -
      now.getMonth(),
    [value, edit] = useState(""),
    [moving, move] = useState(null),
    late = overdue(),
    [undo, remember] = useState(null);
  const select = (date) => windowPatch(w.id, { date });
  function month(delta) {
    const start = new Date(now.getFullYear(), now.getMonth() + delta, 1, 12);
    const end = new Date(
      start.getFullYear(),
      start.getMonth() + 1,
      0,
    ).getDate();
    start.setDate(Math.min(dt.getDate(), end));
    select(day(start));
  }
  const todos = S.tasks.filter((t) => t.date === d && taskVisible(t));
  const done = todos.filter((t) => t.done).length;
  function del(t) {
    remember({ task: t, index: S.tasks.indexOf(t) });
    update({ tasks: S.tasks.filter((other) => other.id !== t.id) });
  }
  function moveTo(next) {
    if (reschedule(moving, next)) {
      remember({ task: moving, movedTo: next });
      select(next);
    }
    move(null);
  }
  function rollback() {
    const restored = undo.movedTo
      ? reschedule({ ...undo.task, date: undo.movedTo }, undo.task.date)
      : unscheduleUndo(undo.task, undo.index);
    if (restored) select(undo.task.date);
    remember(null);
  }
  async function revise(t) {
    const step = linkedStep(t);
    const name = await ask("编辑任务", step?.step.name || t.name);
    if (step && name) return planStep(step.project, step.step, { name });
    if (name)
      update({
        tasks: S.tasks.map((task) =>
          task.id === t.id
            ? {
                ...task,
                name,
                ...(task.source?.byTitle
                  ? { source: { ...task.source, byTitle: false } }
                  : {}),
              }
            : task,
        ),
      });
  }
  return (
    <div className="split schedule">
      <aside className="side">
        <Month v={d} on={select} offset={offset} setOffset={month} />
        <h5>待办日期</h5>
        {[
          ...new Set(
            S.tasks.filter((t) => !t.done && taskVisible(t)).map((t) => t.date),
          ),
        ]
          .sort()
          .map((dt) => (
            <B
              n="Calendar"
              c={dt === d ? "sel" : ""}
              key={dt}
              fn={() => select(dt)}
            >
              {dt}
            </B>
          ))}
      </aside>
      <section className="flex pad scroll">
        <div className="line dateHeading">
          <h2 className="flex">{d === day() ? "今天" : date(dt)}</h2>
          {d === day() && late.length > 0 && (
            <button
              className="overdueAction line"
              onClick={() => select(late[0].date)}
            >
              <I n="Clock" size={14} />
              {late.length} 项逾期
              <I n="ChevronRight" size={13} />
            </button>
          )}
          {d !== day() && <B fn={() => select(day())}>回到今天</B>}
        </div>
        <div className="line dayDetail">
          <span className="flex">
            {dt.toLocaleDateString("zh-CN", { dateStyle: "full" })}
          </span>
          <small>
            已完成 {done} / {todos.length}
          </small>
        </div>
        <div className="dayProgress">
          <div
            style={{ width: (done / Math.max(1, todos.length)) * 100 + "%" }}
          />
        </div>
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            task(value, d);
            edit("");
          }}
        >
          <input
            className="flex"
            value={value}
            autoFocus
            placeholder="添加一项任务"
            onChange={(e) => edit(e.target.value)}
          />
          <button className="btn primary">添加</button>
        </form>
        {todos.map((t) => (
          <div className={"line todo " + (t.done ? "done" : "")} key={t.id}>
            <button
              className="check"
              aria-label="切换任务"
              aria-pressed={t.done}
              onClick={() => toggle(t.id)}
            >
              {t.done && <I n="Check" size={13} />}
            </button>
            {t.source ? (
              <div className="flex taskBody">
                <span onDoubleClick={() => revise(t)}>{t.name}</span>
                <TaskSource loc={taskLocation(t)} />
              </div>
            ) : (
              <span className="flex" onDoubleClick={() => revise(t)}>
                {t.name}
              </span>
            )}
            {linkedStep(t) && (
              <B n="ArrowUpRight" t="查看项目任务" fn={() => revealStep(t)} />
            )}
            <B n="CalendarDays" t="更改日期" fn={() => move(t)} />
            <B n="Pencil" t="编辑任务" fn={() => revise(t)} />
            <B
              n="X"
              t={linkedStep(t) ? "从日程移除，保留项目任务" : "删除"}
              fn={() => del(t)}
            />
          </div>
        ))}
        {undo && (
          <UndoStrip
            message={
              undo.movedTo
                ? "已移至 " + undo.movedTo
                : "已删除「" + undo.task.name + "」"
            }
            undo={rollback}
            dismiss={() => remember(null)}
          />
        )}
        {moving && (
          <ChangeDate
            key={moving.id}
            task={moving}
            onClose={() => move(null)}
            onSave={moveTo}
          />
        )}
        {!todos.length && (
          <div className="dayEmpty">
            <I n="CalendarPlus" size={25} />
            <span>这一天还没有安排</span>
          </div>
        )}
      </section>
    </div>
  );
}
// The research workspace includes graph layout, CSV, writing, report and
// typesetting tools. Defer that tree until the project window is requested.
const ResearchApp = lazy(() =>
  import("./research").then((mod) => ({ default: mod.Research })),
);
export function Research(props) {
  return (
    <Suspense
      fallback={
        <div className="empty" role="status">
          正在打开科研项目…
        </div>
      }
    >
      <ResearchApp {...props} />
    </Suspense>
  );
}
import "./study.css";
export function Preview({ i }) {
  const [url, set] = useState("");
  useEffect(() => {
    let u, cancel;
    blob(i.id).then((f) => {
      if (!cancel) set((u = URL.createObjectURL(f.slice(0, f.size, i.mime))));
    });
    return () => {
      cancel = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [i.id]);
  return (
    <div className="col full">
      <div className="bar">
        <span className="flex ell">{i.name}</span>
        <B n="Download" fn={() => download(i)}>
          导出
        </B>
      </div>
      <div className="media flex">
        {i.mime.startsWith("image/") ? (
          <img src={url} />
        ) : i.mime.startsWith("video/") ? (
          <video src={url} controls />
        ) : i.mime.startsWith("audio/") ? (
          <audio src={url} controls />
        ) : (
          <Empty id="preview">该文件可导出后查看</Empty>
        )}
      </div>
    </div>
  );
}
export function Settings({ w }) {
  const page = w.page || 0,
    c = S.cfg,
    [links, set] = useState({});
  useEffect(() => {
    if (window.desktop) window.desktop("links").then(set);
  }, []);
  useEffect(() => {
    if (!w.dockPanel || page !== 0) return;
    document
      .querySelector(".dockPreferences")
      ?.scrollIntoView({ block: "center" });
    windowPatch("settings", { dockPanel: false });
  }, [w.dockPanel, page]);
  const toggleCfg = (field, title) => (
    <div className="pref line">
      <span className="flex">{title}</span>
      <button
        aria-label={title}
        className={"switch " + (c[field] ? "on" : "")}
        onClick={() => config({ [field]: !c[field] })}
      />
    </div>
  );
  return (
    <div className="split">
      <aside className="side">
        <h5>NEXUS OS</h5>
        {["桌面与外观", "AI 模型", "数据与应用", "关于"].map((t, k) => (
          <B
            key={k}
            n={["Palette", "Sparkles", "Database", "Info"][k]}
            c={page === k ? "sel" : ""}
            fn={() => windowPatch("settings", { page: k })}
          >
            {t}
          </B>
        ))}
      </aside>
      <div className="flex scroll pad prefs">
        {page === 0 ? (
          <>
            <h2>桌面与外观</h2>
            <h5>壁纸</h5>
            <div className="line wallpapers">
              {[
                [4, "金色海岸"],
                [5, "波光"],
                [0, "暮色山湖"],
                [1, "紫夜"],
                [2, "青岚"],
              ].map(([k, t]) => (
                <button
                  key={k}
                  className="flex"
                  onClick={() => config({ wall: k })}
                >
                  <div
                    className={
                      "wallpic wall" + k + (c.wall === k ? " selected" : "")
                    }
                  />
                  {t}
                </button>
              ))}
            </div>
            <B
              n="ImagePlus"
              fn={() =>
                pick(
                  ([file]) => {
                    const reader = new FileReader();
                    reader.onload = () =>
                      config({ wall: 3, custom: reader.result });
                    reader.readAsDataURL(file);
                  },
                  "image/png,image/jpeg,image/webp",
                  false,
                )
              }
            >
              自定义壁纸
            </B>
            {toggleCfg("dark", "深色窗口")}
            {toggleCfg("clear", "透明图标")}
            <DockPreferences />
            {toggleCfg("widgets", "显示日历组件")}
            {toggleCfg("clock", "显示模拟时钟")}
            {c.rememberWork && toggleCfg("continueWidget", "显示继续工作组件")}
            <div className="pref line">
              <span className="flex">记住最近打开的资料与科研位置</span>
              <button
                aria-label="记住工作位置"
                aria-pressed={!!c.rememberWork}
                className={"switch " + (c.rememberWork ? "on" : "")}
                onClick={() => {
                  if (c.rememberWork) clearWorkHistory();
                  config({ rememberWork: !c.rememberWork });
                }}
              />
            </div>
            {c.rememberWork && (
              <div className="pref line">
                <small className="flex">
                  仅在当前设备保存。关闭记忆会清除最近工作位置。
                </small>
                <B
                  fn={() => {
                    clearWorkHistory();
                    toast("最近工作位置已清空");
                  }}
                >
                  清空记录
                </B>
              </div>
            )}
            {toggleCfg("hideFiles", "隐藏桌面文件")}
            {toggleCfg("singleClick", "单击打开桌面文件")}
          </>
        ) : page === 1 ? (
          <ProviderSettings />
        ) : page === 2 ? (
          <>
            <h2>本地数据</h2>
            <p>
              工作区包含 {S.items.length}{" "}
              个项目。备份含资料、聊天和设置，请妥善保管。
            </p>
            <div className="line">
              <B
                n="Download"
                c="primary"
                fn={() => backup().catch((e) => toast(e.message))}
              >
                导出备份
              </B>
              <B n="Upload" fn={() => pick(restore, ".zip", false)}>
                恢复备份
              </B>
            </div>
            {window.desktop && (
              <>
                <h3>关联桌面应用</h3>
                <p className="hint">
                  内嵌 PaperInsight
                  使用独立文献库，需要关联包含本地服务的完整程序目录。原库可从独立版打开。
                </p>
                {["research", "paper"].map((id, k) => (
                  <div className="pref line" key={id}>
                    <Icon id={id} size={36} />
                    <div className="flex">
                      <b>{k ? "PaperInsight" : "Research OS"}</b>
                      <div className="ell hint" title={links[id]}>
                        {links[id] || "未关联"}
                      </div>
                    </div>
                    <B
                      fn={async () => {
                        await window.desktop("link", id);
                        set(await window.desktop("links"));
                      }}
                    >
                      选择程序
                    </B>
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            <img width="78" height="78" src="./nexus.png" alt="" />
            <h2>Nexus OS</h2>
            <UpdatePanel />
            <p>Ctrl + K　搜索应用和资料</p>
            <p>Ctrl + J　打开助手</p>
            <p>Ctrl + N　新建笔记</p>
            <p>Ctrl + ↑　窗口总览</p>
            <p>Ctrl + F3　聚焦程序坞</p>
            <p>Ctrl + Alt + D　切换程序坞自动隐藏</p>
            <p>Ctrl + Alt + ← / →　左右平铺</p>
            <p>Ctrl + Shift + D　显示桌面</p>
            <p>
              双击窗口标题栏最大化，拖动窗口边缘调整大小。右键桌面可以新建项目或更换壁纸。
            </p>
          </>
        )}
      </div>
    </div>
  );
}
import { ui } from "./model";
import { ProviderSettings } from "./providers";
import { UpdatePanel } from "./UpdatePanel";
