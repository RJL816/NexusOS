import { S, ui, active, currentSpace, overlay } from "./model";
import { workspaceHeight } from "./dockState";
import { dividerX } from "./spaces";
import { classroom } from "./classLayout";
import { requestLectureScreen } from "./lecture";

const box = (w) => ({
  x: w.x,
  y: w.y,
  w: w.w,
  h: w.h,
  max: !!w.max,
  tile: w.tile || null,
});
export const currentWindow = () => S.wins.find((w) => w.id === active());
export const nextWindow = (current) =>
  S.wins.findLast((w) => w.id !== current.id && currentSpace(w) && !w.min);
export const bound = (x, min, max) => Math.max(min, Math.min(max, x));
export function sidebarButton() {
  const controls = document.querySelectorAll(
    ".win.front [data-toggle-sidebar]",
  );
  return [...controls].find((el) => !el.disabled && el.getClientRects().length);
}
export function toggleSidebar() {
  const target = sidebarButton();
  if (target) target.click();
}
export const canUseCorners = () =>
  innerWidth >= 800 && workspaceHeight() >= 620;
export function arrangement(w, key, other) {
  if (!w) return [];
  const W = innerWidth,
    H = workspaceHeight(),
    mid = dividerX();
  const side = (win, where) => ({
    id: win.id,
    patch: { tile: where, max: false },
    left: where === "left" ? 2 : mid + 2,
    top: 35,
    width: (where === "left" ? mid : W - mid) - 4,
    height: H,
  });
  const free = (win, state) => ({
    id: win.id,
    patch: { ...state, tile: null, max: false },
    left: state.x,
    top: state.y + 35,
    width: state.w,
    height: state.h,
  });
  const full = (win) => ({
    id: win.id,
    patch: { tile: null, max: true },
    left: 0,
    top: 34,
    width: W,
    height: H + 4,
  });
  if (key === "pair" && other) return [side(w, "left"), side(other, "right")];
  if (key === "left" || key === "right") return [side(w, key)];
  if (key === "full") return [full(w)];
  if (key === "center") {
    const width = Math.min(W, w.w),
      height = Math.min(H, w.h);
    return [
      free(w, {
        w: width,
        h: height,
        x: Math.round((W - width) / 2),
        y: Math.round((H - height) / 2),
      }),
    ];
  }
  if (key === "undo") {
    if (!canUndoArrangement(w)) return [];
    return S.arrangeUndo.frames.map(({ id, state }) => {
      const win = S.wins.find((a) => a.id === id);
      if (state.max) return { ...full(win), patch: state };
      if (state.tile) return { ...side(win, state.tile), patch: state };
      return free(win, state);
    });
  }
  if (["nw", "ne", "sw", "se"].includes(key) && canUseCorners()) {
    const col = Math.round(W / 2),
      row = Math.round(H / 2),
      right = key[1] === "e",
      bottom = key[0] === "s";
    return [
      free(w, {
        x: right ? col + 2 : 2,
        y: bottom ? row + 2 : 0,
        w: (right ? W - col : col) - 4,
        h: (bottom ? H - row : row) - 2,
      }),
    ];
  }
  return [];
}
export function canUndoArrangement(w) {
  const prev = S.arrangeUndo;
  return !!(
    w &&
    prev?.space === S.space &&
    prev.frames.some((a) => a.id === w.id) &&
    prev.frames.every((a) =>
      S.wins.some(
        (cur) =>
          cur.id === a.id &&
          currentSpace(cur) &&
          cur.file === a.file &&
          !cur.min,
      ),
    )
  );
}
export function canArrange(w) {
  if (!w || S.appFull) return false;
  const layout = classroom();
  return !layout?.frames[w.id];
}
export function arrangeWindow(w, key) {
  const win = S.wins.find((v) => v.id === w?.id);
  if (!canArrange(win)) return;
  const frames = arrangement(win, key, nextWindow(win));
  if (!frames.length) return;
  const byId = new Map(frames.map((f) => [f.id, f.patch]));
  const changed = S.wins.filter((a) => byId.has(a.id));
  const wins = S.wins.filter((a) => !byId.has(a.id));
  const updates = changed.map((a) => ({ ...a, ...byId.get(a.id) }));
  if (key === "pair")
    updates.sort((a, b) => Number(a.id === win.id) - Number(b.id === win.id));
  const undo =
    key === "undo"
      ? null
      : {
          space: S.space,
          frames: changed.map((a) => ({
            id: a.id,
            file: a.file,
            state: box(a),
          })),
        };
  ui({
    wins: [...wins, ...updates],
    arrangeUndo: undo,
    arrangePreview: null,
    overlay: "",
  });
}
export function tile(right) {
  const w = currentWindow();
  if (w) arrangeWindow(w, right ? "right" : "left");
}
export const desktop = () => {
  const hide = !!active(),
    restore = S.wins.some((w) => currentSpace(w) && w.wasMin !== undefined);
  ui({
    wins: S.wins.map((w) =>
      !currentSpace(w)
        ? w
        : {
            ...w,
            min: hide ? true : restore ? !!w.wasMin : false,
            wasMin: hide ? w.min : undefined,
          },
    ),
    overlay: "",
  });
};
export const overview = () => overlay("overview");
// Z order spans all desktops, but the frontmost app on the current desktop
// need not be the most recently opened app overall. Keep the two in sync.
export function switchOrder() {
  const rank = (w) => (currentSpace(w) ? 0 : 2) + (w.min ? 1 : 0);
  return [...S.wins].reverse().sort((a, b) => rank(a) - rank(b));
}
// The green light temporarily gives one application the whole screen.
// Its saved window geometry and the previous F11 desktop mode stay intact.
export function appScreen(id) {
  if (S.appFull === id) return;
  ui({ appFull: id });
  if (!S.shellFull) window.desktop?.("fullscreen", Boolean(id));
}
export async function toggleScreen(desktopOnly = false) {
  if (S.appFull) return appScreen(null);
  if (
    !desktopOnly &&
    active() === "lecture" &&
    !S.shellFull &&
    requestLectureScreen()
  )
    return;
  ui({ shellFull: await window.desktop("fullscreen") });
}
