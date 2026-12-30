import { useState, useEffect, useRef } from "react";
import {
  ChevronRight,
  CopyPlus,
  Play,
  Square,
  History,
  ExternalLink,
  Boxes,
  Download,
} from "lucide-react";
import {
  S,
  add,
  ask,
  item,
  patch,
  show,
  toast,
  trashed,
  uid,
  windowPatch,
} from "./model";
import { cell } from "./notebookFormat";
import { outputText, numbers, capture, track } from "./runSnapshot";
import { saveAs } from "./storage";
import "./runVersions.css";

const delta = (a, b) => (a > b ? "+" : "") + Number((a - b).toPrecision(8));
const date = (time) =>
  new Date(time).toLocaleString("zh-CN", { hour12: false });
const context = (r) => r.snapshot?.context ?? r.context;
const stepsFor = (r) =>
  r.snapshot?.steps?.length ? r.snapshot.steps : r.code ? [r.code] : [];

function Fingerprint({ file }) {
  return (
    <div className="rvHash">
      <span className="ell">{file.name}</span>
      <span>{file.bytes} B</span>
      {file.sha256 ? (
        <button
          title={"复制 SHA-256 · " + file.sha256}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(file.sha256);
              toast("已复制 SHA-256 指纹");
            } catch {
              toast("无法复制指纹");
            }
          }}
        >
          <span className="ell">{file.sha256}</span>
        </button>
      ) : (
        "无指纹"
      )}
    </div>
  );
}

function compare(a, b) {
  if (!a || !b) return ["缺少历史环境记录"];
  const changes = [];
  if (a.python !== b.python)
    changes.push("Python " + a.python + " → " + b.python);
  if (a.system !== b.system) changes.push(a.system + " → " + b.system);
  const pinned = a.lock?.pins && b.lock?.pins;
  const prior = pinned ? a.lock.pins : a.packages;
  const current = pinned ? b.lock.pins : b.packages;
  for (const name of new Set([
    ...Object.keys(prior),
    ...Object.keys(current),
  ])) {
    const x = prior[name],
      y = current[name];
    if (x !== y)
      changes.push(name + " " + (x || "未加载") + " → " + (y || "未加载"));
  }
  if (a.lock?.unresolved?.length || b.lock?.unresolved?.length)
    changes.push("部分包未能锁定");
  if (JSON.stringify(a.files) !== JSON.stringify(b.files))
    changes.push("数据指纹或读取顺序有变化");
  if (a.limited || b.limited) changes.push("部分数据未能计算指纹");
  if (a.skipped || b.skipped) changes.push("原执行历史不完整");
  return changes;
}

function fork(project, r) {
  const cells = stepsFor(r).map((source) => cell(source));
  if (!cells.length) return;
  cells.unshift(
    cell(
      "## " +
        r.name +
        " · 实验分支\n\n原指标值 " +
        r.value +
        "\n\n" +
        (context(r) || "请在代码中设置参数"),
      "markdown",
    ),
  );
  const id = add("notebook", r.name + " · 实验分支", project.parent, {
    researchId: project.id,
    replayOf: r.id,
    cells,
    position: cells[1].id,
  });
  patch(project.id, { refs: [id, ...(project.refs || [])] });
  show("notebook", id, { projectId: project.id, quickReview: null });
}

