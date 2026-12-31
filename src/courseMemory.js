import { workspaceHeight } from "./dockState";
import { useLayoutEffect } from "react";
import {
  S,
  item,
  trashed,
  currentSpace,
  config,
  ui,
  windowPatch,
  toast,
} from "./model";
import { settings, paneIds } from "./classLayout";
import { studyCourse } from "./learning";

// Keep the playback offset on the episode itself. Here we retain only a
// pointer to that episode, so seeking and closing can never disagree.
const owner = (v) => studyCourse(v.parent) || v.id;
const paired = (mode) => ["notes", "notebook", "triple"].includes(mode);
const split = (v) =>
  Number.isFinite(v) ? Math.max(0.3, Math.min(0.7, v)) : 0.5;

export function lastClass(key) {
  const saved = S.cfg.courseMemory?.[key];
  const v = item(saved?.lesson);
  return v?.type === "lecture" && owner(v) === key && !trashed(v) ? v : null;
}

export function courseLayout(v) {
  if (!v || v.type !== "lecture" || v.catalog) return;
  return S.cfg.courseMemory?.[owner(v)];
}
export function classLabel(v) {
  const saved = courseLayout(v);
  if (saved?.mode === "triple")
    return saved.frames ? "三窗 · 自由摆放" : "三窗课堂";
  if (saved?.mode === "notes") return "边看边记";
  if (saved?.mode === "notebook") return "边看边练";
  return "";
}

function frame(w) {
  if (
    !w ||
    ![w.x, w.y, w.w, w.h].every(Number.isFinite) ||
    w.w <= 0 ||
    w.h <= 0
  )
    return;
  const width = Math.min(innerWidth, Math.max(300, w.w));
  const deskHeight = workspaceHeight();
  const height = Math.min(deskHeight, Math.max(185, w.h));
  return {
    x: Math.min(innerWidth - width, Math.max(0, w.x)),
    y: Math.min(deskHeight - height, Math.max(0, w.y)),
    w: width,
    h: height,
  };
}

function save() {
  if (S.classPreview || document.body.classList.contains("moving")) return;
  const get = (id) => S.wins.find((w) => w.id === id && currentSpace(w));
  const w = get("lecture"),
    v = item(w?.file);
  if (
    !w ||
    w.resumeStudy ||
    w.resumeBlocked ||
    w.min ||
    v?.type !== "lecture" ||
    trashed(v) ||
    w.lessonPair === "review" ||
    get("notebook")?.quickReview
  )
    return;
  const key = owner(v),
    prev = courseLayout(v);
  const mode = paired(w.lessonPair) ? w.lessonPair : "video";
  const state = {
    lesson: v.id,
    mode,
    wide: !!w.wide,
    layout: settings(),
    ratio:
      mode === "notebook" || mode === "notes"
        ? split(S.ratios?.[S.space])
        : split(prev?.ratio),
  };
  const book = get("notebook")?.file;
  if (
    (mode === "notebook" || mode === "triple") &&
    v.sourceId &&
    item(book)?.sourceId === v.sourceId
  )
    state.book = book;
  else if (prev?.lesson === v.id && prev.book) state.book = prev.book;
  // A temporary trip to the Learning Center or closing editors one at a time
  // should not overwrite the geometry with a different document's bounds.
  if (mode === "triple" && w.classFloating) {
    if (
      ["notes", "notebook"].every(
        (k) => get(k) && w.classFiles?.[k] === get(k).file,
      )
    )
      state.frames = Object.fromEntries(paneIds.map((k) => [k, frame(get(k))]));
    else if (prev?.frames) state.frames = prev.frames;
  }
  if (JSON.stringify(prev) === JSON.stringify(state)) return;
  config({ courseMemory: { ...S.cfg.courseMemory, [key]: state } });
}

// Save only committed moves. The workspace includes notebook outputs, so a
// full config checkpoint on each mousemove would make dragging expensive.
export function useCourseMemory() {
  useLayoutEffect(save, [S.wins, S.space, S.ratios, S.cfg.classLayout]);
}
export { save as saveCourseGeometry };

export function applyClassSettings(v) {
  const saved = courseLayout(v);
  const layout = settings(saved?.layout || {});
  if (JSON.stringify(settings()) !== JSON.stringify(layout))
    config({ classLayout: layout });
  if (saved) {
    ui({ ratios: { ...S.ratios, [S.space]: split(saved.ratio) } });
  }
  return saved;
}

export function resumeClass(v, pairLesson) {
  const w = S.wins.find((w) => w.id === "lecture");
  if (!w?.resumeStudy || w.file !== v.id) return;
  const saved = applyClassSettings(v);
  windowPatch("lecture", {
    ...w.lessonLayout,
    lessonLayout: null,
    lessonPair: null,
    classFiles: null,
    classFloating: false,
    wide: !!saved?.wide,
    resumeStudy: false,
    resumeBlocked: false,
  });
  if (!paired(saved?.mode)) return;
  if (
    saved.mode !== "notes" &&
    document.querySelector('.win[data-app="notebook"] .nbCell.running') &&
    item(S.wins.find((w) => w.id === "notebook")?.file)?.sourceId !== v.sourceId
  ) {
    windowPatch("lecture", { resumeBlocked: true });
    toast("另一个练习正在运行，已保留它。运行结束后可重新打开课堂");
    return;
  }
  pairLesson(v, saved.mode, true, saved.book);
  windowPatch("lecture", { wide: !!saved.wide });
  if (
    saved.mode === "triple" &&
    saved.frames &&
    paneIds.every((id) => frame(saved.frames[id]))
  ) {
    ui({
      wins: S.wins.map((win) =>
        !paneIds.includes(win.id)
          ? win
          : {
              ...win,
              ...frame(saved.frames[win.id]),
              tile: null,
              max: false,
              classFloating: win.id === "lecture",
            },
      ),
    });
  }
}
