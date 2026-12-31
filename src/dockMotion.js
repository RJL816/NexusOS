import { lensLayout } from "./dockMath.mjs";

// Exact solution of a critically damped spring over the elapsed frame time.
// Elapsed seconds, not a fixed per-frame easing, keeps the 60/120 Hz feel alike.
function step(channel, dt) {
  const frequency = 48;
  const residual = channel.value - channel.goal;
  const t = channel.velocity + frequency * residual;
  const fade = Math.exp(-frequency * dt);
  channel.value = channel.goal + (residual + t * dt) * fade;
  channel.velocity = (channel.velocity - frequency * t * dt) * fade;
  if (
    Math.abs(channel.value - channel.goal) < 0.025 &&
    Math.abs(channel.velocity) < 0.8
  ) {
    channel.value = channel.goal;
    channel.velocity = 0;
    return false;
  }
  return true;
}
const channel = () => ({ value: 0, goal: 0, velocity: 0 });
// Keep unaffected icons moving with the edge of the tray when a transient
// app appears. Animate translate separately from the pointer's transform,
// so sweeping the cursor across a new app still hits its real button.
function easeMembership(el, plate, slots, metrics, history, animate) {
  const { size, total, scroll, pitch } = metrics;
  const prior = history.current;
  const positions = new Map(
    slots
      .filter((s) => s.node.dataset.dockId)
      .map((s) => [s.node.dataset.dockId, s.center - total / 2]),
  );
  history.current =
    el.offsetWidth && !scroll
      ? { positions, size, total, width: innerWidth }
      : null;
  const transitions = [];
  if (
    !animate ||
    !prior ||
    !history.current ||
    prior.width !== innerWidth ||
    prior.size !== size ||
    prior.total === total ||
    el.dataset.receiving
  )
    return transitions;
  const timing = { duration: 185, easing: "cubic-bezier(.18,.74,.26,1)" };
  for (const { node } of slots) {
    const id = node.dataset.dockId;
    if (!id) continue;
    const dx = prior.positions.get(id) - positions.get(id);
    if (!Number.isFinite(dx)) {
      transitions.push(
        node.animate(
          [
            { opacity: 0, scale: 0.78, translate: "0 6px" },
            { opacity: 1, scale: 1, translate: "0 0" },
          ],
          timing,
        ),
      );
    } else if (dx && Math.abs(dx) < pitch * 1.6) {
      transitions.push(
        node.animate(
          [{ translate: dx + "px 0" }, { translate: "0 0" }],
          timing,
        ),
      );
    }
  }
  transitions.push(
    plate.animate(
      [{ scale: prior.total / total + " 1" }, { scale: "1 1" }],
      timing,
    ),
  );
  return transitions;
}
export function mountLens(el, metrics, enabled, history) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const { size, pitch, total, scroll } = metrics;
  const start = (innerWidth - total) / 2,
    room = Math.max(0, start - 10);
  const nodes = [
    ...el.querySelectorAll(":scope > [data-dock-id], :scope > .dockRule"),
  ];
  // Read once. Never measure a transformed neighbour while the pointer moves.
  const slots = nodes.map((node) => ({
    node,
    // Keep the changing size correction local to the label and running dot.
    // Setting a custom property on the entire button also restyles its SVG tree.
    feedback: node.querySelector(".dockFeedback"),
    center: node.offsetLeft + node.offsetWidth / 2,
    divider: !node.dataset.dockId,
    width: node.offsetWidth,
    move: channel(),
    add: channel(),
  }));
  const plate = el.querySelector(".dockPlate");
  const transitions = easeMembership(
    el,
    plate,
    slots,
    metrics,
    history,
    enabled && !reduce.matches,
  );
  const left = channel(),
    right = channel();
  const channels = [left, right, ...slots.flatMap((s) => [s.move, s.add])];
  let frame = 0,
    last = 0,
    pending = false,
    pointer,
    hint;
  function paint(now) {
    frame = 0;
    if (pending) {
      pending = false;
      const layout = lensLayout(
        slots,
        pointer,
        pitch,
        Math.min(28, size * 0.48),
        room,
      );
      left.goal = layout.left;
      right.goal = layout.right;
      slots.forEach(({ move, add }, k) => {
        move.goal = layout.result[k].move;
        add.goal = layout.result[k].add;
      });
    }
    const dt = last ? Math.min((now - last) / 1000, 0.055) : 0.009;
    let unsettled = false;
    for (const c of channels) if (step(c, dt)) unsettled = true;
    for (const { node, feedback, move, add } of slots) {
      const scale = 1 + add.value / pitch;
      if (!move.value && !add.value) {
        node.style.removeProperty("transform");
        feedback?.style.removeProperty("--unscale");
      } else {
        node.style.transform =
          "translateX(" +
          move.value.toFixed(2) +
          "px) scale(" +
          scale.toFixed(5) +
          ")";
        if (add.value)
          feedback?.style.setProperty("--unscale", (1 / scale).toFixed(4));
        else feedback?.style.removeProperty("--unscale");
      }
    }
    // Grow a single composited background, without re-laying out its tray
    // or changing the computed styles of every descendant.
    if (!left.value && !right.value) plate.style.removeProperty("transform");
    else
      plate.style.transform =
        "translateX(" +
        ((right.value - left.value) / 2).toFixed(2) +
        "px) scaleX(" +
        (1 + (left.value + right.value) / total).toFixed(5) +
        ")";
    last = unsettled ? now : 0;
    if (unsettled) frame = requestAnimationFrame(paint);
  }
  function target(x) {
    if (x === pointer) return;
    pointer = x;
    pending = true;
    if (!frame) frame = requestAnimationFrame(paint);
  }
  function move(e) {
    if (
      e.pointerType !== "mouse" ||
      e.buttons ||
      el.dataset.gesture ||
      el.dataset.menu
    )
      return;
    if (!hint && !scroll)
      hint = setTimeout(() => {
        el.dataset.tips = "true";
      }, 290);
    if (enabled && !scroll && !reduce.matches && room > 6)
      target(e.clientX - start);
  }
  function clearHints() {
    clearTimeout(hint);
    hint = 0;
    delete el.dataset.tips;
  }
  function leave() {
    clearHints();
    target(undefined);
  }
  function reset() {
    for (const animation of transitions.splice(0)) animation.cancel();
    clearHints();
    cancelAnimationFrame(frame);
    frame = last = 0;
    pending = false;
    pointer = undefined;
    for (const c of channels) c.value = c.velocity = c.goal = 0;
    for (const { node, feedback } of slots) {
      node.style.removeProperty("transform");
      feedback?.style.removeProperty("--unscale");
    }
    plate.style.removeProperty("transform");
  }
  const events = [
    [el, "pointermove", move],
    [el, "pointerleave", leave],
    [el, "dragenter", reset],
    [el, "focusin", clearHints],
    [window, "blur", reset],
    [reduce, "change", reset],
  ];
  for (const [node, name, fn] of events) node.addEventListener(name, fn);
  return {
    reset,
    dispose() {
      reset();
      for (const [node, name, fn] of events) node.removeEventListener(name, fn);
    },
  };
}
