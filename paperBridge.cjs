const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const { spawn } = require("node:child_process");
const { randomUUID, createHash } = require("node:crypto");
const { setTimeout: delay } = require("node:timers/promises");

const host = "127.0.0.1";
const maxPdf = 100 * 1024 * 1024;
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const offlineMessage = "PaperInsight 服务已关闭，请重新打开。";

function resources(executable) {
  if (
    !executable ||
    !path.isAbsolute(executable) ||
    !/^PaperInsight Desktop\.exe$/i.test(path.basename(executable)) ||
    !fs.existsSync(executable)
  )
    throw new Error(
      "未找到 PaperInsight Desktop，请在「设置 → 数据与应用」选择本机的 PaperInsight Desktop.exe。",
    );
  const base = path.dirname(executable);
  const backend = path.join(base, "resources/backend/backend/backend.exe");
  const frontend = path.join(base, "resources/frontend/dist");
  const html = path.join(frontend, "index.html");
  if (!fs.existsSync(backend) || !fs.existsSync(html))
    throw new Error(
      "PaperInsight 的前后端资源不完整，请重新选择完整安装目录中的主程序。",
    );
  // The legacy build hardcodes port 8000. Never point it at another service.
  const page = fs.readFileSync(html, "utf8");
  if (
    !page.includes("PaperInsight Desktop") ||
    !page.includes("Content-Security-Policy")
  )
    throw new Error(
      "此版本无法嵌入，请选择 PaperInsight Desktop 1.1.2 或更高版本。",
    );
  return { base, backend, frontend };
}

// Reuse the loopback origin so the embedded reader can restore its own page
// positions on restart. Never connect to an existing server on a busy port.
async function freePort(file) {
  let saved;
  try {
    saved = Number(fs.readFileSync(file, "utf8"));
  } catch {}
  function attempt(port) {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.once("error", reject);
      server.listen({ port, host, exclusive: true }, () => {
        const chosen = server.address().port;
        server.close(() => resolve(chosen));
      });
    });
  }
  if (Number.isInteger(saved) && saved > 1024 && saved <= 65535) {
    try {
      return await attempt(saved);
    } catch {}
  }
  return attempt(0);
}

