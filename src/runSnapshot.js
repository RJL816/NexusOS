import { tableType } from "./notebookFormat";

export const simple = (o) =>
  String(
    (o.output_type === "error"
      ? o.traceback?.join("\n") || o.ename + ": " + o.evalue
      : o.text || o.data?.["text/plain"]) || "",
  ).replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");

export function outputText(outputs) {
  return outputs
    .map((o) => {
      const tab = o.data?.[tableType];
      if (!tab) return simple(o);
      return [tab.columns, ...tab.rows]
        .map((r) => r.map((s) => s.replace(/[\t\r\n]/g, " ")).join("\t"))
        .join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

export const numbers = (output) =>
  (
    output.slice(-12000).match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[Ee][-+]?\d+)?/g) ||
    []
  ).filter((x) => Number.isFinite(Number(x)));

// Keep a bounded execution trace only for this live notebook. Outputs loaded
// from disk or imported from .ipynb have no trustworthy execution history.
export function track(trace, source, result) {
  if (!result.provenance) return;
  const n = result.count;
  if (n === 1 || n !== trace.current?.count + 1) {
    trace.current = { steps: [], length: 0 };
  }
  const t = trace.current;
  t.count = n;
  if (result.outputs.some((o) => o.output_type === "error")) {
    return;
  }
  // Never hold large figure buffers just for identity checks.
  if (!t.outputs) t.outputs = new WeakMap();
  t.outputs.set(result.outputs, n);
  t.steps.push({ n, source, meta: result.provenance });
  t.length += source.length;
  while (t.steps.length > 150 || t.length > 1024000) {
    t.length -= t.steps.shift().source.length;
  }
}

export function capture(trace, cell) {
  const t = trace.current;
  const n = t?.outputs?.get(cell.outputs);
  const steps = t?.steps.filter((s) => s.n <= n);
  const last = steps?.at(-1);
  if (!last || last.n !== n || last.source !== cell.source) return null;
  const { python, system, packages } = last.meta;
  const files = steps.flatMap((s) => s.meta.files);
  return {
    steps: steps.map((s) => s.source),
    skipped: last.n - steps.length,
    python,
    system,
    packages,
    lock: last.meta.lock,
    files: files.slice(0, 100),
    limited: files.length > 100 || steps.some((s) => s.meta.limited),
  };
}
