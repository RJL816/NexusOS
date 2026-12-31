import { useLayoutEffect, useRef } from "react";
import { S } from "./model";

const tabbable =
  'button:enabled,input:enabled,select:enabled,textarea:enabled,[tabindex="0"]';
// Only modal, overlaid sidebars should capture Tab. Ordinary side-by-side panes
// keep their natural tab order, editor selections and scroll positions.
export function useDrawerFocus(root, shown, sideSelector, underSelector) {
  const previous = useRef(null);
  useLayoutEffect(() => {
    if (!shown) return;
    const host = root.current;
    const panel = host?.querySelector(sideSelector);
    const below = host?.querySelector(underSelector);
    if (!panel || !below) return;
    const win = host.closest(".win");
    const source = document.activeElement;
    const trigger = win.querySelector("[data-toggle-sidebar]");
    previous.current =
      below.contains(source) || source === trigger ? source : null;
    const prior = below.inert;
    below.inert = true;
    const choices = () =>
      [...panel.querySelectorAll(tabbable)].filter(
        (n) => n.offsetWidth && n.tabIndex >= 0,
      );
    const land = () => {
      const first = panel.querySelector(
        ".searchPreference input, .noteSearch input, .handoutDirectory input, .month .chosen, button[aria-current=page], .handoutAside button[aria-pressed=true]",
      );
      (first?.offsetWidth ? first : choices()[0])?.focus({
        preventScroll: true,
      });
    };
    if (win.classList.contains("front") && !S.overlay && !S.dialog) land();
    const trap = (e) => {
      if (
        S.dialog ||
        S.overlay ||
        e.isComposing ||
        !win.classList.contains("front") ||
        e.key !== "Tab" ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey
      )
        return;
      const nodes = choices();
      if (!nodes.length) return;
      e.preventDefault();
      e.stopPropagation();
      const index = nodes.indexOf(document.activeElement);
      nodes[
        index < 0
          ? e.shiftKey
            ? nodes.length - 1
            : 0
          : (index + (e.shiftKey ? -1 : 1) + nodes.length) % nodes.length
      ].focus();
    };
    document.addEventListener("keydown", trap, true);
    return () => {
      document.removeEventListener("keydown", trap, true);
      below.inert = prior;
      const before = previous.current;
      previous.current = null;
      requestAnimationFrame(() => {
        if (
          S.overlay ||
          S.dialog ||
          !win.isConnected ||
          !win.classList.contains("front") ||
          below.inert
        )
          return;
        const dest = document.activeElement;
        if (
          dest &&
          dest !== document.body &&
          dest !== win &&
          dest !== trigger &&
          !panel.contains(dest) &&
          !dest.closest(".sideShade,.noteBackdrop")
        )
          return;
        const restore =
          before?.isConnected && before.offsetWidth ? before : trigger;
        restore?.focus({ preventScroll: true });
      });
    };
  }, [shown, sideSelector, underSelector, root]);
}
