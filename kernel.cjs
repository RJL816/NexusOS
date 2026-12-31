const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createEnvironments } = require("./environments.cjs");

const windows = process.platform === "win32";

const launchArgs = ["-I", "-u", "-X", "utf8"];
const maxPacket = 12 * 1024 * 1024;
const cellTimeout = 90_000;
const dataExtensions = ["csv", "tsv", "xlsx", "json"];

// Never inherit API tokens, Electron launch flags, PYTHONPATH or arbitrary PATH entries.
// Notebook code still has the local user's normal filesystem and network permissions.
function pythonOptions(executable, cwd, cache) {
  const root = path.dirname(executable);
  const env = { MPLBACKEND: "Agg", MPLCONFIGDIR: cache };
  for (const key of [
    "SystemRoot",
    "WINDIR",
    "USERPROFILE",
    "HOME",
    "LOCALAPPDATA",
    "APPDATA",
    "TMPDIR",
    "TEMP",
    "TMP",
    "LANG",
  ]) {
    if (process.env[key]) env[key] = process.env[key];
  }
  env.PATH = windows
    ? [
        root,
        ...[
          "Library/bin",
          "Library/mingw-w64/bin",
          "Library/usr/bin",
          "Scripts",
        ].map((dir) => path.join(root, dir)),
        path.join(env.SystemRoot, "System32"),
        env.SystemRoot,
      ].join(path.delimiter)
    : [root, "/usr/bin", "/bin"].join(path.delimiter);
  return { env, cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] };
}

function isPython(file) {
  return (
    typeof file === "string" &&
    path.isAbsolute(file) &&
    (windows
      ? /^python(?:\d+(?:\.\d+)?)?\.exe$/i
      : /^python(?:\d+(?:\.\d+)?)?$/
    ).test(path.basename(file))
  );
}

function candidates() {
  const dirs = (process.env.PATH || "").split(path.delimiter);
  for (const home of [os.homedir(), process.env.ProgramData].filter(Boolean)) {
    for (const dist of ["anaconda3", "miniconda3"])
      dirs.push(path.join(home, dist));
  }
  if (windows && process.env.LOCALAPPDATA) {
    const base = path.join(process.env.LOCALAPPDATA, "Programs", "Python");
    try {
      for (const item of fs.readdirSync(base).sort().reverse())
        dirs.push(path.join(base, item));
    } catch {
      /* Optional location. */
    }
  }
  const paths = new Set();
  for (const dir of dirs) {
    if (!path.isAbsolute(dir) || /^\\\\|[\\/]WindowsApps[\\/]*$/i.test(dir))
      continue;
    for (const name of windows ? ["python.exe"] : ["python3", "python"]) {
      const file = path.join(dir, name);
      if (fs.existsSync(file)) paths.add(file);
    }
  }
  return paths;
}

