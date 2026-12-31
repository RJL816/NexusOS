import { useLayoutEffect, useRef } from "react";
import { S, config } from "./model";
import { bound } from "./windowOps";

// Match the actual pane rather than inserting a wrapper around an editor.
// This matters for code editors and webviews, which must stay mounted.
const selectors = {
  paper: ".handoutReader > .excerpts",
  research: ".projectNav",
  files: ".fileBrowser > .side",
  notes: ".notebook:not(.narrow) > .side.wide",
  notebook: ".learnHub > aside",
  tasks: ".split > .side",
  settings: ".split > .side",
  tools: ".split > .side",
};
const sizes = {
  paper: [248, 430, 488],
  research: [162, 270, 618],
  files: [172, 368, 414],
  notes: [201, 382, 392],
  notebook: [185, 330, 460],
  tasks: [218, 304, 362],
  settings: [169, 292, 423],
  tools: [164, 280, 392],
};
function commitWidth(id, width) {
  const next = { ...S.cfg.sideWidths };
  if (width == null) delete next[id];
  else next[id] = width;
  if (S.cfg.sideWidths?.[id] !== next[id]) config({ sideWidths: next });
}
export function SidebarGrip({ id }) {
  const handle = useRef(null);
  const pref = S.cfg.sideWidths?.[id];
  useLayoutEffect(() => {
    const node = handle.current;
    if (!node) return;
    const root = node.parentElement;
    const content = root.querySelector(":scope > .content");
    let panel,
      drag,
      limit,
      frame = 0;
    const [min, max, rest] = sizes[id];
    const right = id === "paper";
    const setWidth = (value) => {
      if (Number.isFinite(value))
        root.style.setProperty(
          "--pane-width",
          bound(Math.round(value), min, limit) + "px",
        );
      else root.style.removeProperty("--pane-width");
    };
    function measure() {
      const w = root.clientWidth;
      limit = Math.min(max, Math.floor(w * 0.42), w - rest);
      const live =
        panel &&
        panel.isConnected &&
        w >= (right ? 780 : 650) &&
        limit > min &&
        panel.offsetWidth > 0;
      node.hidden = !live;
      if (!live) {
        root.style.removeProperty("--pane-width");
        return;
      }
      const current = drag?.width ?? pref;
      const effective = Number.isFinite(current)
        ? bound(Math.round(current), min, limit) + "px"
        : "";
      if (root.style.getPropertyValue("--pane-width") !== effective)
        setWidth(current);
      let px = panel.offsetLeft + (right ? 0 : panel.offsetWidth),
        top = panel.offsetTop;
      for (
        let parent = panel.offsetParent;
        parent && parent !== root;
        parent = parent.offsetParent
      ) {
        px += parent.offsetLeft;
        top += parent.offsetTop;
      }
      node.style.left = px + "px";
      node.style.top = top + 7 + "px";
      node.style.height = Math.max(20, panel.offsetHeight - 15) + "px";
      node.setAttribute("aria-valuemax", limit);
      node.setAttribute("aria-valuenow", panel.offsetWidth);
      node.setAttribute("aria-valuetext", panel.offsetWidth + " 像素");
    }
    const observer = new ResizeObserver((entries) => {
      if (entries.some((entry) => entry.target === root)) find();
      else measure();
    });
    function find() {
      const next = content.querySelector(selectors[id]);
      if (panel !== next) {
        if (panel) observer.unobserve(panel);
        panel = next;
        if (panel) observer.observe(panel);
      }
      measure();
    }
    observer.observe(root);
    const mounts = new MutationObserver(find);
    mounts.observe(content, { childList: true });
    const reader = right && content.querySelector(".handoutReader");
    if (reader) mounts.observe(reader, { childList: true });
    find();
    function update() {
      frame = 0;
      if (drag) setWidth(drag.width);
    }
    function move(e) {
      if (!drag || drag.pointer !== e.pointerId) return;
      const delta = (e.clientX - drag.start) * (right ? -1 : 1);
      if (!drag.started && Math.abs(delta) < 2) return;
      drag.started = true;
      drag.width = bound(Math.round(drag.base + delta), min, limit);
      if (!frame) frame = requestAnimationFrame(update);
    }
    function stop(e) {
      if (!drag) return;
      if (e.pointerId != null && drag.pointer !== e.pointerId) return;
      cancelAnimationFrame(frame);
      frame = 0;
      const save = e.type === "pointerup" && drag.started;
      const { pointer, width } = drag;
      drag = null;
      if (node.hasPointerCapture(pointer)) node.releasePointerCapture(pointer);
      window.removeEventListener("blur", stop);
      window.removeEventListener("keydown", escape, true);
      document.body.classList.remove("moving", "resizingSidebar");
      delete node.dataset.drag;
      setWidth(save ? width : pref);
      if (save) commitWidth(id, width);
    }
    function escape(e) {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        stop(e);
      }
    }
    function down(e) {
      if (e.button !== 0 || !e.isPrimary || drag || !panel) return;
      e.preventDefault();
      if (e.detail === 2) return;
      drag = {
        start: e.clientX,
        pointer: e.pointerId,
        base: panel.offsetWidth,
        width: panel.offsetWidth,
      };
      node.setPointerCapture(e.pointerId);
      node.dataset.drag = "";
      document.body.classList.add("moving", "resizingSidebar");
      window.addEventListener("blur", stop);
      window.addEventListener("keydown", escape, true);
    }
    function keys(e) {
      if (!panel || e.ctrlKey || e.altKey || e.metaKey || drag) return;
      const step = (e.shiftKey ? 24 : 8) * (right ? -1 : 1);
      const map = {
        ArrowLeft: panel.offsetWidth - step,
        ArrowRight: panel.offsetWidth + step,
        Home: min,
        End: limit,
        Enter: null,
      };
      if (!Object.hasOwn(map, e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      commitWidth(id, e.key === "Enter" ? null : bound(map[e.key], min, limit));
    }
    const reset = () => commitWidth(id, null);
    const listeners = {
      pointerdown: down,
      pointermove: move,
      pointerup: stop,
      lostpointercapture: stop,
      pointercancel: stop,
      keydown: keys,
      dblclick: reset,
    };
    for (const [type, fn] of Object.entries(listeners))
      node.addEventListener(type, fn);
    return () => {
      observer.disconnect();
      mounts.disconnect();
      stop({ type: "unmount" });
      for (const [type, fn] of Object.entries(listeners))
        node.removeEventListener(type, fn);
      root.style.removeProperty("--pane-width");
    };
  }, [id, pref]);
  if (!selectors[id]) return null;
  return (
    <div
      hidden
      className="sidebarGrip"
      tabIndex={0}
      role="separator"
      aria-orientation="vertical"
      aria-label="调整边栏宽度"
      aria-valuemin={sizes[id][0]}
      ref={handle}
      title="左右拖动调整边栏，双击恢复默认宽度"
    />
  );
}
