import { active, item, S, trashed } from "./model";
import { pairLesson, returnToLesson } from "./lecture";
import { openLessonReview } from "./learning";
import { isClassGroup } from "./classLayout";

// Stay within an explicit video → note → notebook chain. A generic note,
// a similarly named book or a deleted course must never open another lesson.
export function lessonFor(file) {
  if (!file || file.catalog || trashed(file)) return;
  if (file.type === "lecture") return file;
  const note = file.type === "notebook" ? item(file.sourceId) : file;
  if (note?.type !== "notes" || !note.lectureId || trashed(note)) return;
  const video = item(note.lectureId);
  if (
    video?.type === "lecture" &&
    video.sourceId === note.id &&
    !trashed(video)
  )
    return video;
}

function switchMode(key, guestId) {
  if (S.dialog || S.overlay || S.switcher || document.fullscreenElement) return;
  const id = active();
  if (!["notes", "notebook", "lecture"].includes(id)) return;
  if (guestId != null) {
    if (id !== "lecture") return;
    const web = document.querySelector(".lecMedia webview");
    if (!web?.isConnected || web.getWebContentsId() !== guestId) return;
  }
  const win = S.wins.find((w) => w.id === id);
  const hub =
    id === "notebook" && document.querySelector(".win.front .learnHub");
  const target = hub && hub.querySelector("[data-lesson-id]");
  const file = item(
    hub
      ? target?.getClientRects().length && target.dataset.lessonId
      : win?.file,
  );
  let lesson = lessonFor(file);
  // During auto-advance the right-hand editor may intentionally still be
  // showing the previous lesson. Keep the layout shortcuts on the live video.
  if (lesson && !hub && win.tile === "right" && !win.max) {
    const live = S.wins.find(
      (w) =>
        w.id === "lecture" &&
        w.space === S.space &&
        w.lessonLayout &&
        w.tile === "left" &&
        !w.max &&
        !w.min,
    );
    if (live) lesson = lessonFor(item(live.file)) || lesson;
  }
  if (!lesson) return;
  if (key === "5") {
    const current = S.wins.find((w) => w.id === "lecture");
    if (
      isClassGroup() &&
      current.file === lesson.id &&
      !current.min &&
      !current.max &&
      S.wins
        .filter((w) => ["notes", "notebook"].includes(w.id))
        .every((w) => !w.min && !w.max)
    )
      returnToLesson(lesson);
    else pairLesson(lesson, "triple");
  } else if (key === "1") returnToLesson(lesson);
  else if (key === "4") openLessonReview(lesson);
  else if (key === "2" || key === "3")
    pairLesson(lesson, key === "2" ? "notes" : "notebook", true);
  else return;
  return true;
}

export function installLessonKeys() {
  const off = window.onLessonMode?.((id, key) => switchMode(key, id));
  const onKey = (event) => {
    if (
      event.isComposing ||
      event.ctrlKey ||
      event.shiftKey ||
      event.metaKey ||
      !event.altKey ||
      !/^Digit[1-5]$/.test(event.code)
    )
      return;
    if (event.repeat || !switchMode(event.code.at(-1))) return;
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener("keydown", onKey, true);
  return () => {
    off?.();
    window.removeEventListener("keydown", onKey, true);
  };
}
