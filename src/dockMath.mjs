// The stationary grid is also the hit-test reference for magnification.
// Keep it independent of window z-order and of previously transformed bounds.
export const defaultPins = Object.freeze([
  "browser",
  "notes",
  "notebook",
  "board",
  "tasks",
  "research",
  "paper",
  "studio",
  "tools",
  "ai",
  "settings",
]);
export const optionalPins = Object.freeze([
  ...defaultPins,
  "lecture",
  "insight",
]);
export const launcherIds = ["files", ...optionalPins, "bin"];
export const canPin = (id) => optionalPins.includes(id);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function pinsFor(cfg) {
  return Array.isArray(cfg.dockPins)
    ? [...new Set(cfg.dockPins.filter(canPin))]
    : [...defaultPins];
}
export function reorder(pins, app, slot) {
  if (!canPin(app)) return pins;
  const result = pins.filter((id) => id !== app);
  if (slot !== null) result.splice(clamp(slot, 0, result.length), 0, app);
  return result;
}
export function groups(cfg, running) {
  const pinned = pinsFor(cfg);
  const live = new Set(running);
  const other = [...optionalPins, "preview"].filter(
    (id) => live.has(id) && !pinned.includes(id),
  );
  return {
    pinned,
    other,
    all: [
      "files",
      "launch",
      ...pinned,
      ...other,
      ...(cfg.dockFavorites ? ["favorites"] : []),
      "bin",
    ],
  };
}
export const MIN_SIZE = 32,
  MAX_SIZE = 64;
export const automaticSize = (width) =>
  clamp(Math.round(width * 0.035), 38, 56);
export function dockSize(width, count, split, preferred) {
  const target =
    Number.isFinite(preferred) && preferred > 0
      ? clamp(Math.round(preferred), MIN_SIZE, MAX_SIZE)
      : automaticSize(width);
  const dividers = split ? 2 : 1;
  let size = target;
  // Never displace the last application beyond the screen when transient
  // apps join the right section. Only very narrow web views should scroll.
  while (size > 28 && span(size) > width - 24) size--;
  function span(n) {
    const gap = clamp(Math.round(n * 0.2), 5, 12);
    return count * (n + gap) + dividers * (gap + 4) + 12;
  }
  const gap = clamp(Math.round(size * 0.2), 5, 12);
  const total = span(size);
  return {
    size,
    gap,
    pitch: size + gap,
    divider: gap + 4,
    total,
    scroll: total > width - 24,
    top: Math.round(size * 0.15),
    bottom: Math.round(size * 0.09) + 7,
  };
}
// Smooth, compact support: exactly three neighbours each side at most.
// A fraction of every item's added width is placed before the cursor,
// keeping its original target under the pointer, including at the edges.
export function lensLayout(entries, x, pitch, maxGrowth, room) {
  let before = 0,
    total = 0;
  const radius = pitch * 2.12;
  const result = entries.map(({ center, width, divider }) => {
    const weight =
      divider || !Number.isFinite(x) || Math.abs(x - center) >= radius
        ? 0
        : (1 + Math.cos((Math.PI * (x - center)) / radius)) * 0.5;
    const add = weight * maxGrowth;
    const cut = add ? clamp((x - center) / width + 0.5, 0, 1) : 0;
    before += cut * add;
    const move = total + add / 2;
    total += add;
    return { move, add };
  });
  // A pointer can cross the whole Dock before the next frame. Preserve the
  // unscaled center of every button, plus a margin for subpixel hit testing.
  const travel = Math.min(room, pitch / 2 - 3);
  const factor = Math.min(
    1,
    Math.max(0, travel) / Math.max(1, before, total - before),
  );
  for (const p of result) {
    p.move = (p.move - before) * factor;
    p.add *= factor;
  }
  return { result, left: before * factor, right: (total - before) * factor };
}
