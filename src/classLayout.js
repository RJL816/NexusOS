import { S, config, ui, currentSpace, item } from "./model";

export const paneNames = { lecture: "视频", notes: "笔记", notebook: "代码" };
export const paneIds = Object.keys(paneNames);
export const presets = {
  left: "主窗在左",
  right: "主窗在右",
  top: "主窗在上",
  bottom: "主窗在下",
  columns: "三列并排",
};
const gap = 8,
  edge = 3;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const fraction = (v, f) => (Number.isFinite(v) ? clamp(v, 0.08, 0.92) : f);
export function settings(p = S.classPreview || S.cfg.classLayout || {}) {
  const order =
    Array.isArray(p.order) &&
    p.order.length === 3 &&
    paneIds.every((id) => p.order.includes(id))
      ? p.order
      : paneIds;
  const preset = Object.hasOwn(presets, p.preset) ? p.preset : "left";
  return {
    order,
    preset,
    // Preserve explicit 1.8 layouts. A new desk fits video by default.
    auto: p.auto ?? !Object.hasOwn(presets, p.preset),
    pairAuto: p.pairAuto !== false,
    x: fraction(p.x, 0.515),
    y: fraction(p.y, 0.46),
    a: fraction(p.a, 0.37),
    b: fraction(p.b, 0.68),
  };
}
// The frame's border takes two CSS pixels, the player title another 54.
const cap = 54,
  border = 2;
