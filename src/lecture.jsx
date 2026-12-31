import {
  focusStep,
  plainStudyKey,
  stepButtons,
  stepKey,
} from "./studyNavigation";
import React, { useEffect, useLayoutEffect, useState, useRef } from "react";
import {
  S,
  active,
  config,
  ui,
  item,
  openFile,
  add,
  ask,
  patch,
  show,
  toast,
  list,
  trashed,
  windowPatch,
  uid,
  update,
} from "./model";
import {
  clock,
  readTime,
  parseVideo,
  playerLink,
  originalLink,
} from "./videoLinks";
import {
  visitVideo as visit,
  makeBook,
  makeCard,
  openLessonReview,
} from "./learning";
import { CourseShelf, DirectoryPane, LoginButton } from "./courseShelf";
import { applyClassSettings, resumeClass } from "./courseMemory";
import { directoryFor, inDirectory, videoId } from "./videoDirectory";
import {
  Layers,
  FileCode2,
  BookmarkPlus,
  Check,
  ChevronLeft,
  ExternalLink,
  Plus,
  BookOpenText,
  Bookmark,
  RefreshCw,
  SkipBack,
  SkipForward,
  MonitorPlay,
  Globe,
  PanelRight,
  NotebookPen,
  Trash2,
  Play,
  Copy,
  TimerReset,
  Ellipsis,
  ListVideo,
  AlertCircle,
  Maximize,
  PanelsTopLeft,
  RotateCcw,
  RotateCw,
  PlayCircle,
  Undo2,
  X,
  SquareCode,
} from "lucide-react";
import "./lecture.css";
import "./lessonFlow.css";
import {
  pairedBook,
  resolveExercise,
  selectedExercise,
} from "./lessonExercise";
import { ClassControl } from "./ClassControls";
import { isClassGroup, captureSpace, changeLayout } from "./classLayout";

function noteOf(video) {
  const note = item(video.sourceId);
  return note?.type === "notes" && !trashed(note) ? note : null;
}
function newNote(v) {
  const id = add("notes", v.name + " · 随堂笔记", v.parent, {
    lectureId: v.id,
    text: "# " + v.name + "\n\n",
  });
  patch(v.id, { sourceId: id });
  return item(id);
}
// Keep the same player and guest session when moving between the three study
// windows. Window state is transient, lesson content stays in the workspace.
export function pairLesson(video, target, explicit = false, preferredBook) {
  const v = item(video?.id);
  if (
    !v ||
    v.type !== "lecture" ||
    trashed(v) ||
    !["notes", "notebook", "triple"].includes(target)
  )
    return;
  const prior = S.wins.find((win) => win.id === "lecture");
  if (
    !explicit &&
    prior?.file === v.id &&
    isClassGroup() &&
    target !== "triple" &&
    prior.classFiles.notes === v.sourceId
  ) {
    show(
      target,
      prior.classFiles[target],
      prior.classFloating ? {} : { max: false, tile: "right" },
    );
    return;
  }
  const three = target === "triple";
  if (prior?.file !== v.id || prior.min || prior.space !== S.space) {
    if (prior?.file !== v.id) applyClassSettings(v);
    visit(v, undefined, { resumeStudy: false });
  } else if (active() !== "lecture") show("lecture");
  const w = S.wins.find((win) => win.id === "lecture");
  const n = noteOf(v) || newNote(v);
  const layout = w.lessonLayout || {
    x: w.x,
    y: w.y,
    w: w.w,
    h: w.h,
    tile: w.tile || null,
    max: !!w.max,
    wide: !!w.wide,
  };
  windowPatch("lecture", {
    max: false,
    tile: "left",
    wide: true,
    lessonLayout: layout,
    lessonPair: target,
    resumeBlocked: false,
    classFloating: false,
  });
  if (target === "notes" || three)
    show("notes", n.id, { max: false, tile: "right" });
  if (target !== "notes") {
    const current = S.wins.find((win) => win.id === "notebook")?.file;
    const books = list("notebook").filter((b) => b.sourceId === n.id);
    const book =
      books.find((b) => b.id === preferredBook) ||
      books.find((b) => b.id === current) ||
      books.sort((a, b) => b.updated - a.updated)[0];
    if (book) openFile(book.id);
    else
      makeBook({
        name: v.name + " · 练习",
        sourceId: n.id,
        markdown:
          "## 随堂练习\n\n" +
          (v.name.length > 38 ? v.name.slice(0, 38) + "…" : v.name),
      });
  }
  if (target !== "notes")
    windowPatch("notebook", { max: false, tile: "right" });
  if (three) {
    const notebook = S.wins.find((win) => win.id === "notebook")?.file;
    windowPatch("lecture", { classFiles: { notes: n.id, notebook } });
    show("notes");
  } else windowPatch("lecture", { classFiles: null });
}
// Seeking a bookmark should not rebuild the lesson layout or unload a kernel.
export function seekLessonClip(video, position) {
  const lesson = item(video?.id);
  if (
    lesson?.type !== "lecture" ||
    trashed(lesson) ||
    !Number.isSafeInteger(position) ||
    position < 0 ||
    position >= 604800
  )
    return;
  const player = S.wins.find((w) => w.id === "lecture");
  if (
    player?.file !== lesson.id ||
    player.min ||
    player.space !== S.space ||
    (active() === "notebook" &&
      S.wins.some((w) => w.id === "notebook" && !w.file && !w.quickReview))
  ) {
    return visit(lesson, position, { resumeStudy: true, replayClip: true });
  }
  if (player.lessonLayout && !S.appFull) {
    ui({ overlay: "" });
    windowPatch("lecture", {
      jump: position,
      replayClip: true,
      stamp: uid(),
      resumeStudy: false,
    });
    toast("已定位到 " + clock(position));
    return;
  }
  returnToLesson(lesson, position);
}

// Returning from a detour should keep the mounted lesson and its layout.
// If the player was closed during a break, restore the saved course instead.
export function resumeLessonPoint(video, draft = false) {
  const v = item(video?.id);
  if (v?.type !== "lecture" || trashed(v)) return;
  const player = S.wins.find((w) => w.id === "lecture");
  const mounted =
    player?.file === v.id && !player.min && player.space === S.space;
  const inHub =
    active() === "notebook" &&
    S.wins.some((w) => w.id === "notebook" && !w.file && !w.quickReview);
  let at = draft ? readTime(v.draft?.at) : v.returnAt;
  if (
    !Number.isSafeInteger(at) ||
    at < 0 ||
    at >= 604800 ||
    (v.duration && at > v.duration)
  )
    at = null;
  if (!draft) patch(v.id, { returnAt: null });
  visit(item(v.id), at, {
    resumeStudy: !mounted || inHub,
    replayClip: draft,
    resumeCapture: draft,
  });
}

