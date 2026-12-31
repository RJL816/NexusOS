import { useEffect, useRef } from "react";
import {
  X,
  Check,
  SquareTerminal,
  Power,
  LoaderCircle,
  ArrowUpRight,
} from "lucide-react";
import {
  S,
  ask,
  active,
  item,
  overlay,
  openFile,
  openProjectFile,
  isProjectFile,
  toast,
  trashed,
  show,
  ui,
} from "./model";
import {
  sessionFor,
  maxSessions,
  releaseSession,
  usePythonSessions,
} from "./pythonSessions";
import "./pythonSessions.css";

export function PythonStatus({ compact = false }) {
  const sessions = usePythonSessions();
  const busy = sessions.filter((r) => r.running).length;
  if (!sessions.length) return null;
  return (
    <button
      className={"pythonStatus line" + (busy ? " busy" : "")}
      title="切换或结束 Python 内核"
      aria-label="Python 内核"
      aria-expanded={S.overlay === "kernels"}
      aria-haspopup="dialog"
      onClick={() => overlay("kernels")}
    >
      <SquareTerminal size={16} />
      <span>
        {compact ? "内核 " : ""}
        {sessions.length}
      </span>
      {busy > 0 && <i />}
    </button>
  );
}
export function SessionList() {
  const entries = usePythonSessions(),
    back = useRef();
  const win = S.wins.find((w) => w.id === "notebook");
  useEffect(() => {
    if (!entries.length) {
      ui({ overlay: "" });
      return;
    }
    back.current?.focus({ preventScroll: true });
  }, []);
  const goto = (r) => {
    if (!item(r.id) || trashed(item(r.id))) return toast("笔记本已移除");
    if (win?.file === r.id && !win.quickReview) return show("notebook");
    if (isProjectFile(item(r.projectId), r.id))
      return openProjectFile(r.projectId, r.id);
    openFile(r.id);
  };
  async function stop(r) {
    const record = sessionFor(r.id),
      generation = r.generation;
    const yes = await ask(
      "结束「" + item(r.id)?.name + "」的内核？",
      null,
      (r.running ? "正在执行的代码会停止。" : "") +
        "变量会被清空，已经保存的代码和输出保留。",
    );
    if (!yes) return ui({ overlay: "kernels" });
    if (record !== sessionFor(r.id) || generation !== record?.generation)
      return;
    releaseSession(r.id);
    toast("内核已结束");
  }
  return (
    <section
      className="kernelMenu surface"
      role="dialog"
      aria-label="切换 Python 内核"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="line">
        <strong className="flex">Python 内核</strong>
        <small>
          {entries.length} / {maxSessions}
        </small>
        <button aria-label="收起内核列表" onClick={() => ui({ overlay: "" })}>
          <X size={15} />
        </button>
      </div>
      {entries.map((r, j) => {
        const file = item(r.id);
        if (!file || trashed(file)) return null;
        const isCurrent =
          active() === "notebook" && win.file === r.id && !win.quickReview;
        const parent = item(file.parent);
        const project = item(r.projectId);
        const place = isProjectFile(project, r.id)
          ? project.name
          : parent?.name;
        const status = r.running ? "运行中" : r.loaded ? "空闲" : "准备中";
        return (
          <div className="kernelRow line" key={r.id}>
            <button
              className="flex line"
              ref={j === 0 ? back : null}
              aria-current={isCurrent ? "true" : undefined}
              onClick={() => goto(r)}
            >
              {r.running ? (
                <LoaderCircle className="kernelSpin" size={17} />
              ) : (
                <i />
              )}
              <span className="flex">
                <b className="ell">{file.name}</b>
                <small className="ell">
                  {status}
                  {place ? " · " + place : ""}
                </small>
              </span>
              {isCurrent ? <Check size={16} /> : <ArrowUpRight size={15} />}
            </button>
            <button title={"结束内核 · " + file.name} onClick={() => stop(r)}>
              <Power size={15} />
            </button>
          </div>
        );
      })}
      <p>切换笔记本会保留各自的变量。关闭当前笔记本窗口会结束它的内核。</p>
    </section>
  );
}
