const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");

let active;
const missing =
  "未找到 XeLaTeX。安装 TeX Live，将其 bin 目录加入系统 PATH 后重启 Nexus OS。";

// Never resolve executables from the document, an upload or the working directory.
async function findEngine() {
  for (const dir of (process.env.PATH || "").split(path.delimiter)) {
    const base = dir.trim().replace(/^"|"$/g, "");
    if (!path.isAbsolute(base) || /^[\\/]{2}/.test(base)) continue;
    const file = path.join(
      base,
      process.platform === "win32" ? "xelatex.exe" : "xelatex",
    );
    if ((await fs.stat(file).catch(() => null))?.isFile()) return file;
  }
  throw Error(missing);
}

function run(job, exe, cwd) {
  if (job.stopped) throw Error(job.stopped);
  // The default XeTeX output driver is used. Do not take compiler flags or file paths from IPC.
  const child = spawn(
    exe,
    [
      "-no-shell-escape",
      "-no-parse-first-line",
      "-halt-on-error",
      "-interaction=nonstopmode",
      "-file-line-error",
      "main.tex",
    ],
    {
      cwd,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: {
        ...process.env,
        openin_any: "p",
        openout_any: "p",
        shell_escape: "f",
        TEXMFOUTPUT: cwd,
        TEXINPUTS: "." + path.delimiter,
        TEXMFHOME: path.join(cwd, "texmf"),
        MIKTEX_ENABLE_INSTALLER: "0",
        max_print_line: "1024",
      },
    },
  );
  job.child = child;
  let log = "";
  function collect(chunk) {
    log = (log + chunk).slice(-50000);
  }
  for (const stream of [child.stdout, child.stderr]) {
    stream.setEncoding("utf8");
    stream.on("data", collect);
  }
  return new Promise((resolve, reject) => {
    child.once("error", () => reject(Error(missing)));
    child.once("close", (status) => {
      job.child = null;
      if (job.stopped) reject(Error(job.stopped));
      else resolve({ status, log });
    });
  });
}

function problem(log) {
  const match = log.match(/(?:^|[\\/])main\.tex:(\d+):\s*([^\r\n]+)/m);
  const line = Number(match?.[1] || log.match(/^l\.(\d+)\s/m)?.[1]) || null;
  const error =
    match?.[2] ||
    log.match(/^!(?:\s+)?(.+)/m)?.[1] ||
    "排版失败，请检查宏包、字体及源码。";
  return { error, line, detail: log.trim().slice(-2200) };
}

async function handle(action, data, app) {
  if (action === "tex:stop") {
    if (active && active.id === data?.id) active.stop("已停止编译");
    return {};
  }
  if (
    action !== "tex:compile" ||
    !data ||
    typeof data.source !== "string" ||
    typeof data.id !== "string" ||
    !data.id ||
    data.id.length > 80
  )
    return { error: "无效的编译请求" };
  if (active) return { error: "已有编译任务，请稍后再试。" };
  if (!data.source.trim() || data.source.length > 1000000)
    return { error: "请提供 100 万字符内的 LaTeX 源码。" };
  const job = (active = {
    id: data.id,
    stop(message) {
      job.stopped = message;
      job.child?.kill();
    },
  });
  const abort = () => job.stop("已停止编译");
  app.once("before-quit", abort);
  const timeout = setTimeout(
    () => job.stop("编译用时超过 60 秒，请检查源码与宏包。"),
    60000,
  );
  let cwd;
  try {
    const exe = await findEngine();
    cwd = await fs.mkdtemp(path.join(app.getPath("userData"), "tex-"));
    await fs.writeFile(path.join(cwd, "main.tex"), data.source, { flag: "wx" });
    // Keep auxiliary files for the second pass only within this request.
    let result = await run(job, exe, cwd);
    if (result.status === 0) result = await run(job, exe, cwd);
    if (result.status !== 0) return problem(result.log);
    const pdf = path.join(cwd, "main.pdf");
    const info = await fs.lstat(pdf).catch(() => null);
    if (!info?.isFile() || info.nlink !== 1 || !info.size)
      return { error: "未生成 PDF，请检查文档正文。" };
    if (info.size > 32 * 1024 * 1024)
      return { error: "PDF 超过 32 MB，请精简稿件后重新编译。" };
    const bytes = await fs.readFile(pdf);
    if (!bytes.subarray(0, 5).equals(Buffer.from("%PDF-")))
      return { error: "编译结果不是有效 PDF。" };
    const warnings = result.log
      .split(/\r?\n/)
      .filter((line) =>
        /Warning:|Overfull \\[hv]box|Missing character:/.test(line),
      )
      .slice(0, 12);
    return { bytes, detail: warnings.join("\n") };
  } catch (e) {
    return { error: job.stopped || e.message };
  } finally {
    app.off("before-quit", abort);
    clearTimeout(timeout);
    if (cwd)
      await fs
        .rm(cwd, { recursive: true, force: true, maxRetries: 3 })
        .catch(() => {});
    active = null;
  }
}
module.exports = { handle };