export function ExerciseLink({ video, marker, compact = false }) {
  const found = resolveExercise(video, marker?.exercise);
  if (!found) return null;
  const title = "定位练习 · 第 " + found.number + " 单元";
  const open = () => {
    const v = item(video.id);
    const ref = v?.markers?.find((m) => m.id === marker.id)?.exercise;
    const target = resolveExercise(v, ref);
    if (!target) return toast("原练习已移除或更改");
    const current = S.wins.find((w) => w.id === "notebook");
    if (
      current?.file !== target.book.id &&
      document.querySelector('.win[data-app="notebook"] .nbCell.running')
    )
      return toast("另一个练习正在运行，结束后再切换");
    const player = S.wins.find((w) => w.id === "lecture");
    const beside =
      player?.file === v.id && player.space === S.space && !player.min;
    if (
      beside &&
      player.lessonPair === "triple" &&
      (!isClassGroup() || player.classFiles?.notebook !== target.book.id)
    )
      pairLesson(v, "triple", true, target.book.id);
    else if (
      beside &&
      !(isClassGroup() && player.classFiles.notebook === target.book.id)
    )
      pairLesson(v, "notebook", true, target.book.id);
    // Sending the existing ID focuses the original editor. It never copies,
    // runs, or replaces a cell, even after reordering or restoring a backup.
    if (target.book.position !== target.cell.id)
      patch(target.book.id, { position: target.cell.id });
    show("notebook", target.book.id, {
      practiceCell: { file: target.book.id, id: target.cell.id },
    });
  };
  return (
    <button
      className="lessonCodeJump"
      title={title}
      aria-label={title}
      onClick={open}
    >
      <SquareCode />
      {!compact && <span>单元 {found.number}</span>}
    </button>
  );
}
export async function markerCard(video, m, available = () => true) {
  const question = /[?？]$/.test(m.body.trim());
  const text = await ask(
    question ? "填写复习卡答案" : "为这段笔记出一道题",
    "",
    clock(m.at) +
      "　" +
      m.body.slice(0, 130) +
      (m.body.length > 130 ? "…" : ""),
  );
  const v = item(video.id);
  if (
    !text ||
    !available() ||
    !v ||
    trashed(v) ||
    !v.markers?.some((r) => r.id === m.id)
  )
    return;
  const src = noteOf(v) || newNote(v);
  const q = question ? m.body : text;
  if (
    S.cards.some(
      (c) =>
        c.sourceId === src.id && c.videoAt === m.at && c.question === q.trim(),
    )
  )
    return toast("这个时间点已有同题复习卡");
  return makeCard({
    sourceId: src.id,
    videoAt: m.at,
    markerId: m.id,
    question: q,
    answer: question ? text : m.body,
  });
}
export function returnToLesson(video, position) {
  const v = item(video?.id);
  if (!v || v.type !== "lecture" || trashed(v)) return;
  const w = S.wins.find((win) => win.id === "lecture");
  const timed = Number.isInteger(position);
  if (w?.file !== v.id) applyClassSettings(v);
  visit(v, timed ? position : undefined, {
    tab: timed ? "marks" : "",
    replayClip: timed,
    resumeStudy: false,
  });
  windowPatch("lecture", {
    ...w?.lessonLayout,
    ...(timed ? { wide: false } : {}),
    lessonLayout: null,
    lessonPair: null,
    classFiles: null,
    resumeBlocked: false,
    classFloating: false,
  });
}
export function start(info, parent, name, dir, options = {}) {
  const exists = list("lecture").find(
    (v) =>
      v.videoKey === info.videoKey &&
      v.part === info.part &&
      v.parent === parent,
  );
  const state = { tab: dir ? "directory" : "", resumeStudy: true, ...options };
  if (exists) {
    if (dir && exists.directory !== dir.id)
      patch(exists.id, { directory: dir.id });
    return visit(item(exists.id), info.position || undefined, state);
  }
  const label =
    name || info.videoKey + (info.part > 1 ? " · P" + info.part : "");
  const id = add("lecture", label, parent, {
    videoKey: info.videoKey,
    part: info.part,
    position: info.position || 0,
    ...(info.duration ? { duration: info.duration } : {}),
    markers: [],
    autoName: !name,
    directory: dir?.id,
  });
  if (!dir) newNote(item(id));
  visit(item(id), undefined, state);
}
export function LectureLinks({ note }) {
  const video = item(note.lectureId);
  if (!video || video.type !== "lecture" || trashed(video)) return null;
  return (
    <div className="lecLinks">
      <button
        title={"回到视频 · " + video.name}
        onClick={() => returnToLesson(video)}
      >
        <Play size={13} fill="currentColor" />
        <span>继续看课</span>
      </button>
      {video.markers.length > 0 && (
        <div
          className="lecPointTrack"
          onWheel={(event) => {
            if (event.deltaX || event.ctrlKey || event.shiftKey) return;
            const el = event.currentTarget;
            if (el.scrollWidth > el.clientWidth) el.scrollLeft += event.deltaY;
          }}
        >
          {video.markers.map((m) => (
            <span className="lecLinkGroup" key={m.id}>
              <button
                title={m.body}
                onClick={() => seekLessonClip(video, m.at)}
              >
                {clock(m.at)}
              </button>
              <ExerciseLink video={video} marker={m} compact />
            </span>
          ))}
        </div>
      )}
      {video.markers.length > 1 && (
        <button
          className="lecAllPoints"
          title={"查看本节全部 " + video.markers.length + " 个时间点"}
          onClick={() => openLessonReview(video, true)}
        >
          <ListVideo size={14} />
          {video.markers.length}
        </button>
      )}
    </div>
  );
}

// Ask the player to use its own full-screen state. Keeping the same guest
// preserves playback, keyboard controls and the lesson's pre-existing layout.
export function requestLectureScreen() {
  const el = document.querySelector(
    '.lecPlayer[data-player-state="ready"] .lecMedia webview',
  );
  if (!el?.getClientRects().length || !window.desktop) return false;
  el.focus();
  el.executeJavaScript(
    `(()=>{
    const player = document.querySelector("video")?.closest(".bpx-player-container")
    if (!player || !document.fullscreenEnabled) return false
    const button = player.querySelector(".bpx-player-ctrl-full")
    if (button) button.click()
    else return player.requestFullscreen().then(()=>true)
    return true
  })()`,
    true,
  )
    .then((ok) => {
      if (!ok) toast("请从播放器右下角进入全屏");
    })
    .catch(() => toast("请从播放器右下角进入全屏"));
  return true;
}

// Installed once per external-player document, in the webview only. Let the
// website handle pause, double-click, controls and any dialogs first.
function enableResume() {
  if (
    location.origin !== "https://player.bilibili.com" ||
    location.pathname !== "/player.html"
  )
    return;
  const page = location.href;
  let timer;
  const cancel = () => clearTimeout(timer);
  for (const type of [
    "pointerdown",
    "dblclick",
    "play",
    "pagehide",
    "fullscreenchange",
  ])
    window.addEventListener(type, cancel, true);
  window.addEventListener(
    "click",
    (event) => {
      cancel();
      const v = event.target;
      if (
        !event.isTrusted ||
        event.button !== 0 ||
        event.detail !== 1 ||
        event.altKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.metaKey ||
        !(v instanceof HTMLVideoElement) ||
        !v.paused ||
        v.ended ||
        v.readyState < 2
      )
        return;
      const { clientX, clientY } = event;
      timer = setTimeout(() => {
        if (
          v.isConnected &&
          v.paused &&
          !v.ended &&
          !v.error &&
          !document.hidden &&
          location.href === page &&
          document.elementFromPoint(clientX, clientY) === v
        )
          v.play().catch(() => {});
      }, 300);
    },
    true,
  );
}