function Version({ r, project, index, runs, focus }) {
  const box = useRef(null),
    running = useRef(null);
  const [progress, setProgress] = useState(0);
  const [open, toggle] = useState(false);
  const [error, fail] = useState("");
  const [online, setOnline] = useState(false);
  const [baseId, choose] = useState(r.replayOf || runs[index - 1]?.id || "");
  const base = open && runs.find((x) => x.id === baseId);
  const meta = r.snapshot;
  const lock = meta?.lock;
  const requirements = Object.entries(lock?.pins || {}).map(
    ([n, v]) => n + "==" + v,
  );
  const steps = stepsFor(r);
  const latest = r.verifications?.at(-1);
  const book = item(r.book);
  function stop() {
    const bookId = running.current;
    running.current = null;
    if (bookId) window.desktop("python:stop", { bookId }).catch(() => {});
  }
  useEffect(() => stop, []);
  useEffect(() => {
    if (!focus) return;
    box.current.open = true;
    box.current.scrollIntoView({ block: "start" });
    windowPatch("research", { focusRun: null });
  }, [focus]);
  async function replay(rebuilt = false) {
    if (!window.desktop || running.current) return;
    const python = await window.desktop("python:info");
    if (!python?.available)
      return toast(python?.error || "请配置本地 Python 解释器");
    const bookId = "replay-" + uid();
    if (rebuilt && python.version !== lock.python)
      return fail(
        "请先在实验本切换到 Python " +
          lock.python +
          "，当前为 " +
          python.version +
          "。",
      );
    if (
      !(await ask(
        rebuilt ? "重建环境并复跑？" : "复跑这次实验？",
        null,
        rebuilt
          ? "使用 Python " +
              lock.python +
              " 创建临时 venv。" +
              (requirements.length
                ? online
                  ? "将向 PyPI 提交依赖名和版本并安装二进制包。"
                  : "离线复制本机匹配版本的依赖。"
                : "仅使用标准库。") +
              "随后执行 " +
              steps.length +
              " 段代码，可访问本地文件和网络。请确认依赖和代码可信，复跑后会清理临时环境。"
          : "将在新的 Python " +
              python.version +
              " 进程中依次执行 " +
              steps.length +
              " 段快照代码，可读写文件和访问网络。使用当前环境和数据文件，请先检查全部代码及路径。只运行可信内容。",
      ))
    )
      return;
    if (!box.current || running.current) return;
    running.current = bookId;
    fail("");
    const trace = { current: null };
    try {
      if (rebuilt) {
        setProgress(-1);
        await window.desktop("python:rebuild", { bookId, lock, online });
        if (running.current !== bookId) return;
      }
      let output, result;
      for (const [n, source] of steps.entries()) {
        setProgress(n + 1);
        result = await window.desktop("python:run", {
          bookId,
          code: source,
          track: true,
          rebuilt,
        });
        if (running.current !== bookId) return;
        output = outputText(result.outputs);
        if (result.outputs.some((o) => o.output_type === "error"))
          throw Error("第 " + (n + 1) + " 段执行失败\n" + output.slice(-2000));
        track(trace, source, result);
      }
      const snapshot = capture(trace, {
        outputs: result.outputs,
        source: steps.at(-1),
      });
      const before = numbers(r.output || "").map(Number),
        after = numbers(output).map(Number);
      const pos = before.indexOf(r.value);
      const value =
        pos !== -1 &&
        before.lastIndexOf(r.value) === pos &&
        before.length === after.length
          ? after[pos]
          : null;
      const check = {
        time: Date.now(),
        value,
        output: output.slice(-12000),
        changes: compare(meta, snapshot),
        python: snapshot?.python,
        files: snapshot?.files,
        environment: rebuilt
          ? online && requirements.length
            ? "PyPI 重建"
            : "离线重建"
          : "当前环境",
      };
      const p = item(project.id);
      if (!p || trashed(p) || !p.runs?.some((x) => x.id === r.id)) return;
      patch(p.id, {
        runs: p.runs.map((x) =>
          x.id === r.id
            ? {
                ...x,
                verifications: [...(x.verifications || []).slice(-4), check],
              }
            : x,
        ),
      });
      toast(
        value === null
          ? "复跑完成，请核对输出"
          : "复跑完成 · 指标差值 " + delta(value, r.value),
      );
      box.current?.scrollIntoView({ block: "start" });
    } catch (e) {
      if (running.current === bookId) fail(e.message);
    } finally {
      if (box.current && (!running.current || running.current === bookId))
        setProgress(0);
      if (running.current === bookId) stop();
    }
  }
  return (
    <details
      className="rvCard"
      ref={box}
      onToggle={(e) => toggle(e.currentTarget.open)}
    >
      <summary onClick={() => toggle(!box.current.open)}>
        <ChevronRight size={15} />
        <b className="flex ell">{r.name}</b>
        <span>{steps.length} 段代码</span>
        <span>{r.date}</span>
        <strong>{r.value}</strong>
      </summary>
      {open && (
        <>
          <div className="rvActions">
            {progress ? (
              <button
                onClick={() => {
                  stop();
                  fail("复跑已停止");
                }}
              >
                <Square size={13} />
                停止 ·{" "}
                {progress < 0 ? "正在重建环境…" : progress + "/" + steps.length}
              </button>
            ) : (
              <button
                className="prPrimary"
                disabled={!steps.length}
                onClick={() => replay()}
              >
                <Play size={14} />
                复跑快照
              </button>
            )}
            <button disabled={!steps.length} onClick={() => fork(project, r)}>
              <CopyPlus size={15} />
              从快照新建实验本
            </button>
            {book && !trashed(book) && (
              <button
                onClick={() =>
                  show("notebook", book.id, { projectId: project.id })
                }
              >
                <ExternalLink size={14} />
                查看实验本
              </button>
            )}
          </div>
          {lock ? (
            <div className="rvEnv">
              <div>
                <Boxes size={16} />
                <strong>Python {lock.python}</strong>
                <span>锁定 {requirements.length} 项依赖</span>
                <button
                  disabled={
                    !!progress || !!lock.unresolved?.length || !steps.length
                  }
                  onClick={() => replay(true)}
                >
                  <Play size={13} />
                  重建环境并复跑
                </button>
              </div>
              {lock.unresolved?.length ? (
                <p>未识别 {lock.unresolved.join("、")}，请使用当前环境复跑。</p>
              ) : requirements.length ? (
                <>
                  <div>
                    <select
                      disabled={!!progress}
                      aria-label="环境来源"
                      value={online ? "pypi" : "local"}
                      onChange={(e) => setOnline(e.target.value === "pypi")}
                    >
                      <option value="local">离线 · 从本机复制</option>
                      <option value="pypi">联网 · PyPI 二进制包</option>
                    </select>
                    <button
                      onClick={() =>
                        saveAs(
                          "# Python " +
                            lock.python +
                            "\n" +
                            requirements.join("\n") +
                            "\n",
                          "requirements.txt",
                        )
                      }
                    >
                      <Download size={13} />
                      导出依赖锁
                    </button>
                  </div>
                  <pre>{requirements.join("\n")}</pre>
                  <p>
                    {online
                      ? "仅安装已锁定的 wheel 包，缺少对应版本时停止。"
                      : "按版本复制已安装的 Python 包，系统库与驱动仍使用本机环境。"}
                  </p>
                </>
              ) : (
                <p>未检测到第三方依赖。可在全新的临时 venv 中离线验证。</p>
              )}
            </div>
          ) : (
            meta && (
              <p>此记录没有依赖锁。请在原实验本重新全部运行并记入项目。</p>
            )
          )}
          {error && <pre role="alert">{error}</pre>}
          {latest && (
            <div
              className={
                "rvCheck" +
                (latest.changes.length || latest.value !== r.value
                  ? " changed"
                  : "")
              }
            >
              <strong>
                <History size={15} /> 最近复跑 ·{" "}
                {latest.value === null
                  ? "请核对输出"
                  : latest.value === r.value
                    ? "指标一致"
                    : "指标变化"}
              </strong>
              <p>
                {date(latest.time)}　Python {latest.python}　
                {latest.environment}
              </p>
              {latest.value !== null && (
                <div className="rvNumbers">
                  {r.value} → {latest.value}　差值{" "}
                  {delta(latest.value, r.value)}
                </div>
              )}
              <p>
                {latest.changes.join(" · ") || "已记录的环境和数据指纹一致"}
              </p>
              <p>按原输出中数值的位置比对，请核对指标含义。复跑不计入统计。</p>
              {(latest.value === null ||
                Number(latest.output) !== latest.value) && (
                <pre>{latest.output}</pre>
              )}
              {latest.changes.length > 0 &&
                latest.files?.map((f, j) => <Fingerprint key={j} file={f} />)}
              {r.verifications
                .slice(0, -1)
                .reverse()
                .map((v, j) => (
                  <p key={j}>
                    上次复跑 · {date(v.time)} · {v.value ?? "待核对"}　
                    {v.environment}　{v.changes.join(" · ")}
                  </p>
                ))}
            </div>
          )}
          {runs.length > 1 && (
            <div className="rvCompare">
              <label>
                对照版本{" "}
                <select
                  aria-label="对照版本"
                  value={base?.id || ""}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">选择记录</option>
                  {runs
                    .filter((x) => x !== r)
                    .map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name} · {x.value} ·{" "}
                        {x.recordedAt ? date(x.recordedAt) : x.date}
                      </option>
                    ))}
                </select>
              </label>
              {base && (
                <p>
                  指标差值 {delta(r.value, base.value)}　
                  {JSON.stringify(stepsFor(base)) === JSON.stringify(steps)
                    ? "代码一致"
                    : "代码有变化"}
                  　
                  {context(r) === context(base)
                    ? "条件一致"
                    : "原条件 " + (context(base) || "未填写")}
                  　{compare(base.snapshot, meta).join(" · ")}
                </p>
              )}
            </div>
          )}
          <p>
            原始记录 · {r.recordedAt ? date(r.recordedAt) : r.date} ·{" "}
            {meta?.metric || project.metric} · {context(r) || "未填写实验条件"}
          </p>
          {r.context && r.context !== context(r) && (
            <p>当前备注 · {r.context}</p>
          )}
          {meta ? (
            <>
              <b>
                Python {meta.python} · {meta.system}
              </b>
              <p>
                {Object.entries(meta.packages)
                  .map(([k, v]) => k + " " + v)
                  .join(" · ")}
              </p>
              {meta.files.map((f, j) => (
                <Fingerprint key={j} file={f} />
              ))}
              <p>
                {meta.limited ? "部分指纹不可用。" : ""}
                {meta.files.length
                  ? "数据文件仅记录 SHA-256 指纹，复跑需保留原文件。"
                  : "未捕获支持的数据文件读取。"}{" "}
                实验条件以代码为准。
              </p>
              {meta.skipped > 0 && (
                <p>
                  有 {meta.skipped}{" "}
                  段执行失败或超出历史容量。建议重新启动内核再全部运行。
                </p>
              )}
            </>
          ) : (
            <p>历史记录仅保留当前单元，缺少依赖时请回到原实验本全部运行。</p>
          )}
          {steps.map((source, n) => (
            <pre key={n}>
              <span>In [{n + 1}]</span>
              {"\n"}
              {source}
            </pre>
          ))}
          <b>原始输出</b>
          <pre>{r.output}</pre>
        </>
      )}
    </details>
  );
}

export function RunVersions({ project }) {
  const runs = (project.runs || []).filter((r) => r.book);
  const focus = S.wins.find((w) => w.id === "research")?.focusRun;
  if (!runs.length)
    return (
      <p>
        记录首次实验后，可在此查看执行顺序、数据指纹和环境，或从快照建立分支。
      </p>
    );
  return runs
    .map((r, index) => (
      <Version
        key={r.id}
        r={r}
        index={index}
        project={project}
        runs={runs}
        focus={r.id === focus}
      />
    ))
    .reverse();
}