const deskHeight = () => innerHeight - (S.shellFull ? 38 : 131);
export function videoRatio(video) {
  const r = video?.videoAspect;
  return Number.isFinite(r) && r >= 0.2 && r <= 5 ? r : 16 / 9;
}
export function pairPlayer() {
  const player = S.wins.find((w) => w.id === "lecture" && currentSpace(w));
  if (
    !player?.lessonLayout ||
    player.tile !== "left" ||
    player.min ||
    player.max ||
    !["notes", "notebook"].includes(player.lessonPair)
  )
    return null;
  return S.wins.some(
    (w) =>
      currentSpace(w) &&
      !w.min &&
      !w.max &&
      w.id === player.lessonPair &&
      w.tile === "right",
  )
    ? player
    : null;
}
// Use the remaining room for a live timestamp editor where a wide lecture
// would otherwise leave two large empty bands in the two-window view.
export function fittedPairWidth() {
  if (S.cfg.classLayout?.pairAuto === false) return null;
  const player = pairPlayer();
  if (!player) return null;
  const ratio = videoRatio(item(player.file));
  const target = (deskHeight() - cap - border) * ratio + border + 4;
  const max = Math.min(innerWidth * 0.7, innerWidth - 360);
  // Fill the height directly when possible. Otherwise leave at least one
  // compact editor row rather than two unusable strips above and below.
  const targetWithShelf = Math.min(innerWidth * 0.66, target - ratio * 118);
  const width =
    target > max && !S.cfg.biliOriginal
      ? Math.max(Math.min(max, innerWidth * 0.48), targetWithShelf)
      : target;
  return Math.round(clamp(width, innerWidth * 0.3, max));
}
export function captureSpace(w, video) {
  if (
    w.classPane ||
    w.max ||
    !w.wide ||
    S.cfg.biliOriginal ||
    w.tile !== "left" ||
    !["notes", "notebook"].includes(w.lessonPair) ||
    S.cfg.classLayout?.pairAuto === false ||
    !w.pairedFile
  )
    return 0;
  const room = Math.round(
    w.h - cap - border - (w.w - border) / videoRatio(video),
  );
  return room >= 110 ? room : 0;
}
// Pick the topology first. Portrait clips and ultrawide desktops can use
// a full-height video column. Otherwise put the second editor underneath
// the video so there is a useful destination for every recovered pixel.
function fitVideo(p, player, W, H, minH) {
  const aspect = videoRatio(item(player.file));
  const [one, two] = p.order.filter((id) => id !== "lecture");
  const full = (H - cap - border) * aspect + border + gap / 2;
  if (full <= Math.min(W * 0.68, W - 364)) {
    return {
      ...p,
      preset: "left",
      order: ["lecture", one, two],
      x: clamp(full, 364, W - 364) / W,
      y: 0.49,
    };
  }
  const reserve = Math.max(minH, Math.min(320, Math.round(H * 0.32)));
  const available = H - reserve - gap / 2 - cap - border;
  const col = clamp(
    Math.round(Math.min(W * 0.6, available * aspect + gap / 2 + border)),
    364,
    W - 364,
  );
  const row = clamp(
    Math.round((col - gap / 2 - border) / aspect + cap + border + gap / 2),
    minH,
    H - minH,
  );
  return {
    ...p,
    preset: "right",
    order: [one, "lecture", two],
    x: col / W,
    y: row / H,
  };
}
export function changeLayout(values, preview = false) {
  const next = { ...settings(), ...values };
  if (preview) ui({ classPreview: next });
  else {
    if (S.classPreview) ui({ classPreview: null });
    config({ classLayout: next });
  }
}
// Detach the same windows at their current pixel coordinates. No editor,
// guest or interpreter is replaced when switching geometry.
export function floatClass() {
  const layout = classroom();
  if (!layout || layout.floating || Object.keys(layout.frames).length !== 3)
    return;
  ui({
    wins: S.wins.map((w) => {
      const f = layout.frames[w.id];
      if (!f) return w;
      return {
        ...w,
        ...(w.id === "lecture" ? { classFloating: true } : {}),
        x: f.x,
        y: f.y,
        w: f.width,
        h: f.height,
        tile: null,
        max: false,
      };
    }),
  });
}
export function rejoinClass() {
  const layout = classroom();
  if (!layout?.floating) return;
  ui({
    wins: S.wins.map((w) =>
      !layout.group.includes(w)
        ? w
        : {
            ...w,
            classFloating: false,
            tile: w.id === "lecture" ? "left" : "right",
            max: false,
            min: false,
          },
    ),
  });
}
export function exchange(pane, other) {
  const current = classroom()?.placement || settings();
  const { order } = current;
  if (other && other !== pane && order.includes(other) && order.includes(pane))
    changeLayout({
      ...current,
      auto: false,
      order: order.map((id) =>
        id === pane ? other : id === other ? pane : id,
      ),
    });
}
export function setPreset(preset) {
  const p = settings();
  const axis = (s) =>
    ["left", "right"].includes(s)
      ? "x"
      : ["top", "bottom"].includes(s)
        ? "y"
        : "c";
  const flip = axis(p.preset) === axis(preset) && preset !== p.preset;
  const key = axis(preset);
  changeLayout({
    auto: false,
    preset,
    ...(flip && key !== "c" ? { [key]: 1 - p[key] } : {}),
  });
}
export function resetLayout() {
  changeLayout({
    auto: true,
    preset: "left",
    order: paneIds,
    x: 0.515,
    y: 0.46,
    a: 0.37,
    b: 0.68,
  });
}
export function isClassGroup(wins = S.wins) {
  const player = wins.find((w) => w.id === "lecture");
  const files = player?.classFiles;
  if (
    !files ||
    player.lessonPair !== "triple" ||
    !player.file ||
    !player.lessonLayout
  )
    return false;
  return paneIds.every((id) =>
    wins.some(
      (w) =>
        w.id === id &&
        w.space === player.space &&
        (id === "lecture" || files[id] === w.file),
    ),
  );
}
export function classroom() {
  const group = S.wins.filter((w) => currentSpace(w) && paneIds.includes(w.id));
  if (!isClassGroup(group)) return null;
  // Open a note's timeline in-place so the timestamps remain reachable.
  // Full card practice (Alt+4) still gets the entire right-hand pane.
  if (group.some((w) => w.quickReview && !w.expandRecap)) return null;
  if (group.some((w) => w.id === "lecture" && w.classFloating))
    return { frames: {}, bars: [], group, floating: true };
  if (group.some((w) => w.tile !== (w.id === "lecture" ? "left" : "right")))
    return null;
  const W = innerWidth - 2 * edge,
    H = deskHeight();
  const frames = {},
    bars = [];
  const minH = Math.min(230, Math.floor(H * 0.425));
  const prefs = settings();
  const visible = group.filter((w) => !w.min);
  const placement =
    prefs.auto && visible.length === 3
      ? fitVideo(
          prefs,
          group.find((w) => w.id === "lecture"),
          W,
          H,
          minH,
        )
      : prefs;
  const { order, preset, x, y, a, b } = placement;
  const [main, first, last] = order;
  const frame = (id, l, t, w, h) => {
    frames[id] = { x: l + edge, y: t, width: w, height: h };
  };
  const cut = (key, axis, value, min, max, offset, length) => {
    const size = axis === "x" ? W : H;
    const pos = clamp(Math.round(size * value), min, max);
    bars.push({ key, axis, pos, size, min, max, offset, length });
    return pos;
  };
  if (visible.length < 3) {
    if (!visible.length) return null;
    if (visible.length === 1) frame(visible[0].id, 0, 0, W, H);
    else {
      const [one, two] = order.filter((id) => visible.some((w) => w.id === id));
      const mid = cut("x", "x", x, 364, W - 364, 0, H);
      frame(one, 0, 0, mid - gap / 2, H);
      frame(two, mid + gap / 2, 0, W - mid - gap / 2, H);
    }
  } else if (preset === "columns" && W >= 1110) {
    const min = 364;
    const p1 = cut(
      "a",
      "x",
      a,
      min,
      Math.max(min, Math.min(W - min * 2, Math.round(W * b) - min)),
      0,
      H,
    );
    const p2 = cut("b", "x", b, p1 + min, W - min, 0, H);
    frame(main, 0, 0, p1 - gap / 2, H);
    frame(first, p1 + gap / 2, 0, p2 - p1 - gap, H);
    frame(last, p2 + gap / 2, 0, W - p2 - gap / 2, H);
  } else {
    const vertical = preset === "top" || preset === "bottom";
    const end = preset === "bottom" || preset === "right";
    const xx = cut("x", "x", x, 364, W - 364, 0, H);
    const yy = cut("y", "y", y, minH, H - minH, 0, W);
    const left = xx - gap / 2,
      right = W - xx - gap / 2,
      top = yy - gap / 2,
      bot = H - yy - gap / 2;
    if (vertical) {
      const row = end ? 0 : yy + gap / 2,
        h = end ? top : bot;
      frame(main, 0, end ? yy + gap / 2 : 0, W, end ? bot : top);
      frame(first, 0, row, left, h);
      frame(last, xx + gap / 2, row, right, h);
      Object.assign(bars[0], { offset: row, length: h });
    } else {
      const col = end ? 0 : xx + gap / 2,
        w = end ? left : right;
      frame(main, end ? xx + gap / 2 : 0, 0, end ? right : left, H);
      frame(first, col, 0, w, top);
      frame(last, col, yy + gap / 2, w, bot);
      Object.assign(bars[1], { offset: col, length: w });
    }
  }
  const handles =
    !S.overlay &&
    visible.every((w) => !w.max) &&
    S.wins
      .filter((w) => currentSpace(w) && !w.min)
      .slice(-visible.length)
      .every((w) => paneIds.includes(w.id));
  return { frames, bars: handles ? bars : [], group, placement };
}
export function dropTarget(frames, source, event) {
  for (const [id, f] of Object.entries(frames)) {
    if (
      id !== source &&
      event.clientX >= f.x &&
      event.clientX <= f.x + f.width &&
      event.clientY >= f.y + 35 &&
      event.clientY <= f.y + 35 + f.height
    )
      return id;
  }
}
