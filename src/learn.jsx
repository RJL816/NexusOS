import { plainStudyKey, stepButtons } from "./studyNavigation";
import React, {
  useState,
  useEffect,
  useMemo,
  useDeferredValue,
  useRef,
} from "react";
import {
  S,
  ui,
  show,
  item,
  live,
  day,
  add,
  ask,
  patch,
  rename,
  openFile,
  trashed,
  windowPatch,
  date,
  toast,
  active,
} from "./model";
import { clock } from "./videoLinks";
import { directoryFor, inDirectory } from "./videoDirectory";
import { studyCatalog, matchesLesson } from "./studyCatalog";
import {
  start as startVideo,
  pairLesson,
  returnToLesson,
  resumeLessonPoint,
  seekLessonClip,
} from "./lecture";
import { lessonFor } from "./classSession";
import { lastClass, classLabel } from "./courseMemory";
import { Icon as AppIcon } from "./ui";
import { ingest, pick } from "./storage";
import {
  makeBook,
  startExample,
  openStudy,
  studyHistory,
  studyCourse,
  visitVideo,
  rememberStudy,
  openLessonReview,
} from "./learning";
import StudyReview, { StudyRows } from "./StudyReview";
import "./studyChrome.css";
import {
  ArrowUpRight,
  CirclePlay,
  Eye,
  Plus,
  FilePen,
  FolderInput,
  FileUp,
  FolderOpen,
  Layers,
  Clock3,
  GraduationCap,
  CheckCircle2,
  Circle,
  Search,
  Pencil,
  ArrowRight,
  FilePlus2,
  Folder,
  FileCode2,
  TvMinimalPlay,
  FileText,
  Table2,
  Presentation,
  File,
  FileType2,
  X,
  ArrowDownAZ,
  ArrowDownWideNarrow,
  PanelLeft,
  Undo2,
  ArrowUpFromLine,
  BookOpen,
  ChevronRight,
  ListFilter,
  PanelsLeftBottom,
} from "lucide-react";
const LazyBook = React.lazy(() =>
  import("./Notebook").then(({ Notebook }) => ({ default: Notebook })),
);

export function Learning({ w, i }) {
  const id = i?.type === "notebook" ? i.id : "";
  // Keep a filtered list only for this trip into a notebook. Closing the
  // window or switching books discards it, without persisting search text.
  const [returnTo, rememberList] = useState(null);
  useEffect(() => {
    if (id) rememberStudy(id);
    rememberList((view) => (id && view?.book === id ? view : null));
  }, [id]);
  return (
    <>
      {id && (
        <div
          style={{ display: w.quickReview ? "none" : "contents" }}
          aria-hidden={!!w.quickReview}
        >
          <React.Suspense
            fallback={<div className="learnBlank">正在打开笔记本…</div>}
          >
            <LazyBook
              key={id}
              book={i}
              compact={!!w.classPane || w.w < 650}
              returnSection={
                returnTo?.book === id ? returnTo.parent : undefined
              }
            />
          </React.Suspense>
        </div>
      )}
      {(!id || w.quickReview) && (
        <Courses
          w={w}
          initial={!id && returnTo?.parent === w.section ? returnTo : null}
          rememberList={rememberList}
        />
      )}
    </>
  );
}

const kinds = {
  lecture: "视频",
  paper: "课件",
  notes: "笔记",
  notebook: "代码",
  data: "数据",
  misc: "其他",
};
const icons = {
  lecture: TvMinimalPlay,
  paper: FileType2,
  notes: FileText,
  notebook: FileCode2,
  data: Table2,
  misc: File,
};
function kind(f) {
  if (f.type === "notes" || f.type === "preview") {
    if (/\.(xlsx?|csv|tsv|json)$/i.test(f.name)) return "data";
    if (/\.(py|js|ts|css|html)$/i.test(f.name)) return "notebook";
  }
  return Object.hasOwn(kinds, f.type) ? f.type : "misc";
}
function description(f) {
  if (f.catalog)
    return (
      "第 " +
      (f.index + 1) +
      " / " +
      f.catalog.entries.length +
      " 集 · " +
      f.catalog.title +
      (f.entry.duration ? " · " + clock(f.entry.duration) : "")
    );
  if (f.type === "lecture") {
    const dir = directoryFor(f);
    return (
      "B 站 · " +
      (dir
        ? "第 " +
          (inDirectory(dir, f) + 1) +
          " / " +
          dir.entries.length +
          " 集 · "
        : "") +
      clock(f.position) +
      (f.duration ? " / " + clock(f.duration) : "")
    );
  }
  if (f.type === "paper")
    return (
      (f.format === "pptx" ? "PPTX" : "PDF") +
      " · 第 " +
      (Number(f.page) || 1) +
      " 页"
    );
  if (f.type === "notebook") return "Python · " + f.cells.length + " 个单元";
  return kinds[kind(f)];
}
const queryCache = new WeakMap();
function matches(f, q) {
  if (!q) return true;
  if (f.type === "lecture") {
    const found = matchesLesson(f, q);
    if (found || /^p\s*\d+$/.test(q)) return found;
  }
  if (
    f.name.toLowerCase().includes(q) ||
    item(f.parent)?.name.toLowerCase().includes(q)
  )
    return true;
  if (f.catalog) return false;
  let body = queryCache.get(f);
  if (body === undefined) {
    body = [
      f.text,
      f.annotation,
      ...(Array.isArray(f.tags) ? f.tags : []),
      ...(f.type === "lecture" ? f.markers.map((m) => m.body) : []),
      ...(f.type === "notebook" ? f.cells.map((c) => c.source) : []),
    ]
      .filter(Boolean)
      .join("\n")
      .toLowerCase();
    queryCache.set(f, body);
  }
  return body.includes(q);
}

