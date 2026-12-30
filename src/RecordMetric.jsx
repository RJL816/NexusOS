import { useState } from "react";
import { FlaskConical, X } from "lucide-react";
import { patch, item, day, uid, show, toast, trashed } from "./model";
export function RecordMetric({ project, book, current, output }) {
  const [draft, set] = useState(null);
  function start() {
    const values = [
      ...new Set(
        (
          output
            .slice(-12000)
            .match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[Ee][-+]?\d+)?/g) || []
        ).filter((x) => Number.isFinite(Number(x))),
      ),
    ].slice(-40);
    set({
      values,
      value: values.length === 1 ? values[0] : "",
      method: book.name,
      context: "",
      id: current.id,
      source: current.source,
      output,
      metric: project.metric || "Accuracy",
    });
  }
  function save(e) {
    e.preventDefault();
    const p = item(project.id);
    if (
      !p ||
      trashed(p) ||
      draft.id !== current.id ||
      current.stale ||
      draft.source !== current.source ||
      draft.output !== output ||
      (p.metric || "Accuracy") !== draft.metric
    ) {
      set(null);
      return toast("实验或指标已变化，请重新核对");
    }
    const name = draft.method.trim(),
      value = Number(draft.value);
    if (!name || !draft.value.trim() || !Number.isFinite(value))
      return toast("请填写方法名和有效数值");
    const record = {
      name,
      value,
      date: day(),
      id: uid(),
      book: book.id,
      cell: draft.id,
      code: draft.source,
      output: output.slice(-12000),
      context: draft.context.trim(),
    };
    patch(p.id, {
      runs: [...(p.runs || []), record],
      refs: [...new Set([book.id, ...(p.refs || [])])],
    });
    set(null);
    show("research", p.id, { projectTab: "results" });
    toast("已记录 " + name + " · " + value);
  }
  return (
    <>
      <button
        title="将当前单元的结果记入项目"
        disabled={
          current.stale ||
          !output.trim() ||
          current.outputs?.some((o) => o.output_type === "error")
        }
        onClick={start}
      >
        <FlaskConical size={15} />
        记入项目
      </button>
      {draft && (
        <form
          className="metricEntry"
          onSubmit={save}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Escape") set(null);
          }}
        >
          <div className="line">
            <strong className="flex ell">{project.name}</strong>
            <button type="button" title="取消记录" onClick={() => set(null)}>
              <X size={15} />
            </button>
          </div>
          <pre>{draft.output.slice(-1600)}</pre>
          <label>
            方法名
            <input
              required
              aria-label="实验方法"
              value={draft.method}
              onChange={(e) => set({ ...draft, method: e.target.value })}
            />
          </label>
          <label>
            {draft.metric}
            <input
              type="number"
              required
              step="any"
              placeholder="核对输出，填写指标值"
              aria-label="实验指标值"
              value={draft.value}
              onChange={(e) => set({ ...draft, value: e.target.value })}
            />
          </label>
          {draft.values.length > 1 && (
            <div className="metricChoices">
              {draft.values.map((x) => (
                <button
                  type="button"
                  key={x}
                  onClick={() => set({ ...draft, value: x })}
                >
                  {x}
                </button>
              ))}
            </div>
          )}
          <label>
            实验条件
            <input
              aria-label="实验条件"
              placeholder="随机种子、数据集、参数…"
              value={draft.context}
              onChange={(e) => set({ ...draft, context: e.target.value })}
            />
          </label>
          <button className="btn primary" type="submit">
            保存并对比
          </button>
        </form>
      )}
    </>
  );
}
