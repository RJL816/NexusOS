import { hasNoteTasks, noteChecks, taskAt, taskChecked } from "./noteChecks";
import { useDrawerFocus } from "./useDrawerFocus";
import { popup } from "./MenuBar";
import { NoteSources, DatePicker } from "./ShareSheet";
import { sourceInfo, openSource, taskLocation } from "./sourceLinks";
import {
  lazy,
  Suspense,
  memo,
  useMemo,
  useState,
  useEffect,
  useLayoutEffect,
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
  ui,
  taskVisible,
  overdue,
  reschedule,
  revealStep,
  linkedStep,
  planStep,
  unscheduleUndo,
  list,
  live,
  trashed,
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
} from "./model";
import { I, B, FIcon, Month, Empty, toBoard } from "./ui";
import { pick, download, blob, ingest } from "./storage";
import "./libraryUX.css";
import "./notesUX.css";
import "./filesChrome.css";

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

// Keep focus local to a popover. Let text fields and any nested version
// sheet handle their own selection, caret movement and IME composition.
function panelKeys(e) {
  if (
    e.nativeEvent.isComposing ||
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    e.target.closest(".versions")
  )
    return;
  const key = e.key,
    tab = key === "Tab";
  const field = e.target.matches("input, textarea, select");
  const paths = e.currentTarget.querySelector(".folderChoices");
  if (!tab && field && !paths) return;
  if (!tab && !["ArrowUp", "ArrowDown", "Home", "End"].includes(key)) {
    if (field && paths && key === "Enter") {
      e.preventDefault();
      if (!e.repeat) paths.querySelector("button:not(:disabled)")?.click();
    }
    return;
  }
  if (field && (key === "Home" || key === "End")) return;
  const targets = [
    ...((!tab && paths) || e.currentTarget).querySelectorAll(
      "button,input,textarea,select",
    ),
  ].filter(
    (el) =>
      !el.disabled && el.getClientRects().length && !el.closest(".versions"),
  );
  e.preventDefault();
  e.stopPropagation();
  if (!targets.length) return;
  const index = targets.indexOf(e.target);
  const reverse = tab ? e.shiftKey : key === "ArrowUp";
  const dest =
    key === "Home"
      ? 0
      : key === "End"
        ? targets.length - 1
        : reverse
          ? index <= 0
            ? targets.length - 1
            : index - 1
          : (index + 1) % targets.length;
  targets[dest].focus();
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
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          cancel();
        } else panelKeys(e);
      }}
    >
      <div
        className="folderPicker surface"
        role="dialog"
        aria-label="选择目标文件夹"
        aria-modal="true"
      >
        <div className="line">
          <strong className="ell flex">将「{file.name}」移动到</strong>
          <B n="X" t="取消移动" fn={cancel} />
        </div>
        <input
          autoFocus
          type="search"
          aria-label="搜索目标文件夹"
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
function ProgressiveList({ rows, children, include = -1 }) {
  const [limit, setLimit] = useState(80);
  // End and reveal-in-folder can target an item not mounted yet.
  const rendered = Math.max(limit, include + 1);
  const more = useRef(null);
  useEffect(() => {
    if (!more.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) setLimit(rendered + 80);
      },
      { root: more.current.parentElement, rootMargin: "300px" },
    );
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [rendered, rows.length]);
  return (
    <>
      {rows.slice(0, rendered).map(children)}
      {rendered < rows.length && (
        <button
          className="moreRows"
          ref={more}
          onClick={() => setLimit(rendered + 80)}
        >
          加载更多
        </button>
      )}
    </>
  );
}

// Preserve list context when visiting a subfolder or revealing a note.
// File history belongs to this Files window and disappears on close.
const places = [
  ["", "House", "桌面"],
  ["all", "Files", "全部文件"],
  ["fav", "Star", "收藏"],
  ["bin", "Trash2", "回收站"],
];
const directory = (id) => ({
  id,
  q: "",
  kind: "",
  anywhere: false,
  filtering: false,
});
const reachable = ({ id }) =>
  places.some(([key]) => key === id) ||
  (item(id)?.type === "folder" && !trashed(item(id)));