// Find each file's own course once, even with many courses and nested folders.
// The file list and review filters share this index.
function studyIndex() {
  const courses = [],
    files = [],
    owners = new Map(),
    byCourse = new Map();
  for (const f of live()) {
    if (f.type === "folder") {
      if (f.course) courses.push(f);
      continue;
    }
    const owner = studyCourse(f.parent);
    if (
      !owner &&
      !(
        ["notebook", "lecture", "paper"].includes(f.type) ||
        (f.type === "notes" && f.id !== "hello")
      )
    )
      continue;
    files.push(f);
    if (!owner) continue;
    owners.set(f.id, owner);
    if (!byCourse.has(owner)) byCourse.set(owner, []);
    byCourse.get(owner).push(f);
  }
  courses.sort((a, b) => b.updated - a.updated);
  return { courses, files, owners, byCourse };
}
const empty = [];
const nameCompare = new Intl.Collator("zh-CN", {
  numeric: true,
  sensitivity: "base",
});
function openLesson(f) {
  if (f.catalog) startVideo(f.entry, f.parent, f.name, f.catalog);
  else if (f.type === "lecture") visitVideo(f);
  else openStudy(f.id);
}
function ResumeCourse({ course }) {
  const last = lastClass(course.id);
  if (!last) return null;
  const details = [description(last), classLabel(last)]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      className="resumeCourse"
      title={"继续上次的课 · " + details}
      aria-label={`继续上次的课 · ${course.name} · ${details}`}
      onClick={() => visitVideo(last)}
    >
      <CirclePlay />
    </button>
  );
}
function ClassModes({ video, standalone }) {
  const point = video.markers?.at(-1);
  return (
    <div
      className="classModes"
      data-lesson-id={video.id}
      role="group"
      aria-label="课堂布局"
    >
      {!standalone ? (
        <button
          onClick={() => returnToLesson(video)}
          title="返回看课 · Alt + 1"
        >
          <TvMinimalPlay />
          看课<kbd>Alt 1</kbd>
        </button>
      ) : (
        point && (
          <button
            onClick={() => seekLessonClip(video, point.at)}
            title={"回看时间点 · " + point.body}
          >
            <Clock3 />
            回看 {clock(point.at)}
          </button>
        )
      )}
      <button
        onClick={() => pairLesson(video, "notes", true)}
        title="视频与随堂笔记并排 · Alt + 2"
      >
        <FilePen />
        边看边记<kbd>Alt 2</kbd>
      </button>
      <button
        onClick={() => pairLesson(video, "notebook", true)}
        title="视频与 Python 练习并排 · Alt + 3"
      >
        <FileCode2 />
        边看边练<kbd>Alt 3</kbd>
      </button>
      {!!video.markers.length && (
        <button
          title="只复习这一集的时间点和卡片"
          onClick={() => openLessonReview(video, true)}
        >
          <Layers />
          本节回顾
        </button>
      )}
      <button
        className="tripleLink"
        title="视频、笔记和代码同时显示 · Alt + 5"
        onClick={() => pairLesson(video, "triple")}
      >
        <PanelsLeftBottom />
        三窗<span>课堂</span>
        <kbd>Alt 5</kbd>
      </button>
    </div>
  );
}
function ContinueLesson({ video }) {
  const draft = video.draft?.text?.trim();
  const returnAt = video.returnAt;
  const resume =
    Number.isSafeInteger(returnAt) &&
    returnAt >= 0 &&
    (!video.duration || returnAt <= video.duration);
  if (!draft && !resume) return null;
  return (
    <div className="lessonBreaks">
      {draft && (
        <button
          className="lessonDraft"
          title={"接着写速记 · " + draft}
          onClick={() => resumeLessonPoint(video, true)}
        >
          <FilePen />
          <strong>接着写速记</strong>
          {video.draft.at && <time>{video.draft.at}</time>}
          <span className="ell">{draft}</span>
          <ChevronRight />
        </button>
      )}
      {resume && (
        <button className="lessonBack" onClick={() => resumeLessonPoint(video)}>
          <Undo2 /> 回到刚才 <time>{clock(returnAt)}</time>
        </button>
      )}
    </div>
  );
}
function Courses({ w, initial, rememberList }) {
  const [search, find] = useState(initial?.search || ""),
    [filter, limit] = useState(initial?.filter || ""),
    [nav, setNav] = useState(false),
    [byName, sort] = useState(!!initial?.byName),
    [drop, hover] = useState(null),
    [pending, remember] = useState(null),
    [all, setAll] = useState(false);
  const query = useDeferredValue(search.trim().toLowerCase());
  const resumeResult = useRef(initial?.book),
    searchBox = useRef(null),
    rail = useRef(null),
    railButton = useRef(null),
    scroll = useRef(null);
  const { courses, files, owners, byCourse } = useMemo(studyIndex, [S.items]);
  const review = w.section === "review",
    compact = w.w < 650,
    drawer = compact && nav,
    railOpen = compact ? nav : !w.noSidebar;
  const course = courses.find(
    (c) => c.id === (review ? w.reviewCourse : w.section),
  );
  const parent = course?.id || "";
  const quick = lessonFor(item(w.quickReview));
  const single = quick;
  const episode = review && single && w.reviewCourse === "@episode";
  const reviewTarget =
    review &&
    quick &&
    (episode || (parent && studyCourse(quick.parent) === parent))
      ? quick.id
      : undefined;
  const today = day();
  const { cards, due, dueByCourse } = useMemo(() => {
    const cards = [],
      dueByCourse = new Map();
    let due = 0;
    for (const c of S.cards) {
      const src = item(c.sourceId);
      if (!src || trashed(src)) continue;
      const owner = owners.get(c.sourceId);
      if (
        episode
          ? src.id === quick.sourceId ||
            (src.sourceId === quick.sourceId && !!quick.sourceId) ||
            src.id === quick.id
          : !parent || parent === owner
      )
        cards.push(c);
      if (c.due <= today) {
        due++;
        if (owner) dueByCourse.set(owner, (dueByCourse.get(owner) || 0) + 1);
      }
    }
    return { cards, due, dueByCourse };
  }, [S.cards, owners, today, parent, episode, quick]);
  const rows = parent ? byCourse.get(parent) || empty : files;
  const { ordered, latest, done, groups, pendingLessons, next, sequence } =
    useMemo(() => {
      const recent = studyHistory();
      const ids = new Map(rows.map((f) => [f.id, f]));
      const recentFile = recent.map((id) => ids.get(id)).find(Boolean);
      const saved = lastClass(parent);
      const previous =
        saved && (!recentFile || lessonFor(recentFile)) ? saved : recentFile;
      const previousLesson = lessonFor(previous);
      const {
        pending: pendingLessons,
        next,
        sequence,
      } = studyCatalog(rows, parent, ids.get(previousLesson?.id) || previous);
      const sorted = [...rows].sort((a, b) => b.updated - a.updated);
      // Imported notebooks from older workspaces can predate reading history.
      const latest =
        next ||
        (!parent || !previous?.learned ? previous : null) ||
        sorted.find(
          (f) =>
            !f.learned && (parent || ["lecture", "notebook"].includes(f.type)),
        ) ||
        previous ||
        sorted.find(
          (f) => parent || ["lecture", "notebook"].includes(f.type),
        ) ||
        (parent && pendingLessons[0]) ||
        sorted[0];
      const groups = new Map();
      let done = 0;
      for (const f of rows) {
        if (f.learned) done++;
        const k = kind(f);
        groups.set(k, (groups.get(k) || 0) + 1);
      }
      if (pendingLessons.length)
        groups.set(
          "lecture",
          (groups.get("lecture") || 0) + pendingLessons.length,
        );
      if (byName) sorted.sort((a, b) => nameCompare.compare(a.name, b.name));
      return {
        ordered: sorted,
        latest,
        done,
        groups,
        pendingLessons,
        next,
        sequence,
      };
    }, [
      rows,
      parent,
      S.cfg.recentStudy,
      S.cfg.recentBook,
      S.cfg.lessonSets,
      S.cfg.courseMemory,
      byName,
    ]);
  const pairedVideo = lessonFor(latest);
  const resumable =
    pairedVideo && (!parent || owners.get(pairedVideo.id) === parent)
      ? pairedVideo
      : null;
  const videoProgress = !!(parent && (resumable || latest?.catalog));
  const totalFiles = rows.length + pendingLessons.length;
  const lessonCount = videoProgress ? groups.get("lecture") : totalFiles;
  const completed = videoProgress
    ? rows.reduce((n, f) => n + Number(f.type === "lecture" && !!f.learned), 0)
    : done;
  const appIcon =
    resumable || latest?.catalog ? "lecture" : latest?.type || "folder";
  const selected = groups.has(filter) ? filter : "";
  const findResults = (value) => {
    const found = ordered.filter(
      (f) => (!selected || kind(f) === selected) && matches(f, value),
    );
    if (!selected || selected === "lecture") {
      for (const f of pendingLessons) if (matches(f, value)) found.push(f);
      if (byName) found.sort((a, b) => nameCompare.compare(a.name, b.name));
      else if (selected === "lecture")
        found.sort(
          (a, b) =>
            (sequence.get(a.id) ?? sequence.size) -
            (sequence.get(b.id) ?? sequence.size),
        );
    }
    return found;
  };
  const results = useMemo(
    () => findResults(query),
    [ordered, pendingLessons, query, selected, byName, sequence],
  );
  const openResult = React.useCallback(
    (f) => {
      if (f.type === "notebook" && (search.trim() || selected || byName))
        rememberList({ book: f.id, parent, search, filter: selected, byName });
      openLesson(f);
    },
    [search, selected, byName, parent, rememberList],
  );
  const focusAfterSearch = useRef(null);
  React.useLayoutEffect(() => {
    const target = focusAfterSearch.current;
    if (target === null || query !== target) return;
    focusAfterSearch.current = null;
    if (document.activeElement === searchBox.current && active() === "notebook")
      scroll.current?.querySelector(".learnFile")?.focus();
  }, [query]);
  const chooseResult = (focus) => {
    // If the user presses Enter before deferred filtering finishes, resolve
    // the current text instead of opening a row from the previous query.
    const now = search.trim().toLowerCase();
    const top = (now === query ? results : findResults(now))[0];
    if (!top) return;
    if (focus) {
      if (now !== query) focusAfterSearch.current = now;
      else scroll.current?.querySelector(".learnFile")?.focus();
    } else openResult(top);
  };
  const reset = () => {
    find("");
    limit("");
    setNav(false);
    setAll(false);
    if (scroll.current) scroll.current.scrollTop = 0;
  };
  const focusRailButton = () =>
    requestAnimationFrame(() => {
      if (active() === "notebook" && !S.overlay && !S.dialog)
        railButton.current?.focus({ preventScroll: true });
    });
  const closeDrawer = () => {
    setNav(false);
    focusRailButton();
  };
  const toggleRail = () => {
    if (!compact) return windowPatch("notebook", { noSidebar: !w.noSidebar });
    if (drawer) closeDrawer();
    else setNav(true);
  };
  const go = (section, reviewCourse = "") => {
    if (drawer) focusRailButton();
    reset();
    windowPatch("notebook", { section, reviewCourse, expandRecap: null });
  };
  useEffect(() => {
    if (w.expandRecap && w.quickReview) reset();
  }, [w.expandRecap]);
  useEffect(() => {
    if (!compact) setNav(false);
  }, [compact]);
  React.useLayoutEffect(() => {
    if (!drawer) return;
    const current = rail.current?.querySelector(".learnNav.selected");
    current?.focus();
    const outside = (e) => {
      if (e.target.closest(".studyRailShield")) return closeDrawer();
      if (!rail.current?.contains(e.target) && !S.dialog && !S.overlay)
        setNav(false);
    };
    const dismiss = (e) => {
      if (
        e.key === "Escape" &&
        !e.isComposing &&
        active() === "notebook" &&
        !S.dialog &&
        !S.overlay
      ) {
        e.preventDefault();
        e.stopPropagation();
        closeDrawer();
      }
    };
    window.addEventListener("keydown", dismiss, true);
    window.addEventListener("pointerdown", outside, true);
    return () => {
      window.removeEventListener("keydown", dismiss, true);
      window.removeEventListener("pointerdown", outside, true);
    };
  }, [drawer]);
  const railKeys = (e) => {
    if (!plainStudyKey(e)) return;
    if (e.key === "Tab" && drawer) {
      const buttons = [...rail.current.querySelectorAll("button:enabled")];
      if (e.target === (e.shiftKey ? buttons[0] : buttons.at(-1))) {
        e.preventDefault();
        (e.shiftKey ? buttons.at(-1) : buttons[0])?.focus();
      }
      return;
    }
    if (e.target.matches(".learnNav"))
      stepButtons(e, "vertical", { selector: ".learnNav:not(.sampleLink)" });
  };
  useEffect(() => {
    if (!scroll.current) return;
    const resume = resumeResult.current;
    resumeResult.current = null;
    if (resume && active() === "notebook" && !S.dialog && !S.overlay) {
      const row = [...scroll.current.querySelectorAll(".learnFile")].find(
        (el) => el.dataset.study === resume,
      );
      if (row) {
        row.focus({ preventScroll: true });
        row.scrollIntoView({ block: "nearest" });
        return;
      }
    }
    scroll.current.scrollTop = 0;
  }, [query, selected, byName]);
  useEffect(() => {
    function focusSearch(e) {
      if (
        active() !== "notebook" ||
        S.dialog ||
        S.overlay ||
        !e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        e.isComposing ||
        e.key.toLowerCase() !== "f"
      )
        return;
      e.preventDefault();
      const focus = () => {
        if (active() !== "notebook" || S.dialog || S.overlay) return;
        searchBox.current?.focus();
        searchBox.current?.select();
      };
      // Only the overlaid drawer makes the search input inert. Everywhere
      // else focus synchronously so rapid Down / Enter stays on the result.
      if (searchBox.current?.closest("[inert]")) {
        setNav(false);
        requestAnimationFrame(focus);
      } else focus();
    }
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);
  const newCourse = async () => {
    const name = await ask(
      "新建课程",
      "未命名课程",
      "课程会有独立文件夹，用来存放讲义、笔记、视频和代码。",
    );
    if (name) go(add("folder", name, "", { course: true }));
  };
  const createNote = () => {
    const names = new Set(
      rows.filter((f) => f.type === "notes").map((f) => f.name),
    );
    let name = "课堂笔记",
      num = 2;
    while (names.has(name)) name = "课堂笔记 " + num++;
    openStudy(
      add("notes", name, parent, {
        text:
          "# " +
          (course?.name || name) +
          "\n\n## 本节目标\n\n## 课堂记录\n\n## 疑问与练习\n\n## 一句话总结\n",
      }),
    );
  };
  const upload = (files, dest = parent, open = false) => {
    if (dest && (!item(dest) || trashed(item(dest))))
      return toast("课程已移走，请重新选择");
    go(dest);
    return ingest(files, dest, open).catch((e) => toast(e.message));
  };
  const addFiles = () => pick((files) => upload(files));
  function dragTo(dest) {
    const supported = (e) =>
      e.dataTransfer.types.some(
        (t) => t === "Files" || t === "application/x-nexus",
      );
    return {
      onDragOver(e) {
        if (!supported(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = e.dataTransfer.types.includes("Files")
          ? "copy"
          : "move";
        hover(dest);
      },
      onDragLeave(e) {
        if (!e.currentTarget.contains(e.relatedTarget)) hover(null);
      },
      onDrop(e) {
        if (!supported(e)) return;
        e.preventDefault();
        e.stopPropagation();
        hover(null);
        const id = e.dataTransfer.getData("application/x-nexus");
        if (!id) return upload([...e.dataTransfer.files], dest);
        const f = item(id);
        if (!f || trashed(f) || f.type === "folder")
          return toast("请拖入文件，文件夹可以在「文件」中整理");
        if (!dest) return toast("请拖到左侧具体课程名上");
        if (f.parent === dest) return toast("这份资料已经在课程内");
        remember({ id, from: f.parent, to: dest, name: f.name });
        patch(id, { parent: dest });
        go(dest);
      },
    };
  }
  const undo = () => {
    const f = item(pending.id),
      prev = item(pending.from);
    if (
      f &&
      f.parent === pending.to &&
      (!pending.from || (prev && !trashed(prev)))
    )
      patch(f.id, { parent: pending.from });
    else toast("文件或原文件夹位置已更改");
    remember(null);
  };
  const currentDue = dueByCourse.get(parent) || 0;
  const intro = !course && !latest && !rows.length;
  const keyboard = (e) => {
    if (
      e.isComposing ||
      e.nativeEvent.isComposing ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      !e.target.matches(".learnFile")
    )
      return;
    if (!["ArrowUp", "ArrowDown", "Home", "End", "Escape"].includes(e.key))
      return;
    e.preventDefault();
    e.stopPropagation();
    const buttons = [...scroll.current.querySelectorAll(".learnFile")];
    const index = buttons.indexOf(e.target);
    if (e.key === "Escape" || (e.key === "ArrowUp" && !index)) {
      searchBox.current?.focus();
      searchBox.current?.select();
      return;
    }
    const target =
      e.key === "Home"
        ? buttons[0]
        : e.key === "End"
          ? buttons.at(-1)
          : buttons[index + (e.key === "ArrowDown" ? 1 : -1)];
    target?.focus();
  };
  return (
    <div
      className={
        "learnHub" +
        (compact ? " small" : "") +
        (drawer ? " navOpen" : "") +
        (!compact && w.noSidebar ? " railClosed" : "")
      }
    >
      {drawer && <div className="studyRailShield" aria-hidden="true" />}
      <aside
        id="study-courses"
        ref={rail}
        role="navigation"
        aria-label="课程导航"
        hidden={!railOpen}
        onKeyDown={railKeys}
      >
        {drawer && (
          <button
            className="studyBack"
            data-toggle-sidebar=""
            aria-expanded={true}
            onClick={closeDrawer}
          >
            <PanelLeft />
            返回学习中心
          </button>
        )}
        <button
          className={"learnNav" + (!course && !review ? " selected" : "")}
          aria-current={!course && !review ? "page" : undefined}
          onClick={() => go("")}
        >
          <Clock3 />
          最近学习
        </button>
        <button
          className={"learnNav" + (review ? " selected" : "")}
          aria-current={review ? "page" : undefined}
          onClick={() => go("review")}
        >
          <Layers />
          复习卡{due > 0 && <span className="learnCount">{due}</span>}
        </button>
        <div className="learnSection">
          <span>我的课程</span>
          <button title="添加课程" onClick={newCourse}>
            <Plus />
          </button>
        </div>
        <div className="learnFolders">
          {courses.map((f) => (
            <div key={f.id} className="courseRow" {...dragTo(f.id)}>
              <button
                className={
                  "learnNav" +
                  (course?.id === f.id && !review ? " selected" : "") +
                  (drop === f.id ? " isDrop" : "")
                }
                title={f.name}
                aria-current={
                  course?.id === f.id && !review ? "page" : undefined
                }
                onClick={() => go(f.id)}
              >
                <Folder />
                <span className="ell">{f.name}</span>
                {dueByCourse.has(f.id) && (
                  <span className="learnCount" title="今日待复习">
                    {dueByCourse.get(f.id)}
                  </span>
                )}
              </button>
              <ResumeCourse course={f} />
            </div>
          ))}
          {!courses.length && (
            <p className="studyNoCourses">
              点「+」创建课程，集中存放讲义、笔记和练习。
            </p>
          )}
        </div>
        {(!intro || review || compact) && (
          <button className="learnNav sampleLink" onClick={startExample}>
            <GraduationCap />
            {review || course || latest ? "打开示例课" : "示例课程"}
            <ArrowUpRight />
          </button>
        )}
      </aside>
      <section inert={drawer} {...(!review ? dragTo(parent) : {})}>
        <div className="learnHeader" data-lesson-id={reviewTarget}>
          <button
            ref={railButton}
            className="learnRailButton"
            data-toggle-sidebar=""
            title="课程列表"
            aria-label={railOpen ? "隐藏课程列表" : "显示课程列表"}
            aria-controls="study-courses"
            aria-keyshortcuts="Control+Shift+S"
            aria-expanded={railOpen}
            onClick={toggleRail}
          >
            <PanelLeft />
          </button>
          {w.quickReview && w.file && (
            <button
              className="returnPractice"
              title="返回练习，保留 Python 变量"
              onClick={() => show("notebook", w.file)}
            >
              <FileCode2 />
              <span>返回练习</span>
            </button>
          )}
          <strong className="ell">
            {review ? "复习卡" : course?.name || "学习中心"}
          </strong>
          {course && !review && (
            <>
              <button title="重命名课程" onClick={() => rename(course)}>
                <Pencil />
              </button>
              <button title="在文件中打开" onClick={() => openFile(parent)}>
                <FolderOpen />
              </button>
            </>
          )}
          {review && (courses.length > 0 || single) && (
            <select
              aria-label="按课程复习"
              value={episode ? "@episode" : parent}
              onChange={(e) => go("review", e.target.value)}
            >
              <option value="">所有课程</option>
              {single && <option value="@episode">本节视频</option>}
              {courses.map((c) => (
                <option value={c.id} key={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <div className="flex" />
          <label className="learnSearch">
            <Search />
            <input
              type="text"
              ref={searchBox}
              value={search}
              title="搜索名称或正文 (Ctrl + F)"
              placeholder={review ? "搜索卡片" : "搜索资料"}
              aria-label={review ? "搜索卡片" : "搜索资料"}
              aria-keyshortcuts="Control+F"
              onChange={(e) => find(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.nativeEvent.isComposing ||
                  e.ctrlKey ||
                  e.altKey ||
                  e.metaKey
                )
                  return;
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  find("");
                  e.currentTarget.blur();
                } else if (
                  (e.key === "Enter" || e.key === "ArrowDown") &&
                  !review
                ) {
                  e.preventDefault();
                  chooseResult(e.key === "ArrowDown");
                }
              }}
            />
            {!search && <kbd>Ctrl F</kbd>}
            {search && (
              <button
                title="清空搜索"
                onClick={() => {
                  find("");
                  searchBox.current?.focus();
                }}
              >
                <X />
              </button>
            )}
          </label>
        </div>
        {review ? (
          <StudyReview
            key={episode ? quick.id : parent}
            lesson={reviewTarget ? quick : null}
            expandRecap={episode ? w.expandRecap : null}
            course={course}
            cards={cards}
            createNote={createNote}
            search={query}
            all={all}
            setAll={setAll}
          />
        ) : (
          <>
            <div className="learnScroll" ref={scroll} onKeyDown={keyboard}>
              {!query && (
                <>
                  {course || latest ? (
                    <div className="studySpotlight" data-kind={appIcon}>
                      <div className="learnBanner studyResume">
                        <span className="studyEmblem">
                          <AppIcon id={appIcon} size={61} />
                        </span>
                        <div>
                          <small>
                            {course
                              ? "课程进度 · " +
                                completed +
                                " / " +
                                lessonCount +
                                (videoProgress ? " 集" : "")
                              : next
                                ? "下一集"
                                : "最近打开"}
                          </small>
                          <h2 title={resumable?.name || latest?.name}>
                            {resumable?.name ||
                              latest?.name ||
                              "把课件拖到这里"}
                          </h2>
                          {latest ? (
                            <p>
                              {description(resumable || latest)}
                              {resumable &&
                                classLabel(resumable) &&
                                "　·　" + classLabel(resumable)}
                              {resumable &&
                                resumable.markers.length > 0 &&
                                "　·　" +
                                  resumable.markers.length +
                                  " 个时间点"}
                              {!latest.catalog &&
                                !resumable &&
                                "　·　" + date(latest.updated) + " 更新"}
                            </p>
                          ) : (
                            <p>支持 PDF、PPTX、笔记和 .ipynb</p>
                          )}
                        </div>
                        {course && lessonCount > 0 && (
                          <span
                            className="studyRing"
                            style={{
                              "--learnDone":
                                (100 * completed) / (lessonCount || 1) + "%",
                            }}
                          >
                            <b>
                              {completed && completed * 100 < lessonCount
                                ? "<1"
                                : Math.floor((100 * completed) / lessonCount)}
                              %
                            </b>
                          </span>
                        )}
                        <button
                          onClick={() =>
                            latest
                              ? openLesson(resumable || latest)
                              : addFiles()
                          }
                        >
                          {next
                            ? "继续下一集"
                            : latest
                              ? "继续学习"
                              : "导入课件"}
                          <ArrowRight />
                        </button>
                      </div>
                      {resumable && <ContinueLesson video={resumable} />}
                      {resumable && (
                        <ClassModes
                          video={resumable}
                          standalone={resumable === latest}
                        />
                      )}
                    </div>
                  ) : (
                    <div className="learnBanner intro">
                      <div>
                        <small>示例课程　·　Python</small>
                        <h2>一周的学习趋势</h2>
                        <p>用 7 天的学习记录，画出第一张折线图。</p>
                        <button onClick={startExample}>
                          打开示例课
                          <ArrowRight />
                        </button>
                      </div>
                      <GraphArt />
                    </div>
                  )}
                  <div className="learnActions">
                    <button
                      onClick={() =>
                        show("lecture", "", {
                          parent,
                          prefill: "",
                          suggested: "",
                          stamp: Date.now(),
                        })
                      }
                    >
                      <TvMinimalPlay />B 站课程
                    </button>
                    <button onClick={createNote}>
                      <FilePen />
                      课堂笔记
                    </button>
                    <button onClick={() => makeBook({ parent })}>
                      <FileCode2 />
                      新建笔记本
                    </button>
                    <button
                      onClick={() =>
                        pick(
                          (files) => upload(files, parent, true),
                          ".ipynb",
                          false,
                        )
                      }
                    >
                      <FileUp />
                      导入 .ipynb
                    </button>
                  </div>
                </>
              )}
              <div className="learnRowHead">
                <h3>{query ? "搜索结果" : course ? "课程资料" : "最近学习"}</h3>
                {!!results.length && (
                  <small aria-live="polite" className="studyResultCount">
                    {results.length}
                  </small>
                )}
                <div className="flex" />
                {course ? (
                  <>
                    <button
                      title="仅复习这门课程"
                      onClick={() => go("review", parent)}
                    >
                      <Layers />
                      {currentDue ? "复习 " + currentDue + " 张" : "课程复习"}
                    </button>
                    <button
                      title="整份文件夹导入课程"
                      aria-label="导入文件夹"
                      onClick={() =>
                        pick((files) => upload(files), "", true, true)
                      }
                    >
                      <FolderInput />
                    </button>
                    <button title="添加资料" onClick={addFiles}>
                      <FilePlus2 />
                      添加资料
                    </button>
                  </>
                ) : (
                  <>
                    {!intro && (
                      <button title="添加学习资料" onClick={addFiles}>
                        <FilePlus2 />
                        添加资料
                      </button>
                    )}
                    <button onClick={newCourse}>
                      <Plus />
                      新建课程
                    </button>
                  </>
                )}
              </div>
              {!!totalFiles && (
                <div className="studyFilters">
                  <div
                    role="group"
                    aria-label="资料类型"
                    onKeyDown={(event) =>
                      stepButtons(event, "horizontal", { activate: true })
                    }
                  >
                    {[
                      ["", "全部"],
                      ...Object.entries(kinds).filter(([key]) =>
                        groups.has(key),
                      ),
                    ].map(([key, label]) => (
                      <button
                        key={key}
                        aria-pressed={key === selected}
                        tabIndex={key === selected ? 0 : -1}
                        onClick={() => limit(key)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    title={
                      byName
                        ? selected === "lecture"
                          ? "按目录排序"
                          : "按更新时间排序"
                        : "按名称排序"
                    }
                    aria-label={
                      byName
                        ? selected === "lecture"
                          ? "按目录排序"
                          : "按更新时间排序"
                        : "按名称排序"
                    }
                    onClick={() => sort(!byName)}
                  >
                    {byName ? <ArrowDownAZ /> : <ArrowDownWideNarrow />}
                  </button>
                </div>
              )}
              {pending?.to === parent && (
                <div className="studyMove">
                  <span className="ell">已移入「{pending.name}」</span>
                  <div className="flex" />
                  <button onClick={undo}>
                    <Undo2 />
                    撤销移动
                  </button>
                  <button title="关闭提示" onClick={() => remember(null)}>
                    <X />
                  </button>
                </div>
              )}
              {!results.length ? (
                query || selected ? (
                  <div className="learnBlank studyNoResults">
                    <ListFilter />
                    <b>没有找到匹配的资料</b>
                    <button
                      onClick={() => {
                        reset();
                        searchBox.current?.focus();
                      }}
                    >
                      清空搜索与筛选
                    </button>
                  </div>
                ) : (
                  <button className="studyImport" onClick={addFiles}>
                    <span className="studyImportIcon">
                      <BookOpen />
                      <ArrowUpFromLine />
                    </span>
                    <b>
                      {course ? "把资料拖到这里" : "导入你的第一份学习资料"}
                    </b>
                    <span>
                      {course
                        ? "文件将保存在这门课程下"
                        : "拖入 PDF、PPTX、笔记或 Python 笔记本"}
                    </span>
                    <span className="pickStudy">
                      选择文件 <ChevronRight />
                    </span>
                  </button>
                )
              ) : (
                <StudyRows
                  rows={results}
                  resumeId={initial?.book}
                  key={[selected, query, byName, parent].join("-")}
                >
                  {(f) => (
                    <StudyFile
                      key={f.id}
                      f={f}
                      openResult={
                        f.type === "notebook" ? openResult : openLesson
                      }
                      course={parent}
                      owner={item(f.parent)?.name}
                    />
                  )}
                </StudyRows>
              )}
            </div>
            {drop === parent && (
              <div className="learnDrop">
                <FilePlus2 />
                <b>{course ? "放入「" + course.name + "」" : "导入学习资料"}</b>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
const StudyFile = React.memo(function StudyFile({
  f,
  course,
  owner,
  openResult,
}) {
  if (f.catalog)
    return (
      <div className="learnRow">
        <button
          className="learnFile"
          data-study={f.id}
          onClick={() => openLesson(f)}
          title={f.name}
        >
          <span className="studyGlyph lecture">
            <TvMinimalPlay />
          </span>
          <span className="ell">
            {f.name}
            <small>{description(f)}</small>
          </span>
        </button>
        <small>未打开</small>
        <button title="打开这一集" onClick={() => openLesson(f)}>
          <ChevronRight />
        </button>
      </div>
    );
  const type = kind(f);
  const Icon = f.format === "pptx" ? Presentation : icons[type];
  function preview() {
    ui({
      target: f.id,
      overlay: "peek",
      fromStudy: true,
      peekSearch: null,
      peekOrder: [
        ...document.querySelectorAll(".learnHub .learnFile[data-study]"),
      ]
        .map((el) => el.dataset.study)
        .filter((id) => item(id)),
    });
  }
  return (
    <div className={"learnRow" + (f.learned ? " learned" : "")}>
      <button
        draggable="true"
        onDragStart={(e) => {
          e.dataTransfer.setData("application/x-nexus", f.id);
          e.dataTransfer.effectAllowed = "move";
        }}
        className="learnFile"
        data-study={f.id}
        onKeyDown={(e) => {
          if (e.key === " " && plainStudyKey(e)) {
            e.preventDefault();
            e.stopPropagation();
            preview();
          }
        }}
        onClick={() => openResult(f)}
        title={f.name}
      >
        <span className={"studyGlyph " + type}>
          <Icon />
        </span>
        <span className="ell">
          {f.name}
          <small>
            {description(f)}
            {course && f.parent === course ? "" : "　·　" + (owner || "桌面")}
          </small>
        </span>
      </button>
      <small>{date(f.updated)}</small>
      {course && (
        <button
          title={f.learned ? "标记未完成" : "标记已学完"}
          onClick={() => patch(f.id, { learned: !f.learned })}
        >
          {f.learned ? <CheckCircle2 color="#17af77" /> : <Circle />}
        </button>
      )}
      <button title="快速查看 (空格)" onClick={preview}>
        <Eye />
      </button>
    </div>
  );
});
function GraphArt() {
  // The same seven observations as the introductory notebook.
  const minutes = [25, 40, 30, 55, 50, 70, 65];
  const points = minutes.map((value, i) => [16 + i * 38, 96 - value]);
  const path = "M" + points.map((p) => p.join(" ")).join(" L");
  return (
    <svg
      className="graphArt"
      viewBox="0 0 260 121"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="study-curve" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".19" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[16, 36, 56, 76, 96].map((y) => (
        <path key={y} d={"M16 " + y + "h228"} stroke="var(--line)" />
      ))}
      <path d={path + "V96H16Z"} fill="url(#study-curve)" />
      <path
        d={path}
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.map(([x, y], i) => (
        <g key={x}>
          <circle
            cx={x}
            cy={y}
            r="3.8"
            fill="var(--sheet)"
            stroke="currentColor"
            strokeWidth="2.5"
          />
          <text
            x={x}
            y="114"
            textAnchor="middle"
            fontSize="11"
            fill="var(--muted)"
          >
            {"一二三四五六日"[i]}
          </text>
        </g>
      ))}
    </svg>
  );
}
