// The standalone library stores notes as Markdown and indexes them in SQLite.
// Only live editor changes may reach this point, never a workspace import.
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

function ensureFile(file, optional = false) {
  const s = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!s && optional) return false;
  if (!s?.isFile() || s.nlink !== 1 || fs.realpathSync.native(file) !== file)
    throw Error("原库文件路径不安全，已暂停写入。");
  return true;
}

const toDate = (d) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .replace("T", " ")
    .slice(0, -1) + "000";
function indexNote(db, row, relative, text, at) {
  const prior = db
    .prepare("SELECT content_path FROM notes WHERE paper_id=?")
    .get(row.id);
  if (prior && path.normalize(prior.content_path) !== relative)
    throw Error("原库笔记路径不一致，已暂停写入。");
  const lines = [];
  let length = 0;
  for (const line of text.split(/\r?\n/)) {
    length += line.length + 1;
    if (length > 200) break;
    lines.push(line);
  }
  const summary = lines.join("\n").trim();
  const words =
    text
      .replace(
        /\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60]+\x60|<[^>]+>/g,
        " ",
      )
      .match(/[\u4e00-\u9fff]|[^\s\u4e00-\u9fff#_*>\x60]+/gu)?.length || 0;
  db.prepare(
    "INSERT INTO notes(paper_id,content_path,title,summary,word_count,created_at,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(paper_id) DO UPDATE SET summary=excluded.summary,word_count=excluded.word_count,updated_at=excluded.updated_at",
  ).run(row.id, relative, row.title + " - 笔记", summary, words, at, at);
  db.prepare("UPDATE papers SET has_notes=?,updated_at=? WHERE id=?").run(
    text.trim() ? 1 : 0,
    at,
    row.id,
  );
}
function saveVersion(app, key, field, previous, next) {
  const dir = path.join(app.getPath("userData"), "paper-history");
  fs.mkdirSync(dir, { recursive: true });
  if (fs.realpathSync.native(dir) !== dir)
    throw Error("无法验证原库备份路径。");
  const name = Date.now() + "-" + randomUUID() + ".json";
  fs.writeFileSync(
    path.join(dir, name),
    JSON.stringify({ key, field, previous, next }),
    { flag: "wx", mode: 0o600, flush: true },
  );
}
function applyEdit(app, root, data, metadata) {
  const { key, id, field, base, text } = data || {};
  if (
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof base !== "string" ||
    typeof text !== "string" ||
    Buffer.byteLength(text) > 8 * 1024 ** 2 ||
    Buffer.byteLength(base) > 8 * 1024 ** 2 ||
    text.includes("\0") ||
    !(field === "notes" || (Number.isSafeInteger(field) && field > 0))
  )
    throw Error("笔记格式无效或超过 8 MB。");
  const database = path.join(root, "database", "paperinsight.db");
  ensureFile(database);
  for (const suffix of ["-wal", "-shm", "-journal"])
    ensureFile(database + suffix, true);
  const db = new DatabaseSync(database);
  let restore,
    staged,
    committed = false,
    held;
  try {
    db.exec(
      "PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=180; BEGIN IMMEDIATE;",
    );
    const row = db
      .prepare(
        "SELECT id,title,folder_path,file_path,created_at FROM papers WHERE id=?",
      )
      .get(id);
    if (!row || "original:" + metadata({ libraryPath: root }, row).key !== key)
      throw Error("论文库已切换或论文已移除，未写回。");
    if (
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='trigger' AND tbl_name IN ('papers','notes','highlights')",
        )
        .get()
    )
      throw Error("文献库结构不同，暂停自动写回。");
    const at = toDate(new Date());
    function changed(old) {
      if (old === text) return false;
      if (old !== base) return null;
      saveVersion(app, key, field, old, text);
      return true;
    }
    if (field === "notes") {
      const folder = path.normalize(row.folder_path);
      if (
        !folder.startsWith("papers" + path.sep) ||
        folder.includes(":") ||
        folder.split(path.sep).some((x) => !x || x === "." || x === "..") ||
        path.normalize(row.file_path) !== path.join(folder, "paper.pdf")
      )
        throw Error("原文路径不匹配。");
      const full = path.join(root, folder);
      if (
        fs.realpathSync.native(full) !== full ||
        !fs.statSync(full).isDirectory()
      )
        throw Error("无法验证原文文件夹。");
      const relative = path.join(folder, "notes.md"),
        file = path.join(root, relative);
      const exists = ensureFile(file, true);
      if (exists && fs.statSync(file).size > 8 * 1024 ** 2)
        throw Error("笔记过大，请在独立版编辑。");
      const old = exists ? fs.readFileSync(file, "utf8") : "";
      const change = changed(old);
      if (change === null) return { ok: true, conflict: true, current: old };
      if (change) {
        indexNote(db, row, relative, text, at);
        staged = file + "." + randomUUID() + ".tmp";
        fs.writeFileSync(staged, text, { flag: "wx", flush: true });
        // Acquire the exact prior version and publish with a no-replace link.
        // A concurrent atomic save from PaperInsight wins the race.
        if (exists) {
          // Refuse unsupported drives (e.g. FAT) before touching the original.
          const probe = staged + ".probe";
          fs.linkSync(staged, probe);
          fs.unlinkSync(probe);
          const previous = file + "." + randomUUID() + ".previous";
          fs.renameSync(file, previous);
          held = previous;
          restore = () => {
            if (fs.existsSync(file)) return;
            fs.linkSync(previous, file);
            fs.unlinkSync(previous);
          };
          const acquired = fs.readFileSync(previous, "utf8");
          if (acquired !== old)
            return { ok: true, conflict: true, current: acquired };
        }
        fs.linkSync(staged, file);
        const rollback = restore;
        restore = () => {
          if (
            fs.statSync(file, { bigint: true, throwIfNoEntry: false })?.ino ===
            fs.statSync(staged, { bigint: true }).ino
          )
            fs.unlinkSync(file);
          rollback?.();
        };
      }
    } else {
      const old = db
        .prepare(
          "SELECT note,created_at FROM highlights WHERE paper_id=? AND id=?",
        )
        .get(id, field);
      if (!old || old.created_at !== data.created)
        throw Error("这条高亮已删除或替换，未写回。");
      const change = changed(old.note);
      if (change === null)
        return { ok: true, conflict: true, current: old.note };
      if (change)
        db.prepare(
          "UPDATE highlights SET note=?,updated_at=? WHERE paper_id=? AND id=?",
        ).run(text, at, id, field);
    }
    db.exec("COMMIT");
    committed = true;
    return { ok: true };
  } finally {
    try {
      if (!committed && db.isTransaction) db.exec("ROLLBACK");
    } finally {
      db.close();
      try {
        if (!committed) restore?.();
        if (committed && held) fs.unlinkSync(held);
      } finally {
        if (staged) fs.rmSync(staged, { force: true });
      }
    }
  }
}
module.exports = { applyEdit };
