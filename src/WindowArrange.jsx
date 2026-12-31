import { useRef, useState, useLayoutEffect } from "react";
import { S, active, apps, ui, dockIdentity } from "./model";
import { Icon, I } from "./ui";
import {
  arrangement,
  arrangeWindow,
  nextWindow,
  canArrange,
  canUseCorners,
  canUndoArrangement,
} from "./windowOps";

const basic = [
  ["left", "左半屏"],
  ["right", "右半屏"],
  ["full", "填满"],
  ["center", "居中"],
];
const corners = [
  ["nw", "左上"],
  ["ne", "右上"],
  ["sw", "左下"],
  ["se", "右下"],
];
const clearPreview = () => {
  if (S.arrangePreview) ui({ arrangePreview: null });
};

export function Arrange({ w }) {
  const [shown, set] = useState(false),
    ref = useRef(),
    timer = useRef(),
    opening = useRef(false);
  const enabled =
    active() === w.id && !w.min && !S.overlay && !S.dialog && !S.appFull;
  const other = shown && nextWindow(w);
  const allowed = enabled && (!shown || canArrange(w));
  const close = () => {
    clearTimeout(timer.current);
    set(false);
    clearPreview();
  };
  useLayoutEffect(() => {
    const root = ref.current;
    if (!enabled || !canArrange(w)) {
      set(false);
      if (S.arrangePreview?.owner === w.id) clearPreview();
      return;
    }
    const green = root.parentElement.querySelector(".lights button:last-child");
    const hold = () => clearTimeout(timer.current);
    function open(keyboard = false) {
      hold();
      if (document.fullscreenElement || S.appFull || S.dialog || S.overlay)
        return;
      opening.current = keyboard;
      set(true);
      if (keyboard)
        requestAnimationFrame(() =>
          root
            .querySelector(".arrangePicks button")
            ?.focus({ preventScroll: true }),
        );
    }
    const start = (e) => {
      if (e.buttons || e.pointerType !== "mouse" || shown) return;
      if (opening.current) return;
      hold();
      opening.current = true;
      timer.current = setTimeout(() => open(), 370);
    };
    const leave = () => {
      hold();
      opening.current = false;
      // Removing the panel after tiling also triggers pointerleave. Do not arm a stale close.
      if (shown && !root.contains(document.activeElement))
        timer.current = setTimeout(close, 255);
    };
    const dismiss = () => {
      opening.current = false;
      close();
    };
    const onDown = (e) => {
      if (!root.contains(e.target)) dismiss();
    };
    const context = (e) => {
      e.preventDefault();
      open(e.type === "keydown");
    };
    function key(e) {
      if (e.isComposing) return;
      if (e.target === green && ["ArrowDown", "ContextMenu"].includes(e.key)) {
        e.stopPropagation();
        context(e);
        return;
      }
      if (!shown) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
        if (root.contains(document.activeElement))
          green.focus({ preventScroll: true });
      } else if (root.contains(e.target)) {
        const cells = [...root.querySelectorAll("button")],
          pos = cells.indexOf(e.target);
        const d = {
          ArrowDown: 4,
          ArrowUp: -4,
          ArrowLeft: -1,
          ArrowRight: 1,
          Tab: e.shiftKey ? -1 : 1,
        }[e.key];
        if (d || e.key === "Home" || e.key === "End") {
          e.preventDefault();
          e.stopPropagation();
          const last = cells.length - 1;
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? last
                : Math.abs(d) === 4
                  ? Math.max(0, Math.min(last, pos + d))
                  : (pos + d + cells.length) % cells.length;
          cells[next].focus({ preventScroll: true });
        }
      }
    }
    const listen = [
      [green, "pointermove", start],
      [green, "pointerleave", leave],
      [green, "click", dismiss],
      [green, "contextmenu", context],
      [root, "pointerenter", hold],
      [root, "pointerleave", leave],
      [window, "pointerdown", onDown],
      [window, "keydown", key, true],
      [window, "blur", dismiss],
      [window, "resize", dismiss],
      [document, "fullscreenchange", dismiss],
    ];
    for (const [el, type, fn, c] of listen) el.addEventListener(type, fn, c);
    green.setAttribute("aria-expanded", String(shown));
    return () => {
      hold();
      opening.current = false;
      green.removeAttribute("aria-expanded");
      for (const [el, type, fn, c] of listen)
        el.removeEventListener(type, fn, c);
      if (S.arrangePreview?.owner === w.id) clearPreview();
    };
  }, [enabled, shown, w.id, w.tile, !!w.classPane]);
  function preview(key) {
    if (!key) return clearPreview();
    const frames = arrangement(w, key, other);
    if (frames.length) ui({ arrangePreview: { frames, owner: w.id } });
  }
  const props = (key, label) => ({
    type: "button",
    title: label,
    "data-place": key,
    onPointerEnter: () => preview(key),
    onPointerLeave: clearPreview,
    onFocus: () => preview(key),
    onBlur: clearPreview,
    onClick: () => {
      arrangeWindow(w, key);
      close();
    },
  });
  const paired = other && canArrange(other);
  return (
    <div
      className="arrange"
      ref={ref}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      {shown && allowed && (
        <section className="surface arrangePanel" aria-label="排列窗口">
          <div className="arrangeHeading">
            <span>移动与调整大小</span>
            {canUndoArrangement(w) && (
              <button
                className="arrangeUndo"
                {...props("undo", "恢复上次排列前的位置")}
              >
                <I n="RotateCcw" size={13} />
                还原
              </button>
            )}
          </div>
          <div className="arrangePicks">
            {[...basic, ...(canUseCorners() ? corners : [])].map(
              ([key, label]) => (
                <button
                  key={key}
                  {...props(key, label)}
                  aria-pressed={w.max ? key === "full" : w.tile === key}
                >
                  <span
                    className="placementShape"
                    data-key={key}
                    aria-hidden="true"
                  />
                  {label}
                </button>
              ),
            )}
          </div>
          {paired && (
            <button
              className="arrangeBoth"
              {...props(
                "pair",
                "与" + apps[dockIdentity(other)][0] + "并排显示",
              )}
            >
              <Icon id={dockIdentity(other)} size={22} />
              <span className="ell flex">
                与{apps[dockIdentity(other)][0]}并排显示
              </span>
              <I n="Columns2" size={15} />
            </button>
          )}
        </section>
      )}
    </div>
  );
}
export function PlacementGuide() {
  const preview = S.arrangePreview;
  if (
    !preview ||
    S.appFull ||
    S.overlay ||
    S.dialog ||
    preview.owner !== active()
  )
    return null;
  return (
    <div className="placementGuide" aria-hidden="true">
      {preview.frames.map(({ id, patch, ...position }) => (
        <div key={id} style={position} className="guidePane">
          {preview.frames.length > 1 && (
            <span>
              <Icon id={id} size={24} />
              {apps[id][0]}
            </span>
          )}
        </div>
      ))}
    </div>
  );
}