// Check the exact episode again inside the guest before reading or seeking.
// The full website can move to another video without a document reload.
function guestCommand(video, action, value) {
  const expected = JSON.stringify([video.videoKey, video.part, action, value]);
  return (
    "(()=>{const [key,part,action,value]=" +
    expected +
    ";" +
    String.raw`
 const url=new URL(location.href),q=url.searchParams
 const embedded=url.origin==="https://player.bilibili.com"&&url.pathname==="/player.html"
 const original=url.origin==="https://www.bilibili.com"
 if(!embedded&&!original)return null
 const id=embedded?q.get("bvid")||(q.get("episodeId")?"ep"+q.get("episodeId"):"av"+q.get("aid")):url.pathname.match(/^\/(?:video|bangumi\/play)\/([^/]+)\/?$/)?.[1]
 if(id!==key||Number(q.get("p")||1)!==part)return null
 const v=document.querySelector("video")
 if(!v||!Number.isFinite(v.duration)||v.duration<=0)return null
 // The site reports duration before applying the shared link's timestamp.
 // Never replace a saved position with its interim zero or an unfinished seek.
 if(action==="state"&&(v.readyState<2||v.seeking))return null
 if(action==="seek"&&v.readyState<1)return null
 if(action==="seek"){
   const before=!v.seeking && v.readyState>=2 ? Math.floor(v.currentTime) : null
   v.currentTime=value
   return {before}
 }
 if(action==="play"){return v.play().then(()=>true).catch(()=>false)}
 if(action==="toggle"){
   if(v.paused||v.ended)return v.play().then(()=>true).catch(error=>error.name==="AbortError")
   v.pause()
   return true
 }
 if(action==="skip"&&v.readyState>=1){v.currentTime=Math.max(0,Math.min(v.duration,v.currentTime+value));return true}
 if(action==="skip")return false
 return {aspect:v.videoHeight?v.videoWidth/v.videoHeight:null,at:Math.floor(v.currentTime||0),duration:Math.floor(v.duration),paused:v.paused,ended:v.ended,title:value?(embedded?(document.body.innerText.trim().split("\n")[0]||""):document.title.split("_哔哩哔哩")[0]).slice(0,100):null}
 })()`
  );
}
function inLesson(id) {
  const v = item(id),
    win = S.wins.find((win) => win.id === "lecture");
  if (
    !v ||
    trashed(v) ||
    S.overlay ||
    S.switcher ||
    S.dialog ||
    document.fullscreenElement ||
    !win ||
    win.file !== id ||
    win.min ||
    win.space !== S.space
  )
    return false;
  if (active() === "lecture") return true;
  const peer = S.wins.find((w) => w.id === active());
  if (!win.lessonLayout || !peer?.file || !v.sourceId) return false;
  return (
    (peer.id === "notes" && peer.file === v.sourceId) ||
    (peer.id === "notebook" && item(peer.file)?.sourceId === v.sourceId)
  );
}
function Player({ w, i, wide, expand }) {
  const web = useRef(null),
    left = useRef(false),
    last = useRef(i.position),
    launchPoint = useRef(w.jump),
    seekEpoch = useRef(0),
    since = useRef(0),
    loading = useRef(false);
  const [from, source] = useState(w.jump ?? i.position),
    [epoch, reload] = useState(0);
  const [state, status] = useState("loading"),
    [at, time] = useState(from),
    [mode, select] = useState(
      w.tab || (directoryFor(i) ? "directory" : "marks"),
    );
  const field = useRef(null),
    write = useRef(null),
    cursor = useRef({}),
    previous = useRef(null),
    note = noteOf(i),
    compact = w.w < 720;
  const id = i.id;
  const body = i.draft?.text ?? "",
    override = i.draft?.at ?? null;
  const [quick, setQuick] = useState(false);
  const attached = resolveExercise(i, i.draft?.exercise);
  function draft(text, at, exercise = i.draft?.exercise) {
    patch(id, {
      draft:
        text || at !== null || exercise
          ? { text, at, ...(exercise ? { exercise } : {}) }
          : null,
    });
  }
  const manual = (at) => draft(body, at);
  function toggleExercise() {
    const ref = attached ? null : selectedExercise(item(id));
    if (!attached && !ref) return toast("先在配套练习中选一个有代码的单元");
    draft(body, override ?? clock(at), ref);
    field.current?.focus({ preventScroll: true });
  }
  const dir = React.useMemo(
      () => directoryFor(i),
      [i.videoKey, i.part, i.parent, i.directory, S.cfg.lessonSets],
    ),
    index = inDirectory(dir, i);
  const [other, changed] = useState(null);
  const [menu, setMenu] = useState(false);
  const more = useRef(null);
  // React detaches the editor on tab changes and when the film expands.
  // Remember selection and scroll separately for the note and marker draft.
  useLayoutEffect(() => {
    const el = mode === "marks" ? field.current : write.current;
    if (!el || wide) return;
    const saved = cursor.current[mode];
    if (saved && (mode === "marks" || saved.id === note?.id)) {
      el.setSelectionRange(saved.start, saved.end, saved.direction);
      el.scrollTop = saved.scroll;
    } else if (mode === "marks") {
      el.setSelectionRange(el.value.length, el.value.length);
    }
    // Detached textareas report zero scrollTop, even with a saved selection.
    let scroll = el.scrollTop;
    const rememberScroll = () => {
      scroll = el.scrollTop;
    };
    el.addEventListener("scroll", rememberScroll);
    el.addEventListener("blur", rememberScroll);
    return () => {
      el.removeEventListener("scroll", rememberScroll);
      el.removeEventListener("blur", rememberScroll);
      cursor.current[mode] = {
        id: note?.id,
        start: el.selectionStart,
        end: el.selectionEnd,
        direction: el.selectionDirection,
        scroll,
      };
    };
  }, [mode, wide, note?.id]);
  const transport = React.useCallback(
    async (delta = 0) => {
      if (!inLesson(id)) return;
      const el = web.current;
      try {
        if (
          await el?.executeJavaScript(
            guestCommand(item(id), delta ? "skip" : "toggle", delta),
            true,
          )
        )
          return;
      } catch {}
      if (inLesson(id) && web.current === el) toast("请先在播放器中点击视频");
    },
    [id],
  );
  const quickCapture = React.useCallback(() => {
    if (!inLesson(id)) return;
    if (
      previous.current &&
      document.activeElement === field.current &&
      finishQuick()
    )
      return true;
    const v = item(id);
    const peer = S.wins.find((win) => win.id === active());
    if (
      peer.id !== "lecture" ||
      wide ||
      mode !== "marks" ||
      document.activeElement === web.current
    ) {
      const el = document.activeElement;
      previous.current = {
        window: peer.id,
        hadDraft: !!v.draft,
        file: peer.file,
        mode,
        wide,
        el,
        caret:
          el instanceof HTMLTextAreaElement
            ? {
                start: el.selectionStart,
                end: el.selectionEnd,
                scroll: el.scrollTop,
              }
            : null,
      };
    }
    const exercise =
      peer.id === "notebook" && !v.draft ? selectedExercise(v) : null;
    if (active() !== "lecture") show("lecture");
    setMenu(false);
    select("marks");
    // Keep a fitted split intact. A temporary editor must not resize the
    // player or overwrite the student's remembered video layout.
    setQuick(wide);
    // Freeze the clock on the shortcut, before typing. Never change a
    // handwritten timestamp or overwrite a draft on a second invocation.
    if (!v.draft) {
      const frozen = {
        text: "",
        at: clock(last.current),
        ...(exercise ? { exercise } : {}),
      };
      patch(id, { draft: frozen });
      const el = web.current;
      if (el?.isConnected) {
        try {
          el.executeJavaScript(guestCommand(v, "state"))
            .then((t) => {
              if (
                web.current === el &&
                item(id)?.draft === frozen &&
                Number.isSafeInteger(t?.at) &&
                t.at >= 0 &&
                t.at < 604800 &&
                t.at <= t.duration &&
                clock(t.at) !== frozen.at
              )
                patch(id, { draft: { ...frozen, at: clock(t.at) } });
            })
            .catch(() => {});
        } catch {}
      }
    }
    requestAnimationFrame(() => {
      if (active() === "lecture" && !S.overlay && !S.dialog)
        field.current?.focus({ preventScroll: true });
    });
    return true;
  }, [id, expand, mode, wide]);
  function finishQuick() {
    const prev = previous.current;
    previous.current = null;
    setQuick(false);
    if (!prev || active() !== "lecture") return false;
    const draft = item(id)?.draft;
    if (!prev.hadDraft && draft && !draft.text) patch(id, { draft: null });
    select(prev.mode);
    expand(prev.wide);
    const win = S.wins.find((w) => w.id === prev.window);
    const samePeer =
      win?.file === prev.file && !win.min && win.space === S.space;
    if (samePeer && win.id !== "lecture") show(win.id);
    requestAnimationFrame(() => {
      if (!samePeer || active() !== prev.window || S.overlay || S.dialog)
        return;
      const el = prev.el?.isConnected
        ? prev.el
        : prev.mode === "note"
          ? write.current
          : null;
      if (el?.getClientRects().length) {
        el.focus({ preventScroll: true });
        if (prev.caret && el instanceof HTMLTextAreaElement) {
          el.setSelectionRange(prev.caret.start, prev.caret.end);
          el.scrollTop = prev.caret.scroll;
        }
      }
    });
    return true;
  }
  useEffect(() => {
    if (
      mode !== "marks" ||
      (wide && !quick) ||
      (!w.lessonLayout && previous.current?.window !== "lecture")
    )
      previous.current = null;
    if (quick && (!wide || mode !== "marks")) setQuick(false);
  }, [mode, wide, w.lessonLayout, quick]);
  useEffect(() => {
    if (!quick) return;
    const close = (e) => {
      if (field.current?.closest("form")?.contains(e.target)) return;
      const draft = item(id)?.draft;
      if (
        previous.current &&
        !previous.current.hadDraft &&
        draft &&
        !draft.text
      )
        patch(id, { draft: null });
      previous.current = null;
      setQuick(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [quick, id]);
  useEffect(() => {
    if (!w.resumeCapture || w.resumeStudy) return;
    windowPatch("lecture", { resumeCapture: false });
    if (item(id)?.draft && !w.resumeBlocked) quickCapture();
  }, [id, w.resumeCapture, w.resumeStudy, w.resumeBlocked, quickCapture]);
  useEffect(() => {
    const key = (event) => {
      if (event.isComposing || event.defaultPrevented || event.metaKey) return;
      if (
        event.altKey &&
        !event.shiftKey &&
        !event.ctrlKey &&
        ["KeyP", "KeyJ", "KeyL"].includes(event.code) &&
        inLesson(id)
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat)
          transport(
            event.code === "KeyP" ? 0 : event.code === "KeyJ" ? -10 : 10,
          );
        return;
      }
      if (
        event.ctrlKey &&
        event.shiftKey &&
        !event.altKey &&
        event.key.toLowerCase() === "b" &&
        inLesson(id)
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) quickCapture();
      }
    };
    const off = window.onLessonCapture?.((guest) => {
      if (web.current?.getWebContentsId() === guest) quickCapture();
    });
    window.addEventListener("keydown", key, true);
    return () => {
      off?.();
      window.removeEventListener("keydown", key, true);
    };
  }, [quickCapture, id, transport]);
  useEffect(() => {
    if (!dir) return;
    const showDirectory = (event) => {
      if (
        S.overlay ||
        S.dialog ||
        active() !== "lecture" ||
        document.fullscreenElement
      )
        return;
      event?.preventDefault();
      setMenu(false);
      select("directory");
      expand(false);
      requestAnimationFrame(() => {
        const input = web.current
          ?.closest(".lecPlayer")
          ?.querySelector(".dirSearch input");
        input?.focus();
        input?.select();
      });
    };
    const focusSearch = (event) => {
      if (
        event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        !event.meta &&
        event.key.toLowerCase() === "f" &&
        !event.isComposing
      )
        showDirectory(event);
    };
    const off = window.onLessonFind?.((id) => {
      if (web.current?.getWebContentsId() === id) showDirectory();
    });
    window.addEventListener("keydown", focusSearch);
    return () => {
      off?.();
      window.removeEventListener("keydown", focusSearch);
    };
  }, [dir, expand]);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    const outside = (event) => {
      if (!more.current?.contains(event.target)) close();
    };
    const escape = (event) => {
      if (
        event.key === "Escape" &&
        !event.isComposing &&
        active() === "lecture" &&
        !S.dialog &&
        !S.overlay
      ) {
        event.preventDefault();
        event.stopPropagation();
        close();
        more.current?.querySelector("button")?.focus({ preventScroll: true });
      }
    };
    window.addEventListener("pointerdown", outside, true);
    window.addEventListener("focusin", outside);
    window.addEventListener("blur", close);
    window.addEventListener("keydown", escape, true);
    return () => {
      window.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("focusin", outside);
      window.removeEventListener("blur", close);
      window.removeEventListener("keydown", escape, true);
    };
  }, [menu]);
  const original = !!S.cfg.biliOriginal;
  const toLink = original ? originalLink(i, from) : playerLink(i, from);
  const advance = useRef(!!w.advance),
    ended = useRef(false);
  const latest = useRef();
  function play(j, auto = false) {
    const entry = dir?.entries[j];
    if (!entry || j === index) return;
    persist();
    const prev = list("lecture").find(
      (f) => f.parent === i.parent && videoId(f) === videoId(entry),
    );
    start(
      prev ? { ...entry, position: 0 } : entry,
      i.parent,
      entry.title,
      dir,
      {
        advance: auto,
        // Do not replace an editor mid-typing during an episode change.
        resumeStudy: false,
        tab: "directory",
      },
    );
  }
  latest.current = () => {
    if (
      S.cfg.playNext &&
      dir &&
      index >= 0 &&
      index + 1 < dir.entries.length &&
      !S.overlay &&
      !S.dialog
    )
      play(index + 1, true);
  };
  function switchMode() {
    persist();
    config({ biliOriginal: !original });
    refresh();
  }
  const reconnect = () => {
    if (!left.current) refresh();
  };

  function persist() {
    const v = item(id);
    if (v && !trashed(v) && v.position !== last.current)
      patch(id, { position: last.current });
  }
  const capture = async () => {
    const el = web.current;
    const beforeSeek = seekEpoch.current;
    if (!el || loading.current || left.current) return;
    loading.current = true;
    try {
      const t = await el.executeJavaScript(
        guestCommand(i, "state", !!item(id)?.autoName),
      );
      if (
        beforeSeek !== seekEpoch.current ||
        left.current ||
        web.current !== el ||
        !t ||
        !Number.isSafeInteger(t.at) ||
        !Number.isSafeInteger(t.duration) ||
        t.duration <= 0 ||
        t.duration >= 604800 ||
        t.at < 0 ||
        t.at > t.duration
      )
        return;
      const v = item(id);
      if (!v || trashed(v)) return;
      status("ready");
      last.current = t.at;
      time(t.at);
      // Reuse the playback sample. Ignore single-pixel rounding between
      // adaptive stream qualities to avoid moving a divider on every switch.
      const newAspect =
        Number.isFinite(t.aspect) &&
        t.aspect >= 0.2 &&
        t.aspect <= 5 &&
        Math.abs((v.videoAspect || 0) - t.aspect) > 0.005;
      const rename =
        v.autoName &&
        typeof t.title === "string" &&
        t.title.length > 3 &&
        !/^(?:\d{1,2}:|自动|视频加载|哔哩哔哩)/.test(t.title);
      if (
        v.duration !== t.duration ||
        newAspect ||
        rename ||
        (t.paused && v.position !== t.at) ||
        (Date.now() - since.current >= 7000 && v.position !== t.at)
      ) {
        const change = { position: t.at, duration: t.duration };
        if (newAspect) change.videoAspect = t.aspect;
        if (rename) {
          change.name = t.title + (v.part > 1 ? " · P" + v.part : "");
          change.autoName = false;
          const linked = noteOf(v);
          if (linked && linked.text === "# " + v.name + "\n\n")
            patch(linked.id, {
              name: change.name + " · 随堂笔记",
              text: "# " + change.name + "\n\n",
            });
        }
        patch(id, change);
        since.current = Date.now();
      }
      if (advance.current) {
        advance.current = false;
        if (
          t.paused &&
          !t.ended &&
          !(await el.executeJavaScript(guestCommand(i, "play")))
        )
          toast("点击播放继续下一集");
      }
      if (t.ended && !ended.current) {
        ended.current = true;
        patch(id, { learned: true });
        const win = S.wins.find((v) => v.id === "lecture");
        if (
          !left.current &&
          win?.file === id &&
          !win.min &&
          win.space === S.space
        )
          latest.current();
      } else if (!t.ended) ended.current = false;
      return t.at;
    } catch {
    } finally {
      loading.current = false;
    }
  };
  useLayoutEffect(() => {
    left.current = false;
    window.addEventListener("pagehide", persist, true);
    return () => {
      window.removeEventListener("pagehide", persist, true);
      left.current = true;
      persist();
    };
  }, [id]);
  useEffect(() => {
    if (!window.desktop) {
      status("limited");
      return;
    }
    const el = web.current;
    let polling, timeout, fillStyle;
    const adjust = () => {
      if (!el.parentElement?.clientWidth) return;
      // The embedded player drops its native fullscreen control at small
      // viewport widths. Preserve the entire control strip in split view.
      const minWidth = original ? 1120 : 600;
      // A short top/bottom pane needs space for the site's title and
      // controls. Limit shrinking so the controls remain usable.
      const heightScale = original
        ? 1
        : Math.max(0.68, el.parentElement.clientHeight / 300);
      const z = el.hasAttribute("data-fullscreen")
        ? 1
        : Math.min(heightScale, el.parentElement.clientWidth / minWidth, 1);
      Object.assign(el.style, {
        width: 100 / z + "%",
        height: 100 / z + "%",
        transformOrigin: "top left",
        transform: "scale(" + z + ")",
      });
    };
    const observer = new ResizeObserver(adjust);
    observer.observe(el.parentElement);
    const applyFit = () => {
      if (fillStyle) {
        fillStyle
          .then((key) => key && el.isConnected && el.removeInsertedCSS(key))
          .catch(() => {});
        fillStyle = null;
      }
      if (!el.hasAttribute("data-fullscreen")) return;
      const fit = S.cfg.biliFill === false ? "contain" : "cover";
      fillStyle = el
        .insertCSS(
          `:fullscreen video, video:fullscreen { object-fit: ${fit} !important; }`,
        )
        .catch(() => null);
    };
    const stopFit = window.onScreenCommand?.((command) => {
      if (command !== "fit" || !el.hasAttribute("data-fullscreen")) return;
      config({ biliFill: S.cfg.biliFill === false });
      applyFit();
    });
    const fullscreen = (e) => {
      const on = e.type === "enter-html-full-screen";
      el.toggleAttribute("data-fullscreen", on);
      if (on) setMenu(false);
      applyFit();
      adjust();
    };
    const ready = () => {
      window.desktop("bili:player", el.getWebContentsId()).catch(() => {});
      if (!original)
        el.executeJavaScript("(" + enableResume.toString() + ")()").catch(
          () => {},
        );
      adjust();
      clearInterval(polling);
      capture();
      polling = setInterval(() => {
        const w = S.wins.find((v) => v.id === "lecture");
        if (w && !w.min && w.space === S.space) capture();
      }, 1400);
    };
    const fail = (e) => {
      if (e.isMainFrame && e.errorCode !== -3) status("offline");
    };
    const nav = (e) => {
      if (!e.url || e.isMainFrame === false) return;
      const target = parseVideo(e.url);
      const same = target?.videoKey && videoId(target) === videoId(i);
      if (!same) status("limited");
      changed(!same && target?.videoKey ? target : null);
      if (same) capture();
    };
    el.addEventListener("dom-ready", ready);
    el.addEventListener("enter-html-full-screen", fullscreen);
    el.addEventListener("leave-html-full-screen", fullscreen);
    el.addEventListener("did-navigate", nav);
    el.addEventListener("did-navigate-in-page", nav);
    el.addEventListener("did-fail-load", fail);
    timeout = setTimeout(
      () => status((s) => (s === "loading" ? "limited" : s)),
      14500,
    );
    return () => {
      clearInterval(polling);
      clearTimeout(timeout);
      el.removeEventListener("dom-ready", ready);
      el.removeEventListener("enter-html-full-screen", fullscreen);
      el.removeEventListener("leave-html-full-screen", fullscreen);
      stopFit?.();
      el.removeEventListener("did-fail-load", fail);
      observer.disconnect();
      el.removeEventListener("did-navigate", nav);
      el.removeEventListener("did-navigate-in-page", nav);
    };
  }, [epoch]);
  useEffect(() => {
    if (w.min || w.away) {
      persist();
      try {
        web.current
          ?.executeJavaScript('document.querySelector("video")?.pause()')
          .catch(() => {});
      } catch {}
    }
  }, [w.min, w.away]);
  useEffect(() => {
    if (w.tab) select(w.tab);
    if (w.tab || w.advance) windowPatch("lecture", { tab: "", advance: false });
    if (Number.isInteger(w.jump)) {
      if (w.jump !== from || last.current !== w.jump)
        seek(w.jump, w.replayClip, launchPoint.current === w.jump);
      launchPoint.current = null;
      windowPatch("lecture", { jump: null, replayClip: false });
    }
  }, [w.stamp]);
  function refresh(point = last.current) {
    last.current = point;
    time(point);
    changed(null);
    source(point);
    reload((v) => v + 1);
    status("loading");
  }
  async function seek(point, replay = false, alreadyOpening = false) {
    if (!Number.isSafeInteger(point) || point < 0 || point >= 604800) return;
    const epoch = ++seekEpoch.current;
    const lesson = item(id);
    const previousAt = last.current;
    // Keep just the first departure point. A series of flashcards or search
    // hits should return to the lecture, not to the preceding search result.
    if (
      replay &&
      lesson?.returnAt == null &&
      last.current > 0 &&
      Math.abs(last.current - point) > 1 &&
      (!lesson.duration || last.current < lesson.duration)
    )
      patch(id, { returnAt: last.current });
    else if (lesson?.returnAt === point) patch(id, { returnAt: null });
    last.current = point;
    time(point);
    persist();
    // The initial URL already contains the jump. Recreating the webview
    // before its DOM is ready would briefly show the wrong frame.
    if (alreadyOpening) return;
    try {
      const result = await web.current?.executeJavaScript(
        guestCommand(i, "seek", point),
      );
      if (result) {
        // The last poll can lag a recent scrub. Prefer the video clock
        // sampled in the same guest operation as the actual seek.
        const before = result.before;
        if (
          replay &&
          lesson?.returnAt == null &&
          item(id)?.returnAt === previousAt &&
          !left.current &&
          epoch === seekEpoch.current &&
          Number.isSafeInteger(before) &&
          before > 0 &&
          before < 604800 &&
          before !== previousAt &&
          Math.abs(before - point) > 1 &&
          (!lesson.duration || before < lesson.duration)
        )
          patch(id, { returnAt: before });
        return;
      }
    } catch {}
    if (!left.current && epoch === seekEpoch.current) refresh(point);
  }
  const saving = useRef(false);
  async function mark(e) {
    e.preventDefault();
    if (saving.current) return;
    saving.current = true;
    try {
      const queued = item(id)?.draft;
      let sec =
        override === null
          ? ((await capture()) ?? last.current)
          : readTime(override);
      if (left.current) return;
      if (sec === null || (i.duration && sec > i.duration))
        return toast("请输入课内的有效时间，例如 02:15");
      const video = item(id);
      if (!video || trashed(video) || video.draft !== queued) return;
      const n = noteOf(video) || newNote(video);
      const text = body.trim() || "课堂重点 " + (video.markers.length + 1);
      const exercise = resolveExercise(video, queued?.exercise)
        ? queued.exercise
        : undefined;
      const marker = {
        id: uid(),
        body: text,
        at: sec,
        ...(exercise ? { exercise } : {}),
      };
      const markers = [...video.markers, marker].sort((a, b) => a.at - b.at);
      const updated = Date.now();
      update({
        items: S.items.map((f) =>
          f.id === id
            ? { ...f, markers, draft: null, position: last.current, updated }
            : f.id === n.id
              ? {
                  ...f,
                  text:
                    f.text.trimEnd() +
                    "\n\n- [" +
                    clock(sec) +
                    "] " +
                    text +
                    "\n",
                  updated,
                }
              : f,
        ),
      });
      if (finishQuick()) {
        toast(
          clock(sec) + (exercise ? " 已记入笔记并关联代码" : " 已记入随堂笔记"),
        );
        return;
      }
      select("marks");
      if (active() === "lecture") field.current?.focus();
      requestAnimationFrame(() =>
        document
          .getElementById("moment-" + marker.id)
          ?.scrollIntoView({ block: "nearest", container: "nearest" }),
      );
    } finally {
      saving.current = false;
    }
  }
  const addReview = (m) => markerCard(i, m, () => !left.current);
  async function removeMark(m) {
    if (!(await ask("移除时间点？", null, "随堂笔记中的文字会保留。"))) return;
    patch(id, { markers: item(id).markers.filter((x) => x.id !== m.id) });
  }
  const page = () => originalLink(i, last.current);
  function browse() {
    if (window.desktop) window.desktop("external", page());
    else window.open(page(), "_blank", "noopener,noreferrer");
  }
  const library = () =>
    show("lecture", "", {
      parent: i.parent,
      stamp: Date.now(),
      suggested: "",
      prefill: "",
    });
  const openNote = () => pairLesson(i, "notes", true);
  const practice = () => pairLesson(i, "notebook", true);
  const side = item(w.pairedFile);
  const coding = side?.type === "notebook";
  const sideNote = coding ? item(side.sourceId) : side;
  const different =
    sideNote?.lectureId &&
    sideNote.lectureId !== id &&
    !trashed(sideNote) &&
    item(sideNote.lectureId)?.type === "lecture";
  async function changePart() {
    const value = await ask(
      "跳到分 P",
      String(i.part),
      "各分 P 独立保存播放进度与笔记。",
    );
    if (!value) return;
    const part = Number(value);
    if (!Number.isInteger(part) || part < 1 || part > 10000)
      return toast("请输入有效的分 P 编号");
    if (part !== i.part) {
      const j = dir?.entries.findIndex(
        (e) => e.videoKey === i.videoKey && e.part === part,
      );
      if (j >= 0) play(j);
      else start({ videoKey: i.videoKey, part, position: 0 }, i.parent, "");
    }
  }
  const canChangePart = !i.videoKey.startsWith("ep");
  const shelf = !different && !other && captureSpace(w, i);
  const popup = quick && wide && !shelf && mode === "marks";
  const sideOpen = !shelf && !popup;
  const anchor =
    Number.isSafeInteger(i.returnAt) &&
    i.returnAt >= 0 &&
    i.returnAt < 604800 &&
    (!i.duration || i.returnAt <= i.duration)
      ? clock(i.returnAt)
      : null;
  const pairAuto = S.cfg.classLayout?.pairAuto !== false;
  const alert = state === "offline" || state === "limited";
  const message = {
    loading: "正在连接播放器…",
    ready: "自动记忆进度",
    limited: "未读到进度，可手填时间或打开原站",
    offline: "连接失败，请刷新播放器",
  }[state];
  return (
    <div
      data-player-state={state}
      className={
        "lecPlayer" + (compact ? " compact" : "") + (wide ? " cinema" : "")
      }
    >
      <div className="lecTitle">
        <button title="返回视频列表" onClick={library}>
          <ChevronLeft />
          <span>B 站课程</span>
        </button>
        {w.lessonLayout && (
          <button
            className="lecReturn"
            title="返回看课"
            aria-keyshortcuts="Alt+1"
            onClick={() => returnToLesson(i)}
          >
            <PanelsTopLeft />
            <span>返回看课</span>
          </button>
        )}
        <button
          className="lecName"
          title="重命名视频"
          onClick={async () => {
            const name = await ask("重命名视频", i.name);
            if (name) patch(id, { name, autoName: false });
          }}
        >
          <strong className="ell" title={i.name}>
            {i.name}
          </strong>
        </button>
        {anchor && !other && (
          <div className="lecResumePoint">
            <button
              title={"回到刚才 · " + anchor}
              onClick={() => resumeLessonPoint(i)}
            >
              <Undo2 />
              <span>回到</span>
              <time>{anchor}</time>
            </button>
            <button
              title="从现在的位置继续，清除返回点"
              onClick={() => patch(id, { returnAt: null })}
            >
              <X />
            </button>
          </div>
        )}
        {dir ? (
          <div className="lecNav">
            <button
              title="上一集"
              disabled={index <= 0}
              onClick={() => play(index - 1)}
            >
              <SkipBack />
            </button>
            <button
              title="打开目录"
              onClick={() => {
                expand(false);
                select("directory");
              }}
            >
              <span className="lecPart">
                {["parts", "range"].includes(dir.kind)
                  ? "P" + i.part
                  : index + 1}
              </span>
              <span className="lecTotal">/ {dir.entries.length}</span>
            </button>
            <button
              title="下一集"
              disabled={index >= dir.entries.length - 1}
              onClick={() => play(index + 1)}
            >
              <SkipForward />
            </button>
          </div>
        ) : (
          canChangePart && (
            <button className="lecPart" title="切换分 P" onClick={changePart}>
              P{i.part}
            </button>
          )
        )}
        <div className="flex" />
        {!!body.trim() && wide && !shelf && !quick && !other && (
          <button
            title="接着写未完成的速记"
            className="lecDraftButton"
            onClick={quickCapture}
          >
            <BookmarkPlus />
            <span>速记草稿</span>
          </button>
        )}
        <LoginButton onReturn={reconnect} />
        <ClassControl
          enabled={!!w.classPane}
          enter={() => pairLesson(i, "triple")}
          exit={() => returnToLesson(i)}
        />
        <button
          className="siteToggle"
          title={original ? "切换到专注播放器" : "切换到 B 站原站播放"}
          aria-pressed={original}
          onClick={switchMode}
        >
          {original ? <MonitorPlay /> : <Globe />}
          <span>{original ? "专注" : "原站"}</span>
        </button>
        <button
          title="边看边练 Python"
          aria-keyshortcuts="Alt+3"
          onClick={practice}
        >
          <FileCode2 />
          <span>练习</span>
        </button>
        <button
          title={wide ? "显示随堂笔记" : "隐藏随堂笔记"}
          onClick={() => expand(!wide)}
        >
          <PanelRight />
        </button>
        <div
          className="lecMore"
          ref={more}
          onKeyDown={(e) => {
            if (!plainStudyKey(e)) return;
            const step =
              !menu && ["Enter", " "].includes(e.key)
                ? "Home"
                : stepKey(e, "vertical");
            if (!step) return;
            e.preventDefault();
            e.stopPropagation();
            const move = () => {
              if (active() === "lecture" && !S.overlay && !S.dialog)
                focusStep(more.current, step, ".lecMenu button:enabled");
            };
            if (menu) move();
            else {
              setMenu(true);
              requestAnimationFrame(move);
            }
          }}
        >
          <button
            title="更多视频操作"
            aria-label="更多视频操作"
            aria-controls={menu ? "lecture-actions" : undefined}
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            {alert ? <AlertCircle className="lecWarn" /> : <Ellipsis />}
          </button>
          {menu && (
            <div
              className="lecMenu"
              id="lecture-actions"
              role="group"
              aria-label="视频操作"
              style={{ maxHeight: w.h - 72 }}
              onClick={(e) => {
                if (e.target.closest("button")) setMenu(false);
              }}
            >
              <small className={alert ? "lecWarn" : ""}>{message}</small>
              {anchor && !other && (
                <>
                  <button onClick={() => resumeLessonPoint(i)}>
                    <Undo2 /> 回到刚才 <time>{anchor}</time>
                  </button>
                  <button onClick={() => patch(id, { returnAt: null })}>
                    <X /> 从当前位置继续
                  </button>
                </>
              )}
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(page());
                    toast("已复制带时间的视频链接");
                  } catch {
                    toast("复制失败");
                  }
                }}
              >
                <Copy />
                复制当前位置链接<time>{clock(at)}</time>
              </button>
              <div className="lecCommands">
                <button
                  disabled={state !== "ready"}
                  aria-keyshortcuts="F11"
                  onClick={requestLectureScreen}
                >
                  <Maximize />
                  全屏播放<kbd>F11</kbd>
                </button>
                <button
                  aria-pressed={S.cfg.biliFill !== false}
                  title="全屏时铺满画面，可能裁切边缘"
                  onClick={() => config({ biliFill: S.cfg.biliFill === false })}
                >
                  <MonitorPlay />
                  <span>
                    全屏时铺满画面<em>可能裁边 · 全屏按 Alt V 切换</em>
                  </span>
                  {S.cfg.biliFill !== false && <Check className="lecChecked" />}
                </button>
                <div className="lecTransport">
                  <button
                    onClick={() => transport(-10)}
                    title="后退 10 秒 (Alt + J)"
                  >
                    <RotateCcw />
                    <kbd>Alt J</kbd>
                  </button>
                  <button
                    onClick={() => transport()}
                    title="播放或暂停 (Alt + P)"
                  >
                    <PlayCircle />
                    <kbd>Alt P</kbd>
                  </button>
                  <button
                    onClick={() => transport(10)}
                    title="前进 10 秒 (Alt + L)"
                  >
                    <RotateCw />
                    <kbd>Alt L</kbd>
                  </button>
                </div>
                <button
                  onClick={quickCapture}
                  aria-keyshortcuts="Control+Shift+B"
                >
                  <BookmarkPlus />
                  {body.trim() ? "接着写速记" : "速记时间点"}
                  <kbd>Ctrl ⇧ B</kbd>
                </button>
                <button onClick={() => returnToLesson(i)}>
                  <PanelsTopLeft />
                  返回看课<kbd>Alt 1</kbd>
                </button>
                <button onClick={openNote}>
                  <NotebookPen />
                  并排笔记<kbd>Alt 2</kbd>
                </button>
                <button onClick={practice}>
                  <FileCode2 />
                  边看边练<kbd>Alt 3</kbd>
                </button>
                <button
                  onClick={() => {
                    setMenu(false);
                    w.classPane ? returnToLesson(i) : pairLesson(i, "triple");
                  }}
                >
                  <PanelsTopLeft />
                  {w.classPane ? "退出三窗" : "三窗课堂"}
                  <kbd>Alt 5</kbd>
                </button>
                <button
                  onClick={() => {
                    setMenu(false);
                    openLessonReview(i);
                  }}
                  aria-keyshortcuts="Alt+4"
                >
                  <Layers />
                  课后复习<kbd>Alt 4</kbd>
                </button>
              </div>
              {!w.classPane && w.pairedFile && (
                <button
                  className="pairFit"
                  aria-pressed={pairAuto}
                  onClick={() => {
                    changeLayout({ pairAuto: !pairAuto });
                    setMenu(false);
                  }}
                >
                  <PanelsTopLeft />
                  双窗自动适配视频比例
                  {pairAuto && <Check className="lecChecked" />}
                </button>
              )}
              <button onClick={() => seek(0)}>
                <TimerReset />
                回到开头
              </button>
              <button onClick={() => refresh()}>
                <RefreshCw />
                刷新播放器
              </button>
              <button onClick={browse}>
                <ExternalLink />
                在系统浏览器打开原视频
              </button>
              {dir && canChangePart && (
                <button onClick={changePart}>
                  <ListVideo />
                  切换分 P
                </button>
              )}
              <button onClick={library}>
                <Plus />
                添加视频
              </button>
            </div>
          )}
        </div>
      </div>
      <div className="lecWork">
        <div className="lecMedia">
          <div className="lecSurface">
            {window.desktop ? (
              <webview
                key={epoch}
                ref={web}
                src={toLink}
                partition="persist:nexus-browser"
              />
            ) : (
              <div className="lecEmpty">
                <button onClick={browse}>在 B 站打开视频</button>
              </div>
            )}
          </div>
          {different && !other && (
            <div className="lecDifferent lecUnpaired" role="status">
              <span title={side.name}>
                {w.classPane
                  ? "笔记与练习属于另一集"
                  : "右侧" + (coding ? "练习" : "笔记") + "属于另一集"}
              </span>
              <button
                onClick={
                  w.classPane
                    ? () => pairLesson(i, "triple")
                    : coding
                      ? practice
                      : openNote
                }
              >
                切到本集{w.classPane ? "课堂" : coding ? "练习" : "笔记"}
              </button>
            </div>
          )}
          {other && (
            <div className="lecDifferent">
              <span>原站已切换视频，正在保留原进度。</span>
              <button onClick={() => refresh()}>回到本集</button>
              <button
                onClick={() => {
                  const j = inDirectory(dir, other);
                  if (j >= 0) play(j);
                  else start(other, i.parent, "");
                }}
              >
                记录新视频
              </button>
            </div>
          )}
        </div>
        {(!wide || !!shelf || popup) && (
          <aside
            className={
              shelf ? "lecShelfCapture" : popup ? "lecQuickCapture" : ""
            }
            style={shelf ? { height: shelf } : undefined}
          >
            {sideOpen && (
              <div className="lecTabs">
                <div
                  role="group"
                  aria-label="课程侧栏"
                  onKeyDown={(e) => stepButtons(e, "horizontal")}
                >
                  <button
                    aria-pressed={mode === "directory"}
                    onClick={() => select("directory")}
                  >
                    目录
                  </button>
                  <button
                    aria-pressed={mode === "marks"}
                    title="速记时间点 (Ctrl + Shift + B)"
                    onClick={() => {
                      select("marks");
                      requestAnimationFrame(() =>
                        field.current?.focus({ preventScroll: true }),
                      );
                    }}
                  >
                    时间点{i.markers.length ? " " + i.markers.length : ""}
                  </button>
                  <button
                    aria-pressed={mode === "note"}
                    onClick={() => {
                      if (!noteOf(item(id))) newNote(item(id));
                      select("note");
                      requestAnimationFrame(() =>
                        write.current?.focus({ preventScroll: true }),
                      );
                    }}
                  >
                    随堂笔记
                  </button>
                </div>
                <button
                  title="在笔记中打开"
                  aria-keyshortcuts="Alt+2"
                  onClick={openNote}
                >
                  <NotebookPen />
                </button>
              </div>
            )}
            {sideOpen && mode === "directory" ? (
              <DirectoryPane
                video={i}
                dir={dir}
                index={index}
                play={play}
                attach={(next) => patch(id, { directory: next.id })}
              />
            ) : shelf || mode === "marks" ? (
              <>
                <form
                  className="lecCapture"
                  onSubmit={mark}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Escape" &&
                      !e.nativeEvent.isComposing &&
                      e.target.tagName === "BUTTON" &&
                      finishQuick()
                    ) {
                      e.preventDefault();
                      e.stopPropagation();
                    }
                  }}
                >
                  {popup && (
                    <div className="lecCaptureCaption">
                      <BookmarkPlus />
                      <strong>课堂速记</strong>
                      <span className="flex" />
                      <button
                        type="button"
                        title="收起速记，保留草稿 (Esc)"
                        onClick={finishQuick}
                      >
                        <X />
                      </button>
                    </div>
                  )}
                  <textarea
                    ref={field}
                    placeholder="记下重点，Ctrl + Enter 保存…"
                    aria-label="时间点笔记"
                    value={body}
                    maxLength={2000}
                    onChange={(e) => {
                      const text = e.target.value;
                      draft(
                        text,
                        text
                          ? !body && override === null
                            ? clock(at)
                            : override
                          : null,
                      );
                    }}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Escape" &&
                        !e.nativeEvent.isComposing &&
                        finishQuick()
                      ) {
                        e.preventDefault();
                        e.stopPropagation();
                      }
                      if (
                        e.ctrlKey &&
                        e.key === "Enter" &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        if (!e.repeat) mark(e);
                      }
                    }}
                  />
                  <div>
                    <input
                      type="text"
                      aria-label="标记时间"
                      maxLength={10}
                      title="点击修改时间"
                      onFocus={(e) => {
                        if (override === null) manual(clock(at));
                        e.target.select();
                      }}
                      value={override ?? clock(at)}
                      onChange={(e) => manual(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") manual(null);
                      }}
                    />
                    {override !== null && (
                      <button
                        type="button"
                        title="跟随播放进度"
                        onClick={() => manual(null)}
                      >
                        <RefreshCw />
                      </button>
                    )}
                    {(attached || pairedBook(i)) && (
                      <button
                        type="button"
                        className="lecAttachCode"
                        aria-pressed={!!attached}
                        title={
                          attached
                            ? "取消关联第 " + attached.number + " 单元"
                            : "关联当前选中的 Python 代码单元"
                        }
                        onClick={toggleExercise}
                      >
                        <SquareCode />
                        <span>
                          {attached ? "单元 " + attached.number : "关联代码"}
                        </span>
                      </button>
                    )}
                    <div className="flex" />
                    <button
                      className="lecBlue"
                      title="记下时间点 (Ctrl + Enter)"
                    >
                      <BookmarkPlus />
                      记下
                    </button>
                  </div>
                </form>
                {!popup && (
                  <div className="lecMarks">
                    {!i.markers.length && (
                      <div className="lecEmpty">
                        <Bookmark size={34} />
                        <b>标记值得回看的片段</b>
                        <p>
                          Ctrl + Shift + B 速记，Ctrl + Enter
                          保存。点击时间点回看。
                        </p>
                      </div>
                    )}
                    {i.markers.map((m) => (
                      <div className="lecMark" id={"moment-" + m.id} key={m.id}>
                        <button
                          title={"跳到 " + clock(m.at)}
                          onClick={() => seek(m.at, true)}
                        >
                          <time>{clock(m.at)}</time>
                          <span>{m.body}</span>
                        </button>
                        <ExerciseLink video={i} marker={m} compact />
                        <button
                          title="制作片段复习卡"
                          onClick={() => addReview(m)}
                        >
                          <Layers />
                        </button>
                        <button
                          title="移除时间点"
                          onClick={() => removeMark(m)}
                        >
                          <Trash2 />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : note ? (
              <textarea
                ref={write}
                className="lecWrite"
                aria-label="随堂笔记正文"
                value={note.text}
                onChange={(e) => patch(note.id, { text: e.target.value })}
              />
            ) : (
              <button onClick={() => newNote(i)}>新建随堂笔记</button>
            )}
            {sideOpen && mode !== "directory" && (
              <footer>
                <Check />
                保存在本机
                <div className="flex" />
                <button onClick={openNote}>
                  <BookOpenText />
                  并排笔记
                </button>
              </footer>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

export function Lecture({ w, i }) {
  const wide = !!w.wide;
  const expand = React.useCallback(
    (value) => windowPatch("lecture", { wide: value }),
    [],
  );
  useLayoutEffect(() => {
    if (i?.type === "lecture" && w.resumeStudy) resumeClass(i, pairLesson);
  }, [i?.id, w.resumeStudy]);
  useLayoutEffect(() => {
    if (i?.type !== "lecture" && (w.lessonLayout || wide))
      windowPatch("lecture", {
        ...w.lessonLayout,
        wide: false,
        lessonLayout: null,
        lessonPair: null,
        classFiles: null,
        classFloating: false,
      });
    else if (Number.isInteger(w.jump) && wide && !w.lessonLayout) expand(false);
  }, [i?.type, w.jump, wide, w.lessonLayout, expand]);
  return i?.type === "lecture" ? (
    <Player key={i.id} i={i} w={w} wide={wide} expand={expand} />
  ) : (
    <CourseShelf start={start} key={w.stamp || w.parent} w={w} />
  );
}
