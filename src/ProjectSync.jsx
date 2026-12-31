import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  FilePenLine,
  Presentation,
  RefreshCcw,
  X,
} from "lucide-react";
import { item, patch, toast, trashed, uid, windowPatch } from "./model";
import { snapshot } from "./Versions";
import { draftUpdate, deckUpdate } from "./projectReports.mjs";
import "./projectSync.css";

const fields = ["manuscript", "meetingSlides"];
const labels = ["论文草稿", "组会汇报"];
const icons = [FilePenLine, Presentation];

function available(status) {
  return status === "changed" || status === "insert";
}
function summary(status, k) {
  if (status === "invalid") return "无法识别格式，已保留原稿";
  if (status === "live") return "已跟随项目数据";
  if (status === "same") return "已是最新数据";
  if (status === "insert")
    return k ? "新增实验图页，保留已有页面" : "未找到标准表，将另插入实验表";
  return k ? "更新实验图，保留手写页和批注" : "替换标准结果表，保留其他文字";
}
function ResultSheet({ project, rows, plans, source, close }) {
  const ref = useRef(null);
  const [view, preview] = useState(() =>
    source >= 0
      ? source
      : Math.max(
          0,
          plans.findIndex((p) => available(p.status)),
        ),
  );
  const [marked, mark] = useState(() =>
    plans.map((p, k) =>
      source >= 0
        ? k === source && available(p.status)
        : p.status === "changed",
    ),
  );
  const plan = plans[view];
  const selected = marked.map((v, k) => v && available(plans[k].status));
  const previous = new Map((plan.previous || []).map((r) => [r.name, r]));
  const current = new Set(rows.map((r) => r.name));
  const removed = (plan.previous || []).filter((r) => !current.has(r.name));
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  function commit() {
    const live = item(project.id);
    if (!live || trashed(live)) return close();
    if (
      live.runs !== project.runs ||
      live.metric !== project.metric ||
      live.low !== project.low ||
      live.base !== project.base ||
      fields.some((f) => live[f] !== project[f])
    ) {
      close();
      return toast("项目内容已变更，请重新核对");
    }
    const changes = {};
    let versions = live.versions;
    const written = [];
    fields.forEach((field, k) => {
      if (!selected[k]) return;
      versions = snapshot(
        { ...live, versions },
        field,
        live[field],
        "更新实验结果前",
      );
      changes[field] = plans[k].next;
      written.push(labels[k]);
    });
    if (!written.length) return;
    patch(live.id, { ...changes, versions });
    close();
    toast("已更新" + written.join("和") + "，原内容已保留在版本中");
  }
  function open(k) {
    const tab = k ? "meeting" : "writing";
    close();
    if (source === k) return;
    const target = k
      ? project.meetingSlides?.findIndex((s) => s.rows)
      : project.manuscript?.indexOf(
          "| 方法 | 次数 | 均值 ± 样本标准差 | 差值 |",
        );
    windowPatch("research", {
      projectTab: tab,
      destination:
        target >= 0
          ? {
              tab,
              stamp: uid(),
              ...(k
                ? { pos: target }
                : { key: "manuscript", offset: target, length: 0 }),
            }
          : null,
    });
  }
  return (
    <dialog
      className="prSyncSheet"
      aria-label="更新实验结果"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.nativeEvent.isComposing) {
          e.preventDefault();
          close();
        }
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) close();
      }}
    >
      <section>
        <div className="prSyncHeader">
          <div>
            <h2>更新实验结果</h2>
            <p>
              {project.name} · {project.metric || "Accuracy"} ·{" "}
              {project.runs.length} 次实验
            </p>
          </div>
          <button title="关闭" aria-label="关闭" onClick={close}>
            <X size={16} />
          </button>
        </div>
        <div className="prSyncTargets">
          {plans.map(({ status }, k) => {
            const Icon = icons[k];
            return (
              <div key={fields[k]} data-selected={view === k || undefined}>
                <input
                  type="checkbox"
                  aria-label={"同步到" + labels[k]}
                  checked={selected[k]}
                  disabled={!available(status)}
                  onChange={(e) => {
                    mark(
                      marked.map((v, j) => (k === j ? e.target.checked : v)),
                    );
                    preview(k);
                  }}
                />
                <button
                  className="prSyncPreview"
                  aria-pressed={view === k}
                  aria-label={"对照" + labels[k]}
                  onClick={() => preview(k)}
                >
                  <strong>
                    <Icon size={15} />
                    {labels[k]}
                  </strong>
                  <span>{summary(status, k)}</span>
                </button>
                {source !== k && status !== "invalid" && (
                  <button
                    title={"打开" + labels[k]}
                    aria-label={"打开" + labels[k]}
                    onClick={() => open(k)}
                  >
                    <ArrowUpRight size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <div className="prSyncTable">
          <table>
            <thead>
              <tr>
                <th>方法</th>
                <th>{labels[view]}当前值</th>
                <th>最新均值 ± 标准差</th>
                <th>相对基线</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const old =
                  available(plan.status) || plan.status === "invalid"
                    ? previous.get(r.name)
                    : r;
                const changed =
                  !old ||
                  r.stats !== old.stats ||
                  r.deltaText !== old.deltaText ||
                  r.n !== old.n;
                return (
                  <tr key={r.name}>
                    <td>
                      {r.name}
                      <small>
                        n = {old && old.n !== r.n ? old.n + " → " : ""}
                        {r.n}
                      </small>
                    </td>
                    <td>{old?.stats || "—"}</td>
                    <td className={changed ? "prSyncUpdated" : ""}>
                      {r.stats}
                    </td>
                    <td>{r.deltaText}</td>
                  </tr>
                );
              })}
              {removed.map((r) => (
                <tr key={r.name} className="prSyncRemoved">
                  <td>{r.name}</td>
                  <td>{r.stats}</td>
                  <td>已移除</td>
                  <td>—</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <footer>
          <small>
            {selected.some(Boolean)
              ? "更新前自动保存版本。请另行核对手写结论。"
              : plans.some((p) => available(p.status))
                ? "勾选要更新的稿件。"
                : plans.some((p) => p.status === "invalid")
                  ? "无法识别的稿件不会被修改。"
                  : "论文和组会数据已是最新。"}
          </small>
          <button onClick={close}>取消</button>
          <button
            className="prSyncApply"
            disabled={!selected.some(Boolean)}
            onClick={commit}
          >
            <Check size={15} />
            确认更新
          </button>
        </footer>
      </section>
    </dialog>
  );
}
export function ProjectSync({ project, rows, source = -1 }) {
  const [open, toggle] = useState(false);
  const plans = useMemo(
    () => [
      source === 1 && !open ? null : draftUpdate(project, rows),
      source === 0 && !open ? null : deckUpdate(project, rows),
    ],
    [
      rows,
      project.manuscript,
      project.meetingSlides,
      project.metric,
      project.low,
      project.base,
      source,
      open,
    ],
  );
  if (!rows.length || (source >= 0 && !available(plans[source]?.status)))
    return null;
  const pending = plans.some((plan) => plan?.status === "changed");
  const label =
    source < 0
      ? "同步到论文和组会"
      : (pending ? "更新" : "插入") + (source ? "实验图" : "实验表");
  return (
    <>
      <button
        type="button"
        className={"prSync" + (pending ? " pending" : "")}
        aria-label={label}
        title={
          pending
            ? "实验数据有变化，核对差异并保留手写内容"
            : "核对项目实验数据和论文、组会图表"
        }
        onClick={() => toggle(true)}
      >
        <RefreshCcw size={14} />
        {label}
      </button>
      {open && (
        <ResultSheet
          project={project}
          rows={rows}
          source={source}
          plans={plans}
          close={() => toggle(false)}
        />
      )}
    </>
  );
}