function options(home, files, instance, localOnly) {
  // PaperInsight stores its global config at Path.home()/.paperinsight.
  // Give this instance a private home, including when the desktop app is open.
  const env = {
    HOME: home,
    USERPROFILE: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    PAPERINSIGHT_DEFAULT_LIBRARY: path.join(home, "library"),
    PAPERINSIGHT_INSTALL_DIR: files.base,
    PAPERINSIGHT_INSTANCE_ID: instance,
    PAPERINSIGHT_FRONTEND_DIR: files.frontend,
    PYTHONIOENCODING: "utf-8",
    PYTHON_DOTENV_DISABLED: "1",
  };
  for (const key of ["SystemRoot", "WINDIR", "TMP", "TEMP", "LANG"]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.PATH = [
    path.dirname(files.backend),
    path.join(env.SystemRoot || "C:\\Windows", "System32"),
  ].join(path.delimiter);
  if (localOnly) {
    // No DOI/title lookups or cloud AI requests in isolated test runs.
    env.HTTP_PROXY = env.HTTPS_PROXY = "http://127.0.0.1:1";
    env.NO_PROXY = "localhost,127.0.0.1";
  }
  return {
    cwd: path.dirname(files.backend),
    windowsHide: true,
    stdio: "ignore",
    env,
  };
}

async function request(service, endpoint, timeout = 3500, body) {
  const response = await fetch(service.origin + endpoint, {
    redirect: "error",
    signal: AbortSignal.any([
      service.controller.signal,
      AbortSignal.timeout(timeout),
    ]),
    ...(body ? { method: "POST", body } : {}),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error("PaperInsight 服务暂不可用，请检查本地论文库。");
  }
  const message = await response.json();
  if (endpoint === "/health") return message;
  if (!message.success)
    throw new Error(message.message || "PaperInsight 请求失败。");
  return message.data;
}

function createPaperBridge({ app, findApp, localOnly = false }) {
  let service = null,
    starting = null,
    generation = 0;
  const home = path.join(app.getPath("userData"), "PaperInsight");
  const portFile = path.join(home, "port");
  function stop() {
    generation++;
    starting = null;
    const running = service;
    service = null;
    if (!running) return;
    running.controller.abort();
    if (running.child.exitCode === null && !running.child.killed)
      running.child.kill();
  }
  function active(s) {
    return (
      !!s &&
      service === s &&
      s.child.exitCode === null &&
      !s.child.killed &&
      !s.controller.signal.aborted
    );
  }
  async function verified(s) {
    if (!active(s)) return false;
    const info = await request(s, "/health", 1300);
    return (
      active(s) && info?.status === "ok" && info.instance_id === s.instance
    );
  }
  async function status(s) {
    if (!s?.ready || !(await verified(s))) throw new Error(offlineMessage);
    const lib = await request(s, "/api/library/status");
    if (!active(s)) throw new Error(offlineMessage);
    return {
      ok: true,
      url: s.origin + "/desktop/",
      initialized: !!lib?.initialized,
      count: lib?.paper_count || 0,
      libraryPath: lib?.library_path || path.join(home, "library"),
    };
  }
  async function launch(ticket) {
    const files = resources(findApp("paper"));
    fs.mkdirSync(home, { recursive: true });
    const port = await freePort(portFile);
    if (ticket !== generation) throw new Error(offlineMessage);
    const instance = randomUUID();
    const child = spawn(
      files.backend,
      ["--host", host, "--port", String(port)],
      options(home, files, instance, localOnly || !!process.env.NEXUS_TEST_DIR),
    );
    const s = (service = {
      child,
      instance,
      origin: "http://" + host + ":" + port,
      controller: new AbortController(),
      ready: false,
      imports: new Map(),
    });
    const ended = () => {
      s.controller.abort();
      if (service === s) service = null;
    };
    child.once("error", ended);
    child.once("exit", ended);
    try {
      const deadline = Date.now() + 25000;
      while (active(s) && Date.now() < deadline) {
        if (await verified(s).catch(() => false)) {
          s.ready = true;
          const result = await status(s);
          fs.writeFileSync(portFile, String(port));
          return result;
        }
        await delay(140);
      }
      throw new Error("PaperInsight 启动失败，请确认安装完整并重试。");
    } catch (e) {
      if (service === s) stop();
      throw e;
    }
  }
  function start() {
    if (starting) return starting;
    if (active(service)) return status(service);
    const ticket = generation;
    starting = launch(ticket).finally(() => {
      if (generation === ticket) starting = null;
    });
    return starting;
  }
  function allowsPage(url) {
    if (!service?.ready) return false;
    try {
      const u = new URL(url);
      return (
        u.origin === service.origin &&
        !u.username &&
        !u.password &&
        u.pathname === "/desktop/" &&
        !u.search
      );
    } catch {
      return false;
    }
  }
  function allows(url) {
    if (!service?.ready) return false;
    try {
      const u = new URL(url);
      if (u.protocol === "data:") return true;
      if (u.origin !== service.origin || u.username || u.password) return false;
      return (
        u.protocol === "blob:" ||
        u.pathname.startsWith("/api/") ||
        u.pathname.startsWith("/desktop/")
      );
    } catch {
      return false;
    }
  }
  async function copyPdf(s, lib, bytes, name, key) {
    const directory = path.join(home, "imports");
    const record = path.join(directory, key + ".json");
    fs.mkdirSync(directory, { recursive: true });
    let old;
    try {
      old = JSON.parse(fs.readFileSync(record, "utf8"));
    } catch {}
    const url = lib.url + "#/library";
    // A user may have deleted a record, or changed libraries. Verify both the
    // row identity and creation time before reusing an earlier explicit import.
    if (Number.isSafeInteger(old?.id) && old.id > 0 && old.created_at) {
      const prior = await request(s, "/api/papers/" + old.id + "/status").catch(
        () => null,
      );
      if (prior && prior.created_at === old.created_at && prior.id === old.id)
        return {
          ok: true,
          url,
          id: prior.id,
          paper: metadata(lib, prior),
          title: prior.title,
          reused: true,
        };
    }
    if (!(await verified(s))) throw new Error(offlineMessage);
    const form = new FormData();
    form.set("file", new Blob([bytes], { type: "application/pdf" }), name);
    const paper = await request(s, "/api/papers/import", 90000, form);
    if (!Number.isSafeInteger(paper?.id) || paper.id <= 0)
      throw new Error("无法确认导入，请在 PaperInsight 文献库中检查。");
    fs.writeFileSync(
      record,
      JSON.stringify({ id: paper.id, created_at: paper.created_at }),
    );
    return {
      ok: true,
      url,
      id: paper.id,
      title: paper.title,
      reused: false,
      paper: metadata(lib, paper),
    };
  }
  async function importOne(data) {
    const raw = data?.bytes;
    const name = typeof data?.name === "string" ? data.name.trim() : "";
    if (
      !name ||
      !/\.pdf$/i.test(name) ||
      /[\\/\0\r\n]/.test(name) ||
      !(raw instanceof ArrayBuffer || raw instanceof Uint8Array)
    )
      throw new Error("请选择要导入的 PDF 文件。");
    if (raw.byteLength > maxPdf)
      throw new Error("PaperInsight 仅支持 100 MB 以内的 PDF。");
    const bytes = Buffer.from(raw);
    if (!bytes.subarray(0, 1024).includes("%PDF-"))
      throw new Error("文件缺少 PDF 标识，请检查原文件。");
    const s = service,
      lib = await status(s);
    if (!lib.initialized)
      throw new Error("请先在 PaperInsight 设置中创建或选择论文库。");
    const key = hash(lib.libraryPath + "|" + hash(bytes));
    if (s.imports.has(key)) return s.imports.get(key);
    const pending = copyPdf(s, lib, bytes, name, key).finally(() =>
      s.imports.delete(key),
    );
    s.imports.set(key, pending);
    return pending;
  }
  // Never persist absolute paths or reuse a numeric id across libraries.
  function metadata(lib, paper) {
    const library = hash(lib.libraryPath);
    const { id, title, authors, year, abstract, keywords, created_at } = paper;
    if (!Number.isSafeInteger(id) || id <= 0 || !created_at)
      throw Error("无法识别文献记录");
    return {
      id,
      title: title || "无标题",
      authors,
      year,
      abstract,
      keywords,
      created_at,
      library,
      key: hash(JSON.stringify([library, id, created_at])),
    };
  }
  async function project(action, data) {
    const lib = await start();
    const s = service;
    if (!lib.initialized || !active(s))
      throw Error("请先在 PaperInsight 创建文献库");
    if (action === "paper:list") {
      const params = new URLSearchParams({
        page_size: "20",
        page: String(
          Number.isSafeInteger(data?.page) && data.page > 0 ? data.page : 1,
        ),
        keyword: String(data?.keyword || "")
          .trim()
          .slice(0, 300),
      });
      const rows = await request(s, "/api/papers?" + params, 12000);
      return {
        ok: true,
        papers: rows.papers.map((p) => metadata(lib, p)),
        total: rows.total,
        page: rows.page,
      };
    }
    if (!Number.isSafeInteger(data?.id) || data.id <= 0)
      throw Error("无效的文献编号");
    const endpoint = "/api/papers/" + data.id;
    const row = await request(s, endpoint + "/status");
    const paper = metadata(lib, row);
    if (paper.key !== data.key)
      throw Error("当前文献库与原记录不符，请重新选择文献。");
    if (action === "paper:resolve")
      return { ok: true, url: lib.url + "#/library", paper };
    // The notes endpoint creates an empty file if missing, so only read
    // notes known to exist after an explicit link or refresh.
    const [note, marks] = await Promise.all([
      row.has_notes ? request(s, endpoint + "/notes", 10000) : null,
      request(s, endpoint + "/highlights", 10000),
    ]);
    if (
      !(await verified(s)) ||
      metadata(await status(s), await request(s, endpoint + "/status")).key !==
        paper.key
    )
      throw Error("文献库已更改，请刷新后重试。");
    paper.notes = note?.content || "";
    paper.highlights = marks.items.map(({ page, text, note }) => ({
      page,
      text,
      note,
    }));
    return { ok: true, paper };
  }
  async function handle(action, data) {
    try {
      if (
        action === "paper:original" ||
        action === "paper:originalSync" ||
        action === "paper:watch" ||
        action === "paper:write" ||
        (["paper:resolve", "paper:link"].includes(action) &&
          String(data?.key).startsWith("original:"))
      )
        return await require("./paperOriginal.cjs").original(
          app,
          action,
          data,
          metadata,
        );
      switch (action) {
        case "paper:list":
        case "paper:resolve":
        case "paper:link":
          return await project(action, data);
        case "paper:start":
          return await start();
        case "paper:status":
          return await status(service);
        case "paper:stop":
          stop();
          return { ok: true };
        case "paper:import":
          return await importOne(data);
        default:
          throw new Error("未知的 PaperInsight 操作。");
      }
    } catch (e) {
      return { ok: false, error: e.message || "PaperInsight 服务暂不可用。" };
    }
  }
  return { handle, allows, allowsPage, dispose: stop };
}
module.exports = { createPaperBridge };
