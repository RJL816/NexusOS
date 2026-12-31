// Use Marked's GFM marker grammar, including CJK, non-breaking and tab
// spaces. An unfinished "- [ ] " is not a task and must stay untagged.
const marker = /\[[\t\fxX\p{Z}]\][ \t]+(?=\S)/u;
export const hasNoteTasks = (source) => marker.test(source);
export const taskChecked = (char) => char === "x" || char === "X";
export function taskAt(source, offset) {
  if (!Number.isInteger(offset) || offset < 1) return false;
  const probe = new RegExp(marker.source, "uy");
  probe.lastIndex = offset - 1;
  return probe.test(source);
}

// Only checkboxes emitted by Marked become controls. Imported HTML keeps the
// same sanitizer policy. No attributes, forms or inline handlers are allowed.
export function noteChecks(text, editable) {
  const markers = new Map();
  const prefix = editable ? crypto.randomUUID() : "";
  function checkbox({ checked }) {
    if (!editable) return checked ? "☑ " : "☐ ";
    const key = prefix + markers.size;
    markers.set(key, { checked, index: markers.size });
    return "<i>" + key + "</i> ";
  }
  function mount(fragment, parser) {
    if (!markers.size) return;
    const offsets = taskOffsets(text, parser, prefix, markers.size);
    for (const tag of fragment.querySelectorAll("i")) {
      const task = markers.get(tag.textContent);
      if (!task) continue;
      const symbol = task.checked ? "☑" : "☐";
      const pos = offsets[task.index];
      const li = tag.closest("li");
      if (!li || !pos || taskChecked(text[pos]) !== task.checked) {
        tag.replaceWith(symbol);
        continue;
      }
      const box = document.createElement("button");
      box.type = "button";
      box.className = "noteCheck";
      box.dataset.offset = String(pos);
      box.setAttribute("role", "checkbox");
      box.setAttribute("aria-checked", String(task.checked));
      let label = "";
      for (
        let node = tag.nextSibling;
        node && label.length < 120;
        node = node.nextSibling
      ) {
        if (node.matches?.("ul,ol,br")) break;
        label +=
          node.querySelector?.("annotation")?.textContent ?? node.textContent;
      }
      box.setAttribute(
        "aria-label",
        label.trim().slice(0, 120) || "待办 " + (task.index + 1),
      );
      box.title = task.checked ? "标为未完成" : "标为已完成";
      box.textContent = symbol;
      li.classList.add("noteCheckRow");
      tag.replaceWith(box);
    }
  }
  return { checkbox, mount };
}

// A fenced code example can contain the same checklist as a real task.
// Only ambiguous notes need a second lexer pass. Label candidates on that
// throwaway pass to recover source offsets even inside quotes and sublists.
function taskOffsets(text, parser, prefix, expected) {
  const slots = new RegExp(marker.source, "gu");
  const all = Array.from(text.matchAll(slots), (m) => m.index + 1);
  if (all.length === expected) return all;
  const tagged = text.replace(
    slots,
    (raw, pos) => raw + prefix + (pos + 1) + ":",
  );
  const found = [];
  parser.walkTokens(parser.lexer(tagged), (token) => {
    if (token.type === "list_item" && token.task) {
      const label = token.text.startsWith(prefix)
        ? token.text.slice(prefix.length).split(":", 1)[0]
        : "";
      found.push(Number(label));
    }
  });
  return found.length === expected ? found : [];
}