function createKernel({ app, dialog, win }) {
  const profile = app.getPath("userData");
  const preferences = path.join(profile, "python.json");
  const cache = path.join(profile, "matplotlib");
  const sessions = new Map();
  const probes = new Set();
  const environments = createEnvironments(profile, pythonOptions, info, cache);
  let generation = 0;
  let discovery;

  function probe(file) {
    const missing = (error) => ({
      available: false,
      path: file,
      version: "",
      error,
    });
    if (!isPython(file) || !fs.existsSync(file))
      return Promise.resolve(missing("请重新选择 Python 解释器。"));
    return new Promise((resolve) => {
      const child = spawn(
        file,
        [
          ...launchArgs,
          "-S",
          "-c",
          "import sys; print('%d.%d.%d' % sys.version_info[:3])",
        ],
        pythonOptions(file, profile, cache),
      );
      probes.add(child);
      const timer = setTimeout(() => child.kill(), 6000);
      let version = "";
      child.stdin.end();
      child.stdout.on("data", (chunk) => {
        version = (version + chunk).slice(0, 64);
      });
      child.stderr.resume();
      child.once("error", () =>
        resolve(missing("无法启动 Python，请检查解释器路径。")),
      );
      child.once("close", (status) => {
        probes.delete(child);
        clearTimeout(timer);
        version = version.trim();
        if (status !== 0 || !/^3\.\d+\.\d+$/.test(version))
          return resolve(missing("此程序无法作为 Python 3 解释器启动。"));
        if (Number(version.split(".")[1]) < 9)
          return resolve(missing("需要 Python 3.9 或更高版本。"));
        resolve({ available: true, path: file, version });
      });
    });
  }

  async function discover() {
    const requestGeneration = generation;
    let saved;
    try {
      saved = JSON.parse(fs.readFileSync(preferences, "utf8")).path;
    } catch {
      /* Auto-detect on first use. */
    }
    if (isPython(saved)) return probe(saved);
    for (const file of candidates()) {
      if (generation !== requestGeneration) break;
      const info = await probe(file);
      if (info.available) return info;
    }
    return {
      available: false,
      path: "",
      version: "",
      error: "未找到 Python 3.9+，请手动选择本机解释器。",
    };
  }

  function info() {
    discovery ??= discover();
    return discovery;
  }

  function stop(session, reason = "运行已停止，变量已清空。") {
    if (sessions.get(session.id) !== session) return;
    sessions.delete(session.id);
    if (session.pending) {
      clearTimeout(session.pending.timer);
      session.pending.reject(new Error(reason));
      session.pending = null;
    }
    session.child?.kill();
  }

  function stopAll() {
    environments.dispose();
    for (const session of sessions.values()) stop(session);
  }

  async function choose() {
    const requestGeneration = generation;
    const selection = await dialog.showOpenDialog(win, {
      title: "选择本机 Python 解释器",
      properties: ["openFile"],
      ...(windows
        ? { filters: [{ name: "Python 解释器", extensions: ["exe"] }] }
        : {}),
    });
    if (generation !== requestGeneration) throw new Error("窗口已关闭。");
    if (selection.canceled || !selection.filePaths.length) return info();
    const previous = await info();
    if (generation !== requestGeneration) throw new Error("窗口已关闭。");
    const selected = await probe(selection.filePaths[0]);
    if (!selected.available) throw new Error(selected.error);
    if (generation !== requestGeneration) throw new Error("窗口已关闭。");
    fs.writeFileSync(preferences, JSON.stringify({ path: selected.path }), {
      mode: 0o600,
    });
    if (previous.path !== selected.path) stopAll();
    discovery = Promise.resolve(selected);
    return selected;
  }

  async function dataFile() {
    const requestGeneration = generation;
    const selection = await dialog.showOpenDialog(win, {
      title: "选择本机数据文件",
      properties: ["openFile"],
      filters: [{ name: "数据文件", extensions: dataExtensions }],
    });
    if (generation !== requestGeneration || selection.canceled) return null;
    const file = selection.filePaths[0];
    if (!file) return null;
    if (
      !path.isAbsolute(file) ||
      !dataExtensions.includes(path.extname(file).slice(1).toLowerCase())
    ) {
      throw new Error("请选择 CSV、TSV、XLSX 或 JSON 文件。");
    }
    return { path: file };
  }

  function start(session, executable) {
    let runtime;
    try {
      runtime = fs.readFileSync(
        path.join(__dirname, "runtime", "kernel.py"),
        "utf8",
      );
    } catch {
      throw Error("缺少 Python 运行组件 kernel.py，请重新安装完整版本。");
    }
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-python-"));
    const options = pythonOptions(executable, cwd, cache);
    if (session.environment) {
      options.env.VIRTUAL_ENV = session.environment.dir;
      // Conda and some Windows wheel builds rely on native runtime DLLs.
      if (windows)
        options.env.PATH +=
          path.delimiter +
          path.join(path.dirname(session.environment.base), "Library", "bin");
    }
    // Reading the runner in Electron keeps this compatible with app.asar.
    const child = spawn(executable, [...launchArgs, "-c", runtime], options);
    session.child = child;
    const failed = () => {
      if (sessions.get(session.id) !== session) return;
      const idle = !session.pending;
      stop(session, "Python 内核已退出，再次运行将启动新内核。");
      if (idle && win?.webContents && !win.webContents.isDestroyed())
        win.webContents.send("python-exit", session.id);
    };
    child.once("error", failed);
    child.once("exit", failed);
    child.once("close", () => {
      if (session.environment) environments.disposeDir(session.environment.dir);
      // Leave user-created files intact. Only remove the generated directory if empty.
      try {
        fs.rmdirSync(cwd);
      } catch {
        /* The notebook may have written files. */
      }
    });
    child.stdin.on("error", failed);
    child.stderr.resume();
    child.stdout.setEncoding("utf8");
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      if (sessions.get(session.id) !== session) return;
      buffer += chunk;
      if (buffer.length > maxPacket)
        return stop(session, "输出超过上限，内核已停止。请缩小输出后重试。");
      const end = buffer.indexOf("\n");
      if (end < 0) return;
      try {
        const result = JSON.parse(buffer.slice(0, end));
        buffer = buffer.slice(end + 1);
        const pending = session.pending;
        if (
          !pending ||
          !Array.isArray(result.outputs) ||
          !Number.isInteger(result.count)
        )
          throw new Error();
        clearTimeout(pending.timer);
        session.pending = null;
        pending.resolve({
          count: result.count,
          outputs: result.outputs,
          ...(result.provenance && { provenance: result.provenance }),
          elapsedMs: Date.now() - pending.started,
        });
      } catch {
        stop(session, "内核返回了无效数据，请重新运行。");
      }
    });
  }

  async function run(id, code, track, rebuilt) {
    if (typeof id !== "string" || !id || id.length > 256)
      throw new Error("无效的笔记本编号。");
    if (typeof code !== "string" || code.length > 512_000)
      throw new Error("请将代码拆分为多个单元格。");
    let session = sessions.get(id);
    if (session && !!session.environment !== rebuilt)
      throw Error("解释器已变化，请重新开始。");
    if (session?.pending) throw new Error("请等待当前单元格运行完成。");
    if (!session) {
      if (sessions.size >= 6)
        throw new Error("已有 6 个内核，请先关闭一个笔记本。");
      session = { id, environment: rebuilt ? environments.take(id) : null };
      sessions.set(id, session);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => stop(session, "运行超过 90 秒，已停止内核并清空变量。"),
        cellTimeout,
      );
      session.pending = { resolve, reject, timer, started: Date.now() };
      info()
        .then((python) => {
          if (sessions.get(id) !== session) return;
          if (!python.available) throw new Error(python.error);
          if (!session.child)
            start(session, session.environment?.path || python.path);
          session.child.stdin.write(
            JSON.stringify({ code, track: track === true }) + "\n",
          );
        })
        .catch((err) => stop(session, err.message));
    });
  }

  async function handle(action, data = {}) {
    switch (action) {
      case "python:info":
        return info();
      case "python:choose":
        return choose();
      case "python:dataFile":
        return dataFile();
      case "python:run":
        return run(data.bookId, data.code, data.track, data.rebuilt === true);
      case "python:rebuild":
        return environments.build(data);
      case "python:stop":
      case "python:reset":
      case "python:close": {
        environments.stop(data.bookId);
        const session = sessions.get(data.bookId);
        if (session) stop(session);
        return { ok: true };
      }
      default:
        throw new Error("未知的 Python 内核操作。");
    }
  }

  function dispose() {
    generation++;
    discovery = null;
    stopAll();
    for (const child of probes) child.kill();
  }
  return { handle, dispose };
}

module.exports = { createKernel };
