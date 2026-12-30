const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

// Only accept plain distribution names and exact versions, never user-supplied
// Python commands, interpreter paths, pip flags, locations or requirement files.
function validate(lock, python) {
  if (
    !lock ||
    lock.python !== python.version ||
    !/^3\.\d+\.\d+$/.test(lock.python)
  )
    throw Error(
      "需要本机 Python " +
        String(lock?.python).slice(0, 30) +
        "，请先在实验本选择相同版本。",
    );
  if (!Array.isArray(lock.unresolved) || lock.unresolved.length)
    throw Error("依赖锁不完整。请检查未识别的包，或使用当前环境复跑。");
  if (
    !lock.pins ||
    typeof lock.pins !== "object" ||
    Array.isArray(lock.pins) ||
    Object.keys(lock.pins).length > 300
  )
    throw Error("无效的依赖锁。");
  for (const [key, version] of Object.entries(lock.pins)) {
    if (
      !/^[a-z0-9][a-z0-9-]{0,149}$/.test(key) ||
      typeof version !== "string" ||
      !/^\d[0-9a-zA-Z.+!_-]{0,100}$/.test(version)
    )
      throw Error("不支持此依赖名称或版本。");
  }
}

function createEnvironments(profile, options, info, cache) {
  const root = path.join(profile, "replay-envs");
  const jobs = new Map();
  function disposeDir(dir) {
    if (
      path.dirname(dir) !== root ||
      !/^env-[A-Za-z0-9]{6}$/.test(path.basename(dir))
    )
      return;
    fs.rm(
      dir,
      { recursive: true, force: true, maxRetries: 6, retryDelay: 350 },
      () => {},
    );
  }
  async function build({ bookId, lock, online }) {
    if (!/^replay-[0-9a-f-]{36}$/.test(bookId) || jobs.has(bookId))
      throw Error("重复的重建任务。");
    if (jobs.size >= 2) throw Error("请先等待其他重建任务完成。");
    const job = {};
    jobs.set(bookId, job);
    try {
      const python = await info();
      if (jobs.get(bookId) !== job) throw Error("已停止");
      if (!python.available) throw Error(python.error);
      validate(lock, python);
      let runtime;
      try {
        runtime = fs.readFileSync(
          path.join(__dirname, "runtime", "rebuild.py"),
          "utf8",
        );
      } catch {
        throw Error("缺少 Python 运行组件 rebuild.py，请重新安装完整版本。");
      }
      fs.mkdirSync(root, { recursive: true });
      if (fs.lstatSync(root).isSymbolicLink()) throw Error("环境路径不可用");
      const dir = fs.mkdtempSync(path.join(root, "env-"));
      job.dir = dir;
      job.base = python.path;
      const cfg = options(python.path, dir, cache);
      cfg.env.PIP_CONFIG_FILE =
        process.platform === "win32" ? "nul" : "/dev/null";
      await new Promise((resolve, reject) => {
        const child = (job.child = spawn(
          python.path,
          ["-I", "-u", "-X", "utf8", "-c", runtime],
          cfg,
        ));
        let output = "",
          timedOut = false;
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        const append = (chunk) => {
          output = (output + chunk).slice(-2000);
        };
        child.stdout.on("data", append);
        child.stderr.on("data", append);
        child.on("error", append);
        child.stdin.on("error", () => {});
        child.stdin.end(
          JSON.stringify({
            pins: lock.pins,
            python: lock.python,
            online: online === true,
          }),
        );
        const timer = setTimeout(() => {
          timedOut = true;
          child.kill();
        }, 300000);
        child.once("close", (status) => {
          clearTimeout(timer);
          job.child = null;
          if (status !== 0 || jobs.get(bookId) !== job)
            reject(
              Error(
                timedOut
                  ? "重建超过 5 分钟，请检查网络和磁盘空间。"
                  : "环境重建失败。" + output.slice(-1100),
              ),
            );
          else resolve();
        });
      });
      job.path = path.join(
        dir,
        process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
      );
      if (!fs.existsSync(job.path)) throw Error("无法创建独立解释器");
      return { ok: true, count: Object.keys(lock.pins).length };
    } catch (e) {
      if (jobs.get(bookId) === job) jobs.delete(bookId);
      if (job.dir) disposeDir(job.dir);
      throw e;
    }
  }
  function take(id) {
    const job = jobs.get(id);
    if (!job?.path) throw Error("重建尚未完成或已取消，请重新开始。");
    jobs.delete(id);
    return job;
  }
  function stop(id) {
    const job = jobs.get(id);
    jobs.delete(id);
    if (job?.child) job.child.kill();
    else if (job?.dir) disposeDir(job.dir);
  }
  return {
    build,
    take,
    stop,
    disposeDir,
    dispose() {
      for (const id of jobs.keys()) stop(id);
    },
  };
}
module.exports = { createEnvironments };
