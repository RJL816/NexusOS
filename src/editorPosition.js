import { useLayoutEffect } from "react";
import { S } from "./model";
import { position, putPosition } from "./workTrail";

// Positions are local to this device. Never persist editor contents here.
export function useEditorPosition(ref, id, section, enabled = true) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!id || !enabled || !el || S.cfg.rememberWork === false) return;
    const point = position(id, section);
    if (point && point.length === el.value.length) {
      el.setSelectionRange(point.start, point.end);
      el.scrollTop = point.scroll || 0;
    }
    function save() {
      if (S.cfg.rememberWork === false) return;
      putPosition(id, section, {
        start: el.selectionStart,
        end: el.selectionEnd,
        length: el.value.length,
        scroll: el.scrollTop,
      });
    }
    el.addEventListener("blur", save);
    window.addEventListener("pagehide", save);
    window.addEventListener("nexus-save-position", save);
    return () => {
      save();
      el.removeEventListener("blur", save);
      window.removeEventListener("pagehide", save);
      window.removeEventListener("nexus-save-position", save);
    };
  }, [ref, id, section, enabled, S.cfg.rememberWork]);
}
