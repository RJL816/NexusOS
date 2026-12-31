// Shared by learning windows. Keep selection and focus separate: browsing a
// course or tab must not create a note, change a lesson or launch Python.
export function plainStudyKey(e) {
  return !(
    e.defaultPrevented ||
    e.ctrlKey ||
    e.metaKey ||
    e.altKey ||
    (e.shiftKey && e.key !== "Tab") ||
    e.isComposing ||
    e.nativeEvent?.isComposing
  );
}

export function stepKey(e, axis = "both", wrapTab = false) {
  if (!plainStudyKey(e)) return;
  const key = e.key;
  if (key === "Home" || key === "End") return key;
  if (wrapTab && key === "Tab") return e.shiftKey ? "prev" : "next";
  if (axis !== "horizontal") {
    if (key === "ArrowUp") return "prev";
    if (key === "ArrowDown") return "next";
  }
  if (axis !== "vertical") {
    if (key === "ArrowLeft") return "prev";
    if (key === "ArrowRight") return "next";
  }
}

export function focusStep(root, step, selector = "button:enabled") {
  if (!root || !step) return;
  const nodes = [...root.querySelectorAll(selector)].filter(
    (el) => el.getClientRects().length,
  );
  if (!nodes.length) return;
  const current = nodes.indexOf(document.activeElement);
  const index =
    step === "Home"
      ? 0
      : step === "End"
        ? nodes.length - 1
        : step === "prev"
          ? current <= 0
            ? nodes.length - 1
            : current - 1
          : (current + 1) % nodes.length;
  nodes[index].focus();
  return nodes[index];
}

export function stepButtons(e, axis, options = {}) {
  const step = stepKey(e, axis, options.wrapTab);
  if (!step || !e.target.matches("button")) return;
  const next = focusStep(
    options.root || e.currentTarget,
    step,
    options.selector,
  );
  if (!next) return;
  e.preventDefault();
  e.stopPropagation();
  if (options.activate) next.click();
}
