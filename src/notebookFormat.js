const plain = (x) =>
  Array.isArray(x) && x.every((t) => typeof t === "string")
    ? x.join("")
    : typeof x === "string"
      ? x
      : "";
const count = (x) => (Number.isInteger(x) && x >= 0 ? x : null);
export const cell = (source = "", cell_type = "code") => ({
  id: crypto.randomUUID(),
  cell_type,
  source,
  outputs: [],
  execution_count: null,
});
export const tableType = "application/vnd.nexus.table+json";
function output(o) {
  const output_type = o?.output_type;
  if (output_type === "stream")
    return {
      output_type,
      name: o.name === "stderr" ? "stderr" : "stdout",
      text: plain(o.text),
    };
  if (output_type === "error")
    return {
      output_type,
      ename: plain(o.ename) || "Error",
      evalue: plain(o.evalue),
      traceback: Array.isArray(o.traceback)
        ? o.traceback.filter((l) => typeof l === "string")
        : [],
    };
  if (!["execute_result", "display_data"].includes(output_type)) return null;
  const s = o.data || {},
    data = {};
  for (const key of ["text/plain", "image/png", "image/jpeg"])
    if (plain(s[key])) data[key] = plain(s[key]);
  const t = s[tableType];
  if (
    Array.isArray(t?.columns) &&
    t.columns.every((v) => typeof v === "string") &&
    Array.isArray(t.rows) &&
    t.rows.every(
      (r) => Array.isArray(r) && r.every((v) => typeof v === "string"),
    )
  ) {
    data[tableType] = {
      columns: t.columns,
      rows: t.rows,
      total: Number(t.total) || t.rows.length,
    };
  }
  if (!Object.keys(data).length)
    data["text/plain"] = "该富媒体输出暂不支持，请在原始文件中查看。";
  return {
    output_type,
    metadata: {},
    data,
    ...(output_type === "execute_result"
      ? { execution_count: count(o.execution_count) }
      : {}),
  };
}
export function parseBook(b, restore = false) {
  if (b?.nbformat !== 4 || !Array.isArray(b.cells))
    throw Error("请选择 Jupyter 4 格式的 .ipynb 文件");
  const lang =
    b.metadata?.kernelspec?.language || b.metadata?.language_info?.name;
  if (lang && !/^python/i.test(lang)) throw Error("当前仅支持 Python 笔记本");
  const ids = new Set();
  const cells = b.cells.map((c) => {
    if (
      !["markdown", "code", "raw"].includes(c?.cell_type) ||
      !(
        typeof c.source === "string" ||
        (Array.isArray(c.source) &&
          c.source.every((t) => typeof t === "string"))
      ) ||
      (c.outputs !== undefined && !Array.isArray(c.outputs))
    )
      throw Error("笔记本单元格式无效");
    const row = cell(plain(c.source), c.cell_type);
    if (
      typeof c.id === "string" &&
      /^[a-zA-Z0-9_-]{1,64}$/.test(c.id) &&
      !ids.has(c.id)
    )
      row.id = c.id;
    ids.add(row.id);
    if (c.cell_type === "code") {
      row.execution_count = count(c.execution_count);
      row.outputs = (c.outputs || []).map(output).filter(Boolean);
      if (restore) {
        row.stale = !!c.stale;
        row.fold = !!c.fold;
        row.elapsedMs = Number(c.elapsedMs) || 0;
      }
    }
    return row;
  });
  return cells.length ? cells : [cell()];
}
export function encodeBook(book) {
  return JSON.stringify(
    {
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: "Python 3",
          language: "python",
          name: "python3",
        },
        language_info: { name: "python" },
      },
      cells: book.cells.map((c) => ({
        id: c.id,
        metadata: {},
        cell_type: c.cell_type,
        source: c.source,
        ...(c.cell_type === "code"
          ? {
              execution_count: c.execution_count,
              outputs: c.outputs.map(output).filter(Boolean),
            }
          : {}),
      })),
    },
    null,
    2,
  );
}