const collator = new Intl.Collator("zh-CN", { numeric: true });

function MatchedText({ text, term }) {
  const start = term ? text.toLowerCase().indexOf(term) : -1;
  if (start < 0) return text;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, start + term.length)}</mark>
      {text.slice(start + term.length)}
    </>
  );
}

function matchSnippet(text, term) {
  const start = term ? text.toLowerCase().indexOf(term) : -1;
  const offset = Math.max(0, start - 9);
  const part = text
    .slice(offset, offset + 130)
    .replace(/^[#>\s]+/, "")
    .replace(/\s+/g, " ");
  return (offset ? "…" : "") + part;
}

function focusSearch(e) {
  if (e.target.closest("input, button")) return;
  e.preventDefault();
  e.currentTarget.querySelector("input").focus();
}

export function Files({ w }) {
  const [route, setRoute] = useState(() => directory(w.file)),
    [grid, view] = useState(!!S.cfg.fileGrid),
    [sort, order] = useState({ field: "updated", dir: -1 }),
    [undo, remember] = useState(null),
    [moving, move] = useState(""),
    [foldersOpen, expandFolders] = useState(true),
    [cursor, point] = useState(""),
    [expanded, expand] = useState(""),
    listing = useRef(),
    searchBox = useRef(),
    history = useRef({ past: [], future: [] }),
    restoreRow = useRef(null);
  const { id, q, kind, anywhere, filtering } = route,
    bin = id === "bin",
    parent = item(id) ? id : "",
    term = q.trim().toLowerCase(),
    refined = !!(term || kind || filtering || anywhere),
    globalSearch = !bin && (id === "all" || anywhere),
    location = globalSearch || id === "fav" ? item(cursor)?.parent : parent,
    title = item(id)?.name || places.find(([key]) => key === id)?.[2] || "桌面";
  const folders = useMemo(
    () =>
      list("folder").sort((a, b) =>
        collator.compare(fullPath(a.id), fullPath(b.id)),
      ),
    [S.items],
  );
  const rows = useMemo(() => {
    const byColumn = (a, b) =>
      sort.field === "updated"
        ? a.updated - b.updated
        : collator.compare(
            sort.field === "name" ? a.name : names[a.type],
            sort.field === "name" ? b.name : names[b.type],
          );
    return (
      bin
        ? S.items.filter((i) => i.deleted)
        : live().filter(
            (i) =>
              globalSearch || (id === "fav" ? i.star : i.parent === parent),
          )
    )
      .filter(
        (i) =>
          (!kind || kind === i.type) &&
          (!term || content(i).toLowerCase().includes(term)),
      )
      .sort(
        (a, b) =>
          Number(b.type === "folder") - Number(a.type === "folder") ||
          sort.dir * byColumn(a, b),
      );
  }, [S.items, id, bin, parent, sort, term, kind, globalSearch]);
  const { past, future } = history.current;
  const back = past.findLast(reachable),
    forward = future.findLast(reachable);
  function visit(dest, direction = 0) {
    const snapshot = {
      ...route,
      focus: cursor,
      top: listing.current?.scrollTop || 0,
    };
    history.current = {
      past:
        direction < 0
          ? past.slice(0, past.lastIndexOf(dest))
          : [...past.slice(-39), snapshot],
      future:
        direction > 0
          ? future.slice(0, future.lastIndexOf(dest))
          : direction < 0
            ? [...future, snapshot]
            : [],
    };
    restoreRow.current = dest;
    setRoute(dest);
    point(dest.focus || "");
    expand("");
    move("");
    if (item(dest.id)) expandFolders(true);
    if (w.file !== dest.id) show("files", dest.id);
  }
  function nav(next) {
    if (next === id && !refined) return;
    visit(directory(next));
  }
  const focusRow = (file) => {
    if (!listing.current?.closest(".front")) return false;
    const node = [
      ...listing.current.querySelectorAll("button[data-file]"),
    ].find((el) => el.dataset.file === file);
    if (!node || node.disabled) return false;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: "nearest", inline: "nearest" });
    return true;
  };
  useLayoutEffect(() => {
    // The Dock, other apps and Quick Look also navigate an already open Files window.
    if (w.revealInFiles) {
      const target = item(w.revealInFiles);
      if (target && !trashed(target)) {
        const folder = target.parent || "";
        if (folder === id && !refined && reachable(route)) {
          const request = {
            ...route,
            focus: target.id,
            top: listing.current.scrollTop,
          };
          restoreRow.current = request;
          point(target.id);
          setRoute(request);
        } else visit({ ...directory(folder), focus: target.id });
      }
      windowPatch("files", { revealInFiles: null });
    } else if (w.file !== id) nav(w.file);
  }, [w.file, w.revealInFiles]);
  useLayoutEffect(() => {
    const request = restoreRow.current;
    if (!request || request !== route) return;
    restoreRow.current = null;
    listing.current.scrollTop = request.top || 0;
    if (request.focus) focusRow(request.focus);
  }, [route]);
  function refine(patch) {
    point("");
    expand("");
    listing.current.scrollTop = 0;
    setRoute({ ...route, ...patch });
  }
  function search(all = false) {
    if (all && !bin && id !== "all") refine({ anywhere: true });
    searchBox.current.focus();
    searchBox.current.select();
  }
  function resetSearch() {
    refine(directory(id));
    search();
  }
  function selectRow(index) {
    const row = rows[Math.min(rows.length - 1, Math.max(index, 0))];
    if (!row || bin) return;
    if (!focusRow(row.id)) {
      const request = {
        ...route,
        focus: row.id,
        top: listing.current.scrollTop,
      };
      restoreRow.current = request;
      point(row.id);
      setRoute(request);
    }
  }
  function preview(i) {
    ui({
      target: i.id,
      overlay: "peek",
      peekOrder: rows.map((f) => f.id),
      peekSearch: null,
      fromFiles: true,
      fromStudy: false,
    });
  }
  function rowKeys(e, i, index) {
    if (e.key === "Escape" && expanded === i.id && !e.nativeEvent.isComposing) {
      e.preventDefault();
      e.stopPropagation();
      expand("");
      e.currentTarget.querySelector(".fileDisclosure")?.focus();
      return;
    }
    if (
      bin ||
      !e.target.dataset.file ||
      e.nativeEvent.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return;
    const key = e.key;
    if (key === " ") {
      e.preventDefault();
      if (!e.repeat) preview(i);
      return;
    }
    if (key === "F2") {
      e.preventDefault();
      if (!e.repeat) rename(i);
      return;
    }
    if (
      ![
        "ArrowDown",
        "ArrowUp",
        "Home",
        "End",
        ...(grid ? ["ArrowLeft", "ArrowRight"] : []),
      ].includes(key)
    )
      return;
    e.preventDefault();
    const columns = grid
      ? getComputedStyle(listing.current).gridTemplateColumns.split(" ").length
      : 1;
    const next = {
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      Home: 0,
      End: rows.length - 1,
    }[key];
    if (next < 0 && key === "ArrowUp") searchBox.current.focus();
    else selectRow(next);
  }
  useEffect(() => {
    const owner = listing.current.closest(".win");
    function keys(e) {
      if (
        !owner.classList.contains("front") ||
        moving ||
        S.overlay ||
        S.dialog ||
        e.defaultPrevented ||
        e.isComposing
      )
        return;
      // A just-disabled navigation button leaves focus on the document.
      if (e.target !== document.body && !owner.contains(e.target)) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && !e.altKey && e.code === "KeyF") search(e.shiftKey);
      else if (
        mod &&
        !e.shiftKey &&
        !e.altKey &&
        e.code === "BracketLeft" &&
        back
      )
        visit(back, -1);
      else if (
        mod &&
        !e.shiftKey &&
        !e.altKey &&
        e.code === "BracketRight" &&
        forward
      )
        visit(forward, 1);
      else if (!mod && e.altKey && e.key === "ArrowUp" && id)
        nav(item(id)?.parent || "");
      else if (
        e.target === searchBox.current &&
        !mod &&
        !e.altKey &&
        !bin &&
        rows.length &&
        e.key === "ArrowDown"
      )
        selectRow(0);
      else if (
        e.target === searchBox.current &&
        !mod &&
        !e.altKey &&
        !bin &&
        rows.length &&
        e.key === "Enter"
      )
        openFile(rows[0].id);
      else if (e.key === "Escape" && refined) resetSearch();
      else return;
      e.preventDefault();
      e.stopPropagation();
    }
    document.addEventListener("keydown", keys);
    return () => document.removeEventListener("keydown", keys);
  });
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
      <aside className="side" aria-label="文件位置">
        <h5 className="placeHeader">位置</h5>
        {places.map(([k, n, t]) => (
          <B
            key={k}
            n={n}
            c={k === id ? "sel" : ""}
            aria-current={k === id ? "location" : undefined}
            fn={() => nav(k)}
          >
            {t}
          </B>
        ))}
        {!!folders.length && (
          <button
            className="foldersToggle line"
            aria-expanded={foldersOpen}
            onClick={() => expandFolders(!foldersOpen)}
          >
            <span className="flex">文件夹</span>
            <I n="ChevronDown" size={13} />
          </button>
        )}
        {foldersOpen &&
          folders.map((i) => (
            <B
              key={i.id}
              t={fullPath(i.id)}
              aria-current={i.id === id ? "location" : undefined}
              style={{
                paddingLeft: 10 + Math.min(3, trail(i.parent).length) * 14,
              }}
              c={i.id === id ? "placeFolder sel" : "placeFolder"}
              fn={() => nav(i.id)}
            >
              <FIcon i={i} size={18} />
              <span className="ell">{i.name}</span>
            </B>
          ))}
      </aside>
      <div className="col flex filePanel">
        <div className="filesTop bar">
          <div className="fileNav line">
            <B
              n="ChevronLeft"
              t="后退"
              aria-keyshortcuts="Control+["
              disabled={!back}
              fn={() => visit(back, -1)}
            />
            <B
              n="ChevronRight"
              t="前进"
              aria-keyshortcuts="Control+]"
              disabled={!forward}
              fn={() => visit(forward, 1)}
            />
            <B
              n="ArrowUp"
              t="上一级"
              aria-keyshortcuts="Alt+ArrowUp"
              disabled={!id}
              fn={() => nav(item(id)?.parent || "")}
            />
          </div>
          <div
            className="filePath flex line"
            title={parent ? fullPath(parent) : title}
          >
            <b className="ell">{title}</b>
          </div>
          <div className="filesActions bar">
            {bin ? (
              <B
                n="Trash2"
                t="清空回收站"
                disabled={!S.items.some((i) => i.deleted)}
                fn={() => purge()}
              >
                清空回收站
              </B>
            ) : (
              <>
                <B n="FilePlus" t="新建笔记" fn={() => create("notes", parent)}>
                  新建笔记
                </B>
                <B
                  n="FolderPlus"
                  t="新建文件夹"
                  fn={async () => {
                    const name = await ask("新建文件夹", "未命名文件夹");
                    if (name) add("folder", name, parent);
                  }}
                >
                  文件夹
                </B>
                <span aria-hidden="true" className="fileDivider" />
                <B n="FolderInput" t="导入目录" fn={() => importFiles(true)}>
                  导入目录
                </B>
                <B
                  c="fileImport"
                  n="Upload"
                  t="导入文件"
                  fn={() => importFiles(false)}
                >
                  导入文件
                </B>
              </>
            )}
            <span aria-hidden="true" className="fileDivider" />
            <B
              t="切换视图"
              n={grid ? "List" : "LayoutGrid"}
              aria-pressed={grid}
              fn={() => {
                view(!grid);
                config({ fileGrid: !grid });
              }}
            />
          </div>
          <div className="fileQuery line" onMouseDown={focusSearch}>
            <I n="Search" size={15} />
            <input
              className="find"
              aria-label="搜索文件"
              aria-keyshortcuts="Control+F"
              title="搜索当前位置 · Ctrl + F　搜索全部文件 · Ctrl + Shift + F"
              ref={searchBox}
              placeholder={globalSearch ? "搜索全部文件" : "搜索当前位置"}
              value={q}
              onChange={(e) => refine({ q: e.target.value })}
            />
            {q && (
              <B
                c="fileClear"
                t="清空搜索"
                n="X"
                fn={() => {
                  refine({ q: "" });
                  search();
                }}
              />
            )}
            <B
              n="SlidersHorizontal"
              c="fileFilter"
              t="筛选文件"
              aria-pressed={refined}
              aria-expanded={refined}
              fn={() => (refined ? resetSearch() : refine({ filtering: true }))}
            />
          </div>
        </div>
        {refined && (
          <div className="fileRefine line">
            {!bin && id !== "all" ? (
              <div
                className="line fileScopes"
                role="group"
                aria-label="搜索范围"
              >
                <button
                  aria-pressed={!anywhere}
                  title={title}
                  onClick={() => refine({ anywhere: false, filtering: true })}
                >
                  当前位置
                </button>
                <button
                  aria-pressed={anywhere}
                  onClick={() => refine({ anywhere: true })}
                >
                  全部文件
                </button>
              </div>
            ) : (
              <span className="scopeLabel">{title}</span>
            )}
            <select
              aria-label="文件种类"
              value={kind}
              onChange={(e) =>
                refine({ kind: e.target.value, filtering: true })
              }
            >
              <option value="">所有种类</option>
              {Object.entries(names).map(([type, name]) => (
                <option value={type} key={type}>
                  {name}
                </option>
              ))}
            </select>
            <div className="flex" />
            <button className="fileReset" onClick={resetSearch}>
              取消
            </button>
          </div>
        )}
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
        <div
          className={"flex scroll " + (grid ? "gridFiles" : "listFiles")}
          ref={listing}
        >
          <ProgressiveList
            rows={rows}
            include={cursor ? rows.findIndex((row) => row.id === cursor) : -1}
            key={JSON.stringify([id, q, kind, anywhere, grid, sort])}
          >
            {(i, index) => (
              <div
                className="fileRow"
                data-current={cursor === i.id || undefined}
                data-expanded={expanded === i.id || undefined}
                onBlur={(e) => {
                  if (
                    expanded === i.id &&
                    !e.currentTarget.contains(e.relatedTarget)
                  )
                    expand("");
                }}
                key={i.id}
                onKeyDown={(e) => rowKeys(e, i, index)}
              >
                <button
                  onFocus={() => point(i.id)}
                  aria-keyshortcuts="Space F2"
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
                    <MatchedText text={i.name} term={term} />
                    {term && !grid && !i.name.toLowerCase().includes(term) && (
                      <small className="ell fileExcerpt">
                        <MatchedText
                          text={matchSnippet(content(i), term)}
                          term={term}
                        />
                      </small>
                    )}
                    {(globalSearch || id === "fav") && !grid && (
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
                {!grid && !bin && (
                  <B
                    c="fileDisclosure"
                    n="Ellipsis"
                    t="更多文件操作"
                    aria-expanded={expanded === i.id}
                    fn={() => expand(expanded === i.id ? "" : i.id)}
                  />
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
                        n="Eye"
                        t="快速查看"
                        aria-keyshortcuts="Space"
                        fn={() => preview(i)}
                      />
                      <B
                        n="Star"
                        c={i.star ? "star" : ""}
                        t="收藏"
                        aria-pressed={!!i.star}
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
            <Empty
              id={bin ? "bin" : "folder"}
              action={
                (term || kind) &&
                !globalSearch &&
                !bin && (
                  <B
                    c="fileWiden"
                    n="Search"
                    fn={() => refine({ anywhere: true })}
                  >
                    搜索全部文件
                  </B>
                )
              }
            >
              {term || kind
                ? "没有匹配的文件"
                : bin
                  ? "回收站为空"
                  : "这里还没有文件"}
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
          <div className="foot fileStatus line">
            <div className="line flex fileCrumbs" aria-label="当前位置">
              {location && (
                <>
                  <button title="返回桌面目录" onClick={() => nav("")}>
                    <I n="House" size={14} />
                  </button>
                  {trail(location)
                    .slice(-3)
                    .map((folder) => (
                      <span className="line" key={folder.id}>
                        <I n="ChevronRight" size={12} />
                        <button
                          className="ell"
                          title={fullPath(folder.id)}
                          onClick={() => nav(folder.id)}
                        >
                          {folder.name}
                        </button>
                      </span>
                    ))}
                </>
              )}
            </div>
            <span role="status">{rows.length} 个项目</span>
            <div className="flex" />
          </div>
        )}
      </div>
      {item(moving) && (
        <MovePicker
          file={item(moving)}
          folders={folders}
          cancel={() => {
            move("");
            requestAnimationFrame(() => focusRow(moving));
          }}
          onMove={dest}
        />
      )}
    </div>
  );
}
function Checklist({ text, policy }) {
  const root = useRef(null);
  useLayoutEffect(() => {
    const checks = noteChecks(text, true);
    const renderer = new marked.Renderer();
    renderer.checkbox = checks.checkbox;
    const html = marked.parse(text, { renderer, breaks: true });
    const fragment = DOMPurify.sanitize(html, {
      ...policy,
      RETURN_DOM_FRAGMENT: true,
    });
    checks.mount(fragment, marked);
    root.current.replaceChildren(fragment);
  }, [text, policy]);
  return <div ref={root} className="markdown" />;
}
const MathMarkdown = lazy(() => import("./mathMarkdown"));
export const Markdown = memo(function Markdown({
  text,
  notes = false,
  math = false,
  checklist = false,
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
        <MathMarkdown
          text={text}
          notes={notes}
          policy={policy}
          checklist={checklist}
        />
      </Suspense>
    );
  }
  if (checklist && hasNoteTasks(text))
    return <Checklist text={text} policy={policy} />;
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
    [panel, setPanel] = useState(""),
    panelTrigger = useRef(),
    panelRoot = useRef(),
    [selection, select] = useState(""),
    [term, find] = useState(null),
    [match, choose] = useState(-1),
    [includeNote, revealNote] = useState(-1),
    noteList = useRef(),
    findBox = useRef(),
    scrollRatio = useRef(0),
    ref = useRef(),
    root = useRef(),
    read = useRef(),
    searchBox = useRef();
  const narrow = width < 760,
    compact = width < 600;
  useDrawerFocus(
    root,
    !!(narrow && drawer && i),
    ":scope > .side",
    ":scope > .notePage",
  );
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
  const selectedRecord = i ? notes.indexOf(i) : -1;
  const tags = noteTags(i);
  const parent = item(i?.parent);
  const close = () => setPanel("");
  function pop(name) {
    if (!panel) panelTrigger.current = document.activeElement;
    setPanel(name);
  }
  function dismissPanel() {
    close();
    const trigger = panelTrigger.current;
    if (trigger?.isConnected && trigger.getClientRects().length)
      trigger.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    const box = panelRoot.current;
    if (box && !box.contains(document.activeElement)) {
      (box.querySelector("button:not(:disabled)") || box).focus({
        preventScroll: true,
      });
    }
  }, [panel]);
  function selectNote(note) {
    openFile(note.id);
    open(false);
    requestAnimationFrame(() => {
      if (!root.current?.closest(".front")) return;
      const pane = ref.current?.hidden ? read.current : ref.current;
      if (pane?.dataset.note === note.id) pane.focus({ preventScroll: true });
    });
  }
  function returnToEditor() {
    open(false);
    const editor = view === 1 ? read.current : ref.current;
    editor?.focus({ preventScroll: true });
  }
  function focusRecord(index) {
    if (!notes.length) return;
    if (index < 0) return searchBox.current?.focus();
    const target = Math.min(notes.length - 1, index);
    const focus = () => {
      const row = noteList.current?.querySelectorAll(".record")[target];
      if (!row || !root.current?.closest(".front")) return false;
      row.focus({ preventScroll: true });
      row.scrollIntoView({ block: "nearest" });
      return true;
    };
    if (!focus()) {
      revealNote(target);
      requestAnimationFrame(focus);
    }
  }
  useLayoutEffect(() => {
    revealNote(-1);
    if (noteList.current) noteList.current.scrollTop = 0;
  }, [search]);
  useLayoutEffect(() => {
    // An external open (Files, search, a source link) can select a note
    // outside the current filter. Keep the incoming document visible.
    if (i && search && selectedRecord < 0) set("");
  }, [i?.id]);
  useLayoutEffect(() => {
    if (!search && selectedRecord >= 0)
      noteList.current
        ?.querySelector(".record.sel")
        ?.scrollIntoView({ block: "nearest" });
  }, [i?.id, drawer, collapsed, search, narrow]);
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
  function toggleTask(event) {
    const button = event.target.closest("button.noteCheck");
    if (!button || item(i.id)?.text !== i.text) return;
    const pos = Number(button.dataset.offset);
    if (!taskAt(i.text, pos)) return;
    const next = taskChecked(i.text[pos]) ? " " : "x";
    const editor = ref.current;
    const start = editor.selectionStart,
      end = editor.selectionEnd;
    const top = editor.scrollTop,
      readTop = read.current.scrollTop;
    const hidden = editor.hidden;
    // Even in reading mode, go through the same native undo stack used by
    // typing. Restore the selection and the reading position before paint.
    const at = i.text.slice(0, pos).replace(/\r\n?/g, "\n").length;
    try {
      editor.hidden = false;
      editor.focus({ preventScroll: true });
      editor.setSelectionRange(at, at + 1);
      if (!document.execCommand("insertText", false, next)) {
        editor.setRangeText(next, at, at + 1, "preserve");
        patch(i.id, { text: editor.value });
      }
    } finally {
      editor.setSelectionRange(start, end);
      editor.scrollTop = top;
      editor.hidden = hidden;
    }
    const pane = read.current;
    requestAnimationFrame(() => {
      if (!pane.isConnected) return;
      pane.scrollTop = readTop;
      pane
        .querySelector('.noteCheck[data-offset="' + at + '"]')
        ?.focus({ preventScroll: true });
    });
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
          if (panel) dismissPanel();
          else if (term !== null) finishFind();
          else if (e.target.closest(".side") && q) filter("");
          else if (drawer || (i && e.target.closest(".side"))) returnToEditor();
          else return;
          e.preventDefault();
          e.stopPropagation();
          return;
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
          onClick={returnToEditor}
        />
      )}
      <aside className="side wide" aria-label="笔记列表">
        <div className="line noteLibraryTop">
          <div className="line noteSearch flex" onMouseDown={focusSearch}>
            <I n="Search" size={15} />
            <input
              ref={searchBox}
              value={q}
              placeholder="搜索笔记"
              aria-label="搜索笔记"
              title="搜索全部笔记 · Ctrl + Shift + F"
              aria-keyshortcuts="Control+Shift+F"
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.nativeEvent.isComposing ||
                  !notes.length ||
                  e.metaKey ||
                  e.ctrlKey ||
                  e.altKey
                )
                  return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (!e.repeat) selectNote(notes[0]);
                } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  focusRecord(e.key === "ArrowDown" ? 0 : notes.length - 1);
                }
              }}
            />
            {q && <B n="X" t="清空搜索" fn={() => filter("")} />}
          </div>
          <div className="line noteCreate">
            <B c="flex" n="NotebookPen" t="新建笔记" fn={() => newNote()}>
              新建笔记
            </B>
            <B
              n="ChevronDown"
              t="笔记模板"
              aria-expanded={panel === "templates"}
              fn={() => pop("templates")}
            />
          </div>
        </div>
        <div className="line noteGroup" role="status">
          <span className="flex">{search ? "搜索结果" : "全部笔记"}</span>
          <span>{notes.length}</span>
        </div>
        <div className="noteRecords flex scroll" ref={noteList}>
          <ProgressiveList
            rows={notes}
            key={q}
            include={Math.max(includeNote, search ? -1 : selectedRecord)}
          >
            {(f, index) => (
              <button
                className={"record " + (i === f ? "sel" : "")}
                key={f.id}
                title={f.name}
                aria-current={i === f ? "true" : undefined}
                onClick={() => selectNote(f)}
                onKeyDown={(e) => {
                  if (
                    e.nativeEvent.isComposing ||
                    e.metaKey ||
                    e.ctrlKey ||
                    e.altKey
                  )
                    return;
                  const next = {
                    ArrowUp: index - 1,
                    ArrowDown: index + 1,
                    Home: 0,
                    End: notes.length - 1,
                  }[e.key];
                  if (next == null) return;
                  e.preventDefault();
                  focusRecord(next);
                }}
              >
                <b className="ell">
                  {f.pinned && <Pin size={12} fill="currentColor" />}
                  <MatchedText text={f.name || "未命名笔记"} term={search} />
                </b>
                <small className="ell">
                  <MatchedText
                    text={matchSnippet(f.text || "", search) || "空白笔记"}
                    term={search}
                  />
                </small>
                <small className="ell line noteStamp">
                  {date(f.updated)}
                  <span className="ell">
                    <MatchedText
                      text={[
                        item(f.parent)?.name,
                        ...noteTags(f).map((t) => "#" + t),
                      ]
                        .filter(Boolean)
                        .join("  ")}
                      term={search}
                    />
                  </span>
                </small>
              </button>
            )}
          </ProgressiveList>
          {!notes.length && q && (
            <small className="noteNoResults">没有匹配的笔记</small>
          )}
        </div>
      </aside>
      {i ? (
        <div className="col flex notePage">
          <div className="bar noteBar">
            <B
              n="PanelLeft"
              t="笔记列表"
              data-toggle-sidebar=""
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
                onClick={toggleTask}
                onMouseUp={chooseText}
                onKeyUp={chooseText}
              >
                <Markdown text={i.text} notes math checklist />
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
            tabIndex={-1}
            onClick={dismissPanel}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={
              {
                templates: "从模板新建",
                outline: "笔记大纲",
                tags: "编辑标签",
                card: "新建复习卡",
                learn: "学习工具",
                more: "更多笔记操作",
              }[panel]
            }
            ref={panelRoot}
            onKeyDown={panelKeys}
            tabIndex={-1}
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
                <B
                  n="Search"
                  t="查找本篇 · Ctrl + F"
                  aria-keyshortcuts="Control+F"
                  data-hint="Ctrl F"
                  fn={findHere}
                >
                  查找本篇
                </B>
                <B
                  n="Search"
                  aria-keyshortcuts="Control+Shift+F"
                  data-hint="Ctrl Shift F"
                  fn={() => {
                    close();
                    filter("");
                  }}
                >
                  搜索笔记
                </B>
                <hr />
                <B
                  n="FolderOpen"
                  fn={() => {
                    close();
                    show("files", i.parent || "", { revealInFiles: i.id });
                  }}
                >
                  在文件中显示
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
  const select = (date) => windowPatch(w.id, { date, compactSidebar: false });
  function shiftDay(delta) {
    const next = new Date(dt);
    next.setDate(next.getDate() + delta);
    select(day(next));
  }
  function month(delta) {
    const start = new Date(now.getFullYear(), now.getMonth() + delta, 1, 12);
    const end = new Date(
      start.getFullYear(),
      start.getMonth() + 1,
      0,
    ).getDate();
    start.setDate(Math.min(dt.getDate(), end));
    windowPatch(w.id, { date: day(start) });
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
          <B n="ChevronLeft" c="stepDay" t="前一天" fn={() => shiftDay(-1)} />
          <B n="ChevronRight" c="stepDay" t="后一天" fn={() => shiftDay(1)} />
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
export { Settings } from "./Settings";
