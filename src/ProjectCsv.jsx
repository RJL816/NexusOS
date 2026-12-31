import { ChevronRight, CalendarDays, Undo2, X } from "lucide-react";
import { day } from "./model";
import { B } from "./ui";
import { contextFields, runFromCsv } from "./projectCsv.mjs";
import "./projectCsv.css";

export function ProjectCsv({ batch, set, apply, replace }) {
  const columns = contextFields(batch);
  const selected = columns.filter((name) => batch.context.includes(name));
  const first = runFromCsv(batch.data[0], batch, day(), selected);
  return (
    <div className="pref prCsv">
      <div className="prCsvTop">
        <strong>{batch.data.length} 条实验</strong>
        <small>
          {replace ? "指标不同，确认后替换原记录" : "导入后追加到现有记录"}
        </small>
        <div className="flex" />
        <B fn={() => set(null)}>取消</B>
        <B c="primary" fn={apply}>
          导入
        </B>
      </div>
      <div className="prCsvMap">
        {["k", "m", "date"].map((field, n) => (
          <label key={field}>
            {["方法", "指标", "记录日期"][n]}
            <select
              aria-label={["CSV 方法", "CSV 指标", "CSV 记录日期"][n]}
              value={batch[field]}
              onChange={(e) => {
                const name = e.target.value;
                set({
                  ...batch,
                  [field]: name,
                  ...(field !== "date" && batch.date === name
                    ? { date: "" }
                    : {}),
                });
              }}
            >
              {field === "date" && <option value="">使用今天</option>}
              {batch.fields.map((name) => (
                <option
                  key={name}
                  disabled={
                    field === "date" && (batch.k === name || batch.m === name)
                  }
                >
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      {columns.length > 0 && (
        <details className="prCsvContext">
          <summary>
            <ChevronRight size={14} />
            作为实验条件保留{" "}
            <span>
              {selected.length} / {columns.length} 列
            </span>
          </summary>
          <div>
            {columns.map((name) => (
              <label key={name}>
                <input
                  type="checkbox"
                  checked={batch.context.includes(name)}
                  onChange={(e) =>
                    set({
                      ...batch,
                      context: e.target.checked
                        ? [...batch.context, name]
                        : batch.context.filter((f) => f !== name),
                    })
                  }
                />
                <span className="ell" title={name}>
                  {name}
                </span>
              </label>
            ))}
          </div>
        </details>
      )}
      <div className="prCsvSample">
        <span>首条预览</span>
        <strong className="ell">
          {first.name || "未填写"} ·{" "}
          {Number.isFinite(first.value) ? first.value : "指标无效"}
        </strong>
        <span>
          <CalendarDays size={13} />
          {first.date || "请选日期列或使用今天"}
        </span>
        {first.context && (
          <span className="ell" title={first.context}>
            {first.context}
          </span>
        )}
      </div>
    </div>
  );
}

export function RunUndo({ label, undo, clear }) {
  return (
    <div role="status" className="prRunUndo">
      <span className="ell flex">{label}</span>
      <button onClick={undo}>
        <Undo2 size={14} />
        撤销
      </button>
      <button aria-label="关闭实验记录提示" onClick={clear}>
        <X size={14} />
      </button>
    </div>
  );
}
