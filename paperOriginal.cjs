const fs = require("node:fs/promises");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { createHash } = require("node:crypto");
const tracked = new Map();

// Check cheap file stamps instead of copying a large database on every tick.
async function stamp(root, refs) {
  const file = "database/paperinsight.db";
  const paths = [file, file + "-wal", file + "-journal"];
  for (const ref of refs) {
    const relative = tracked.get(ref.key);
    if (!relative) return null;
    paths.push(relative);
  }
  const files = await Promise.all(
    paths.map((f, k) => localFile(root, f, 1024 ** 3, k > 0)),
  );
  return createHash("sha256").update(JSON.stringify(files)).digest("hex");
}

// The standalone app owns both schema migrations and library selection.
// Never launch a second backend against it. Even an SQLite readonly connection
// can write WAL sidecars, so query a disposable copy instead.
async function localFile(root, relative, max, optional = false) {
  const file = path.resolve(root, relative);
  const rel = path.relative(root, file);
  if (!rel || rel.startsWith("..") || path.isAbsolute(rel) || rel.includes(":"))
    throw Error("文献路径不在原库内。");
  try {
    const info = await fs.lstat(file, { bigint: true });
    if (
      !info.isFile() ||
      info.nlink !== 1n ||
      (await fs.realpath(file)) !== file
    )
      throw Error("原库文件指向了其他位置。");
    if (info.size > max) throw Error("原库文件太大，请在独立版打开。");
    return {
      file,
      stamp: [info.ino, info.size, info.mtimeNs, info.ctimeNs].join("-"),
    };
  } catch (e) {
    if (optional && e.code === "ENOENT") return null;
    throw e;
  }
}

async function currentRoot(app) {
  const home = process.env.NEXUS_TEST_DIR
    ? path.join(app.getPath("userData"), "OriginalProfile")
    : app.getPath("home");
  try {
    const cfg = await localFile(
      await fs.realpath(home),
      ".paperinsight/config.json",
      64 * 1024,
    );
    const root = JSON.parse(await fs.readFile(cfg.file, "utf8")).library_path;
    if (
      typeof root === "string" &&
      path.isAbsolute(root) &&
      !/^[\\/]{2}/.test(root)
    )
      return await fs.realpath(root);
  } catch {}
  throw Error(
    "未找到原库。请在独立版 PaperInsight 中打开本地文献库，保存后刷新。",
  );
}

async function snapshot(app, root, read) {
  const dbPath = "database/paperinsight.db";
  const inspect = () =>
    Promise.all(
      [dbPath, dbPath + "-wal", dbPath + "-journal"].map((name, k) =>
        localFile(root, name, 1024 ** 3, k > 0),
      ),
    );
  const before = await inspect();
  const busy = "原库正在写入，请保存后重新同步。";
  if (before[2]) throw Error(busy);
  const temp = await fs.mkdtemp(
    path.join(app.getPath("userData"), "paper-read-"),
  );
  const file = path.join(temp, "snapshot.db");
  try {
    await fs.copyFile(before[0].file, file);
    if (before[1]) await fs.copyFile(before[1].file, file + "-wal");
    if (JSON.stringify(before) !== JSON.stringify(await inspect()))
      throw Error(busy);
    const db = new DatabaseSync(file, { readOnly: true });
    try {
      db.exec("PRAGMA trusted_schema=OFF; PRAGMA query_only=ON;");
      const result = await read(db);
      if (
        root !== (await currentRoot(app)) ||
        JSON.stringify(before) !== JSON.stringify(await inspect())
      )
        throw Error(busy);
      return result;
    } finally {
      db.close();
    }
  } finally {
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 2 });
  }
}

async function original(app, action, data, metadata) {
  const root = await currentRoot(app);
  const columns = "id,title,authors,year,abstract,keywords,created_at";
  function record(row) {
    const paper = metadata({ libraryPath: root }, row);
    return { ...paper, key: "original:" + paper.key, source: "original" };
  }
  try {
    if (action === "paper:write") {
      return require("./paperWrite.cjs").applyEdit(app, root, data, metadata);
    }
    if (action === "paper:watch") {
      if (!Array.isArray(data?.refs) || data.refs.length > 50)
        throw Error("每次最多检查 50 篇。");
      const before = await stamp(root, data.refs);
      if (before && before === data.stamp) return { ok: true, stamp: before };
      const result = await original(
        app,
        "paper:originalSync",
        data.refs,
        metadata,
      );
      return { ...result, stamp: before };
    }
    return await snapshot(app, root, async (db) => {
      if (action === "paper:original") {
        const keyword = String(data?.keyword || "")
          .trim()
          .slice(0, 300);
        const page =
          Number.isSafeInteger(data?.page) && data.page > 0 ? data.page : 1;
        const scope =
          " FROM papers WHERE instr(lower(title||' '||authors||' '||keywords||' '||tags), lower(?))>0";
        const total = db
          .prepare("SELECT count(*) AS total" + scope)
          .get(keyword).total;
        const papers = db
          .prepare(
            "SELECT " +
              columns +
              scope +
              " ORDER BY updated_at DESC,id DESC LIMIT 20 OFFSET ?",
          )
          .all(keyword, (page - 1) * 20)
          .map(record);
        return { ok: true, papers, page, total, name: path.basename(root) };
      }
      const rowQuery = db.prepare(
        "SELECT " + columns + ",folder_path,file_path FROM papers WHERE id=?",
      );
      const lookup = (ref) => {
        if (!Number.isSafeInteger(ref?.id) || ref.id < 1)
          throw Error("无效的文献编号。");
        const row = rowQuery.get(ref.id);
        if (!row || record(row).key !== ref.key)
          throw Error("原库已切换或论文已移除，项目中的副本已保留。");
        const folder = path.normalize(row.folder_path);
        if (
          !folder.startsWith("papers" + path.sep) ||
          path.join(folder, "paper.pdf") !== path.normalize(row.file_path)
        )
          throw Error("原文路径无效，请在独立版中检查论文。");
        return { row, folder };
      };
      if (action === "paper:resolve") {
        const { row } = lookup(data);
        const pdf = await localFile(root, row.file_path, 100 * 1024 ** 2);
        const bytes = await fs.readFile(pdf.file);
        if (!bytes.subarray(0, 1024).includes("%PDF-"))
          throw Error("原文不是有效 PDF。");
        return { ok: true, paper: record(row), bytes };
      }
      const marks = db.prepare(
        "SELECT id,page,text,note,created_at FROM highlights WHERE paper_id=? ORDER BY page,id",
      );
      async function link(ref) {
        const { row, folder } = lookup(ref);
        const note = await localFile(
          root,
          path.join(folder, "notes.md"),
          8 * 1024 ** 2,
          true,
        );
        const notes = note ? await fs.readFile(note.file, "utf8") : "";
        if (tracked.size >= 10000) tracked.delete(tracked.keys().next().value);
        tracked.set(ref.key, path.join(folder, "notes.md"));
        return { ...record(row), notes, highlights: marks.all(row.id) };
      }
      if (action === "paper:originalSync") {
        if (!Array.isArray(data) || data.length > 50)
          throw Error("每次最多同步 50 篇。");
        const papers = [];
        for (const ref of data) {
          try {
            papers.push(await link(ref));
          } catch {
            /* Keep unavailable records intact in the project. */
          }
        }
        return { ok: true, papers };
      }
      return { ok: true, paper: await link(data) };
    });
  } catch (e) {
    if (e.code)
      throw Error("无法读取原库，请检查文件、库版本和磁盘连接，保存后重试。");
    throw e;
  }
}
module.exports = { original };
