import {
  S,
  config,
  dockIdentity,
  ui,
  toast,
  apps,
  patch,
  trashed,
} from "./model";
import { canPin, dockSize, groups, pinsFor, reorder } from "./dockMath.mjs";

export function dockView() {
  const state = groups(S.cfg, S.wins.map(dockIdentity));
  const metrics = dockSize(
    innerWidth,
    state.all.length,
    state.other.length,
    S.dockPreview ?? S.cfg.dockSize,
  );
  return { ...state, metrics };
}
export function workspaceHeight() {
  if (S.shellFull || S.cfg.dockAutoHide) return innerHeight - 38;
  const { size, top, bottom } = dockView().metrics;
  return innerHeight - (38 + size + top + bottom + 20);
}
export function placeApp(id, slot) {
  if (!canPin(id)) return;
  const current = pinsFor(S.cfg);
  const dockPins = reorder(current, id, slot);
  if (current.join(",") === dockPins.join(",")) return;
  config({ dockPins });
  if (slot === null && S.wins.some((w) => dockIdentity(w) === id))
    toast(apps[id][0] + "已取消固定，关闭窗口后移出程序坞");
}
export function pinToggle(id) {
  const p = pinsFor(S.cfg);
  placeApp(id, p.includes(id) ? null : p.length);
}
export function resetDock() {
  config({
    dockPins: null,
    dockSize: null,
    still: false,
    dockAutoHide: false,
    dockFavorites: false,
  });
}
export function collectFile(f) {
  if (!f || trashed(f)) return;
  if (!f.star) patch(f.id, { star: true });
  if (!S.cfg.dockFavorites) config({ dockFavorites: true });
  toast(f.star ? "已在程序坞显示收藏" : "已加入收藏，可从程序坞打开");
}
export function dockBounds(id) {
  const dock = document.querySelector(".dock");
  const node =
    id === "divider" ? dock?.querySelector(".dockSizer") : findDockApp(id);
  if (!node) return null;
  // Anchor to the resting position even during edge reveal and magnification.
  const x =
    dock.getBoundingClientRect().left +
    node.offsetLeft -
    dock.scrollLeft +
    node.offsetWidth / 2;
  const top = innerHeight - 7 - dock.offsetHeight;
  return { x, top };
}
export function openCollection(keyboard) {
  if (S.overlay === "dockstack") return ui({ overlay: "" });
  ui({
    overlay: "dockstack",
    dockSelection: null,
    dockTarget: "favorites",
    dockKeyboard: keyboard,
  });
}
export function dockPopup(id, keyboard = false) {
  ui({ overlay: "dockmenu", dockTarget: id, dockKeyboard: keyboard });
}
export function findDockApp(id) {
  const dock = document.querySelector(".dock");
  return (
    dock &&
    [...dock.querySelectorAll("button[data-dock-id]")].find(
      (b) => b.dataset.dockId === id,
    )
  );
}
export function focusDockItem(target) {
  if (!target) return;
  // Chromium does not always apply :focus-visible to Ctrl shortcuts after a mouse gesture.
  const root = target.closest(".dock");
  root.dataset.keyboard = "true";
  target.focus({ preventScroll: true });
  if (root.dataset.scroll)
    target.scrollIntoView({ inline: "nearest", block: "nearest" });
}
export function focusDock() {
  const el = document.querySelector(".dock");
  if (!el || !el.offsetWidth || S.dialog || S.appFull || S.overlay) return;
  const top = S.wins.findLast((w) => !w.min && (w.space || "home") === S.space);
  const target =
    findDockApp(top ? dockIdentity(top) : "files") ||
    el.querySelector("button");
  focusDockItem(target);
}
