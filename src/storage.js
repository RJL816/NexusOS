import { validLocation } from "./sourceLinks";
import { clearWorkHistory } from "./model";
import { get, set, del, setMany } from "idb-keyval";
import {
  S,
  workspaceSnapshot,
  dropEditsForRestore,
  add,
  ask,
  day,
  toast,
  update,
  openFile,
  names,
  uid,
  item,
} from "./model";
import { encodeBook, parseBook } from "./notebookFormat";
import { validDirectories } from "./videoDirectory";
import { validVideo } from "./videoLinks";
import { address } from "./provider";
export function saveAs(contents, name, type = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    contents instanceof Blob ? contents : new Blob([contents], { type }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const blob = (id) => get("blob:" + id);
export async function download(i) {
  if (i.type === "notebook")
    return saveAs(
      encodeBook(i),
      i.name.replace(/\.ipynb$/i, "") + ".ipynb",
      "application/x-ipynb+json",
    );
  if (i.binary) return saveAs(await blob(i.id), i.name);
  if (i.type === "notes")
    return saveAs(i.text || "", i.name + (/\.\w+$/.test(i.name) ? "" : ".md"));
  if (i.type === "studio") return saveAs(i.code || "", i.name + ".html");
  saveAs(JSON.stringify(i, null, 2), i.name + ".json");
}
export async function ingest(files, parent = "", open = false) {
  let first,
    fail = "",
    imported = 0;
  const incoming = [];
  const stage = (type, name, parent, extra = {}) => {
    const o = { id: uid(), name, parent, type, updated: Date.now(), ...extra };
    incoming.push(o);
    return o.id;
  };
  const paths = new Map();
  for (const f of Array.from(files)) {
    const type = /\.ipynb$/i.test(f.name)
      ? "notebook"
      : /\.(pdf|pptx)$/i.test(f.name)
        ? "paper"
        : /\.(txt|md|json|csv|ts|js|css|html|py|tex|xml|log)$/i.test(f.name)
          ? "notes"
          : "preview";
    let cells;
    if (type === "notebook") {
      try {
        if (f.size > 32 * 1024 * 1024)
          throw Error("笔记本超过 32 MB，请清理输出再导入");
        cells = parseBook(JSON.parse(await f.text()));
      } catch (e) {
        fail =
          f.name +
          " · " +
          (e instanceof SyntaxError ? "无效的笔记本" : e.message);
        continue;
      }
    }
    const binary = type !== "notes" && !cells,
      text = binary || cells ? "" : await f.text();
    const id = uid();
    let dest = parent;
    for (const part of (f.webkitRelativePath || "").split("/").slice(0, -1)) {
      const key = dest + "/" + part;
      if (!paths.has(key)) paths.set(key, stage("folder", part, dest));
      dest = paths.get(key);
    }
    if (binary) await set("blob:" + id, f);
    imported++;
    stage(type, cells ? f.name.replace(/\.ipynb$/i, "") : f.name, dest, {
      id,
      text,
      binary,
      ...(cells ? { cells } : {}),
      ...(/\.pptx$/i.test(f.name) ? { format: "pptx" } : {}),
      size: f.size,
      mime: f.type,
    });
    first ??= id;
  }
  if (first) {
    update({ items: [...incoming, ...S.items] });
    if (open) openFile(first);
    toast("已导入 " + imported + " 个文件");
  }
  if (fail) toast((imported ? "部分文件导入失败 · " : "") + fail);
}
export function pick(fn, accept = "", multi = true, folder = false) {
  const el = document.createElement("input");
  el.type = "file";
  el.multiple = multi;
  el.accept = accept;
  el.webkitdirectory = folder;
  el.onchange = async () => {
    try {
      if (el.files.length) await fn(Array.from(el.files));
    } catch (e) {
      toast(e.message);
    }
  };
  el.click();
}
export async function backup() {
  const JSZip = (await import("jszip")).default,
    z = new JSZip(),
    snapshot = workspaceSnapshot();
  z.file("workspace.json", JSON.stringify(snapshot));
  for (const i of snapshot.items)
    if (i.binary) z.file("data/" + i.id, await blob(i.id));
  saveAs(await z.generateAsync({ type: "blob" }), "Nexus-" + day() + ".zip");
}
export async function restore([file]) {
  const z = await (await import("jszip")).default.loadAsync(file),
    s = JSON.parse(await z.file("workspace.json").async("string"));
  if (
    !s.cfg ||
    typeof s.cfg !== "object" ||
    !["tasks", "items", "bookmarks", "chat"].every((k) =>
      Array.isArray(s[k]),
    ) ||
    !s.items.every(
      (i) => typeof i.name === "string" && typeof i.id === "string",
    )
  )
    throw Error("备份格式错误");
  const m = new Map(s.items.map((i) => [i.id, i]));
  if (m.size !== s.items.length) throw Error("备份包含重复的文件编号");
  const fields = (x, keys) => x && keys.every((k) => typeof x[k] === "string");
  const invalid = () => {
    throw Error("备份数据不完整，已保留原工作区");
  };
  if (
    !s.tasks.every(
      (x) =>
        fields(x, ["id", "name", "date"]) &&
        typeof x.done === "boolean" &&
        (x.source === undefined || validLocation(x.source)),
    ) ||
    !s.bookmarks.every((x) => fields(x, ["url", "title"])) ||
    !s.chat.every((x) => fields(x, ["role", "content"]))
  )
    invalid();
  if (s.cfg?.lessonSets !== undefined && !validDirectories(s.cfg.lessonSets))
    invalid();
  if (s.cards === undefined) s.cards = [];
  if (
    !Array.isArray(s.cards) ||
    !s.cards.every(
      (c) =>
        fields(c, ["id", "question", "answer", "due", "sourceId"]) &&
        Number.isInteger(c.stage) &&
        c.stage >= 0 &&
        c.stage <= 5,
    )
  )
    invalid();
  for (const i of s.items) {
    if (i.type === "lecture" && !validVideo(i)) invalid();
    if (i.type === "notebook") {
      i.cells = parseBook({ nbformat: 4, cells: i.cells }, true);
    }
    if (
      !fields(i, ["parent"]) ||
      (i.parent && m.get(i.parent)?.type !== "folder") ||
      (i.type === "notes" && typeof i.text !== "string") ||
      (["paper", "preview"].includes(i.type) && !i.binary) ||
      (i.binary && (!z.file("data/" + i.id) || typeof i.mime !== "string")) ||
      (i.nodes !== undefined &&
        (!Array.isArray(i.nodes) ||
          !i.nodes.every(
            (n) =>
              fields(n, ["id", "text"]) &&
              Number.isFinite(n.x) &&
              Number.isFinite(n.y),
          ))) ||
      (i.runs !== undefined &&
        (!Array.isArray(i.runs) ||
          !i.runs.every(
            (r) => fields(r, ["id", "name"]) && Number.isFinite(r.value),
          ))) ||
      (i.edges !== undefined &&
        (!Array.isArray(i.edges) ||
          !i.edges.every((e) => Array.isArray(e) && e.length === 2))) ||
      (i.refs !== undefined &&
        (!Array.isArray(i.refs) ||
          !i.refs.every((id) => typeof id === "string"))) ||
      [i.refLocations, i.sourceLinks].some(
        (values) =>
          values !== undefined &&
          (!Array.isArray(values) || !values.every(validLocation)),
      ) ||
      i.nodes?.some(
        (n) =>
          n.sourceLocation !== undefined && !validLocation(n.sourceLocation),
      ) ||
      (i.history !== undefined && !Array.isArray(i.history)) ||
      ["text", "code", "conclusion"].some(
        (k) => i[k] !== undefined && typeof i[k] !== "string",
      )
    )
      invalid();
    let p = i,
      n = 0;
    while (p) {
      if (++n > m.size || !p.id || !Object.hasOwn(names, p.type))
        throw Error("无效的资料结构");
      p = m.get(p.parent);
    }
  }
  if (
    !(await ask(
      "恢复工作区？",
      null,
      "当前工作区将被替换。请确认已备份，并且来源可信。",
    ))
  )
    return;
  const payload = Object.fromEntries(
    ["items", "cfg", "tasks", "bookmarks", "chat", "cards"].map((k) => [
      k,
      s[k],
    ]),
  );
  const entries = [
    ["workspace", payload],
    ["workspace:edits", null],
  ];
  for (const i of s.items)
    if (i.binary)
      entries.push([
        "blob:" + i.id,
        await z.file("data/" + i.id).async("blob"),
      ]);
  delete s.cfg.key;
  delete s.cfg.apiKey;
  try {
    address(s.cfg.endpoint);
  } catch {
    s.cfg.endpoint = "http://localhost:11434/v1";
  }
  s.cfg.embed = false;
  const resume = dropEditsForRestore();
  try {
    await setMany(entries);
  } catch (error) {
    resume();
    throw error;
  }
  clearWorkHistory();
  try {
    localStorage.removeItem("nexus:assistant-drafts:1");
  } catch {}
  if (window.desktop) await window.desktop("refresh");
  else location.reload();
}
