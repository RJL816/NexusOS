import { getMany, set, setMany } from "idb-keyval";

// The full record is always a usable 1.x workspace. Between checkpoints,
// write only the active fields instead of cloning every chart on each key.
// No debouncing of edits: each change gets its own IndexedDB transaction.
const key = "workspace:edits";
const fieldsByKind = {
  notes: ["name", "text"],
  studio: ["name", "code"],
  research: [
    "text",
    "conclusion",
    "manuscript",
    "latex",
    "weekly",
    "planDraft",
    "inquiryDraft",
    "paperClips",
    "paperDrafts",
    "meetingSlides",
  ],
  paper: ["annotation", "page"],
  lecture: ["position", "duration", "page", "part", "draft", "returnAt"],
  slides: ["page", "annotation"],
  notebook: ["position"],
};
const cellFields = [
  "source",
  "stale",
  "fold",
  "outputs",
  "elapsedMs",
  "execution_count",
];
const allowed = (record, names) =>
  names && Object.keys(record).every((k) => names.includes(k));

function replay(snapshot, edits) {
  if (!snapshot || !(edits instanceof Map)) return;
  for (const doc of snapshot.items) {
    const change = edits.get(doc.id);
    if (
      !change ||
      change.type !== doc.type ||
      doc.updated !== change.base ||
      !allowed(change.fields, fieldsByKind[doc.type])
    )
      continue;
    if (change.cells.size) {
      if (doc.type !== "notebook" || doc.cells.length !== change.length)
        continue;
      // Reordering, conversion and structural edits always checkpoint. Only
      // merge writes matching the exact cell at its original offset.
      if (
        ![...change.cells].every(
          ([index, cell]) =>
            doc.cells[index]?.id === cell.id &&
            doc.cells[index].cell_type === cell.kind &&
            allowed(cell.values, cellFields),
        )
      )
        continue;
      for (const [index, cell] of change.cells)
        Object.assign(doc.cells[index], cell.values);
    }
    Object.assign(doc, change.fields, { updated: change.updated });
  }
}

function record(edits, { prior, next, fields, cell }) {
  if (!prior || !allowed(fields, fieldsByKind[prior.type])) return false;
  if (cell && (!allowed(cell.values, cellFields) || prior.type !== "notebook"))
    return false;
  const previous = edits.get(prior.id);
  const changes = new Map(previous?.cells);
  if (cell) {
    const { index, values } = cell;
    const ref = prior.cells[index];
    changes.set(index, {
      id: ref.id,
      kind: ref.cell_type,
      values: { ...changes.get(index)?.values, ...values },
    });
    // Large new plots should not travel with subsequent keystrokes.
    if (values.outputs) {
      let size = 0;
      for (const { values: change } of changes.values())
        for (const out of change.outputs || [])
          size +=
            (out.data?.["image/png"]?.length || 0) +
            (out.data?.["text/plain"]?.length || 0) +
            (out.text?.length || 0);
      if (size > 1024 * 1024) return false;
    }
  }
  // Bound the delta even when working across many documents or running all cells.
  if (edits.size >= 12 || changes.size > 48) return false;
  edits.set(prior.id, {
    type: prior.type,
    base: previous ? previous.base : prior.updated,
    updated: next.updated,
    fields: { ...previous?.fields, ...fields },
    cells: changes,
    length: prior.cells?.length,
  });
  return true;
}

export function workspaceWrites(error, recovered) {
  let edits = new Map(),
    timer,
    latest,
    restoring = false,
    failed = false,
    pending = Promise.resolve();
  const failure = () => {
    failed = true;
    error();
  };
  function checkpoint() {
    clearTimeout(timer);
    if (!latest || restoring) return;
    edits = new Map();
    const retry = failed;
    failed = false;
    // Clear the journal and replace the snapshot in the same transaction.
    pending = setMany([
      ["workspace", latest],
      [key, null],
    ]).then(() => {
      if (retry && !failed) recovered?.();
    }, failure);
  }
  function flush() {
    if (edits.size) checkpoint();
  }
  window.addEventListener("pagehide", flush);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) flush();
  });
  return {
    async drain() {
      if (restoring) return false;
      // A checkpoint includes all preceding edits even if a journal write failed.
      if (edits.size || failed) checkpoint();
      for (;;) {
        const saving = pending;
        await saving;
        if (saving === pending) return !failed && !restoring;
        if (edits.size) checkpoint();
      }
    },
    async beforeRestart(data) {
      if (restoring) throw Error("请等数据恢复完成后再安装");
      await setMany([
        ["workspace:before-update", data],
        ["workspace", data],
        [key, null],
      ]);
    },
    async read() {
      const [snapshot, pending] = await getMany(["workspace", key]);
      replay(snapshot, pending);
      latest = snapshot;
      if (snapshot && pending) checkpoint();
      return snapshot;
    },
    write(data, change) {
      const hasBase = !!latest;
      latest = data;
      if (restoring) return;
      if (!hasBase || failed || !change || !record(edits, change))
        return checkpoint();
      pending = set(key, new Map(edits)).catch(failure);
      clearTimeout(timer);
      timer = setTimeout(checkpoint, 1800);
    },
    pause() {
      restoring = true;
      clearTimeout(timer);
      return () => {
        restoring = false;
        checkpoint();
      };
    },
  };
}
