import { useState } from "react";
import {
  CalendarDays,
  CalendarPlus,
  CalendarCheck2,
  BookOpen,
  Quote,
  SquareTerminal,
  ChartNoAxesCombined,
  ChevronRight,
  ChevronDown,
  Plus,
  Check,
  Pencil,
  X,
  Trash2,
  Network,
  ArrowUpRight,
  FilePlus2,
} from "lucide-react";
import {
  S,
  uid,
  item,
  trashed,
  day,
  show,
  patch,
  openFile,
  ask,
  planStep,
  scheduleStep,
  scheduledStep,
  completeStep,
  removeStep,
} from "./model";
import { FIcon } from "./ui";
import "./projectHome.css";

function Step({ project, step, forget }) {
  const entry = scheduledStep(project, step);
  const today = day();
  const scheduled = entry?.date === today;
  const [open, setOpen] = useState(false);
  const label = scheduled ? "已安排今天" : entry?.date || "加入今日";
  const edit = async () => {
    const name = await ask("编辑项目任务", step.name);
    if (name?.trim()) planStep(project, step, { name: name.trim() });
  };
  return (
    <li data-spot={step.id} className={step.done ? "done" : ""}>
      <div className="phTask">
        <button
          className="phDone"
          aria-label={step.done ? "标记未完成" : "标记完成"}
          aria-pressed={!!step.done}
          onClick={() => completeStep(project, step)}
        >
          {step.done && <Check size={13} strokeWidth={3} />}
        </button>
        <span onDoubleClick={edit}>{step.name}</span>
        {(!step.done || entry) && (
          <div
            className={
              "phWhen" +
              (entry ? " planned" : "") +
              (entry && entry.date < today && !step.done ? " late" : "")
            }
          >
            <button
              title={entry ? "在日程中查看" : "同时添加到今天的日程"}
              onClick={() =>
                entry
                  ? show("tasks", "", { date: entry.date })
                  : scheduleStep(project, step)
              }
            >
              {entry ? (
                <CalendarCheck2 size={14} />
              ) : (
                <CalendarPlus size={14} />
              )}
              {label}
            </button>
            <button
              aria-label="更改待办日期"
              aria-expanded={open}
              onClick={() => setOpen(!open)}
            >
              <ChevronDown size={12} />
            </button>
          </div>
        )}
        <button aria-label="编辑项目任务" title="编辑任务" onClick={edit}>
          <Pencil size={14} />
        </button>
        <button
          aria-label="删除任务"
          title={entry ? "同时从日程移除" : "删除任务"}
          onClick={() => forget(step)}
        >
          <Trash2 size={14} />
        </button>
      </div>
      {open && (
        <form
          className="phDate"
          onSubmit={(e) => {
            e.preventDefault();
            const date = e.currentTarget.elements.when.value;
            if (date) scheduleStep(project, step, date);
            setOpen(false);
          }}
        >
          <input
            name="when"
            required
            autoFocus
            aria-label="待办日期"
            type="date"
            defaultValue={entry?.date || today}
          />
          <button type="submit">确定</button>
          <button type="button" onClick={() => setOpen(false)}>
            取消
          </button>
        </form>
      )}
    </li>
  );
}
function Plan({ i }) {
  const text = i.planDraft || "",
    [deleted, remember] = useState(null);
  const todo = i.plan || [],
    done = todo.filter((t) => t.done).length;
  const next = [...todo].sort((a, b) => Number(!!a.done) - Number(!!b.done));
  return (
    <section className="phPlan">
      <div className="phLabel">
        <h3>下一步</h3>
        {!!todo.length && (
          <span>
            {done} / {todo.length} 已完成
          </span>
        )}
      </div>
      <form
        className="prLine"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          patch(i.id, {
            planDraft: "",
            plan: [...todo, { id: uid(), name: text.trim() }],
          });
          e.currentTarget.elements.step.focus();
        }}
      >
        <input
          className="flex"
          name="step"
          aria-label="新任务"
          placeholder="添加项目任务，按回车保存"
          value={text}
          onChange={(e) => patch(i.id, { planDraft: e.target.value })}
        />
        <button type="submit" disabled={!text.trim()} aria-label="添加任务">
          <Plus size={16} />
          添加
        </button>
      </form>
      {deleted && (
        <div className="phUndo" role="status">
          <span className="flex ell">已删除「{deleted.name}」</span>
          <button
            onClick={() => {
              deleted.restore();
              remember(null);
            }}
          >
            撤销
          </button>
          <button aria-label="关闭提示" onClick={() => remember(null)}>
            <X size={13} />
          </button>
        </div>
      )}
      <ul>
        {next.map((t) => (
          <Step
            key={t.id}
            project={i}
            step={t}
            forget={(step) =>
              remember({ name: step.name, restore: removeStep(i, step) })
            }
          />
        ))}
      </ul>
    </section>
  );
}
export function ProjectOverview({ i, rows, set }) {
  const docs = (i.refs || []).map(item).filter((f) => f && !trashed(f));
  const times = new Map(S.trail.map((r) => [r.id, r.at]));
  const recent = docs
    .sort(
      (a, b) =>
        (times.get(b.id) || 0) - (times.get(a.id) || 0) ||
        b.updated - a.updated,
    )
    .slice(0, 4);
  const question =
    i.text
      ?.trim()
      .replace(/^(?:#+\s*)?(研究问题|研究计划)[：:\s]+/, "")
      .split(/\n\s*\n/)[0] || "写下要验证的问题与实验设计";
  const best = rows[0];
  return (
    <div className="prPage ph">
      <div className="phHeading">
        <h2>{i.name}</h2>
        <div>
          <button onClick={() => set(13)}>
            <CalendarDays size={15} />
            本周进展
          </button>
          <button onClick={() => set(8)}>
            准备组会
            <ArrowUpRight size={15} />
          </button>
        </div>
      </div>
      <button className="phPrompt" onClick={() => set(2)} title="编辑研究计划">
        <span>{question}</span>
        <Pencil size={13} />
      </button>
      <div className="phStats">
        {[
          [5, "论文库", i.papers?.length, BookOpen, "#477ce8"],
          [3, "文献证据", i.evidence?.length, Quote, "#a16ad5"],
          [
            6,
            "实验本",
            docs.filter((f) => f.type === "notebook").length,
            SquareTerminal,
            "#0e9981",
          ],
          [1, "实验记录", i.runs?.length, ChartNoAxesCombined, "#dd7629"],
        ].map(([tab, label, count, Icon, color]) => (
          <button
            key={tab}
            onClick={() => set(tab)}
            style={{ "--ph-hue": color }}
          >
            <i>
              <Icon size={19} />
            </i>
            <span>
              {label}
              <strong>{count || 0}</strong>
            </span>
            <ChevronRight size={13} />
          </button>
        ))}
      </div>
      <div className="phGrid">
        <div>
          <Plan i={i} />
          <section className="phRecent">
            <div className="phLabel">
              <h3>最近资料</h3>
              <button onClick={() => set(9)}>
                <Plus size={14} />
                关联资料
              </button>
            </div>
            {!recent.length && (
              <button className="phEmpty" onClick={() => set(9)}>
                <FilePlus2 size={18} />
                <span>关联课题所用的数据、笔记和代码</span>
                <ChevronRight size={15} />
              </button>
            )}
            {recent.map((f) => (
              <button
                key={f.id}
                className="phDoc"
                onClick={() =>
                  f.type === "notebook"
                    ? show("notebook", f.id, { projectId: i.id })
                    : openFile(f.id)
                }
              >
                <FIcon i={f} size={25} />
                <span className="flex ell">{f.name}</span>
                <ChevronRight size={14} />
              </button>
            ))}
          </section>
        </div>
        <div className="phRight">
          <section>
            <div className="phLabel">
              <h3>实验结果</h3>
              <button onClick={() => set(0)}>
                查看对比
                <ChevronRight size={13} />
              </button>
            </div>
            {best ? (
              <button className="phBest" onClick={() => set(0)}>
                <div>
                  {i.metric || "Accuracy"} · {i.low ? "越低越好" : "越高越好"}
                </div>
                <strong>{best.stats}</strong>
                <b>{best.name}</b>
                <span>
                  {best.n} 次记录
                  {best.deltaText === "基线"
                    ? " · 基线方法"
                    : " · 相对基线 " + best.deltaText}
                </span>
                {rows.slice(1, 4).map((r) => (
                  <div className="phCompare" key={r.name}>
                    <span className="ell" title={r.name}>
                      {r.name}
                    </span>
                    <b>{r.stats}</b>
                  </div>
                ))}
              </button>
            ) : (
              <button className="phEmpty" onClick={() => set(1)}>
                <ChartNoAxesCombined size={18} />
                录入结果或导入 CSV
                <ChevronRight size={15} />
              </button>
            )}
          </section>
          <button className="phGraph" onClick={() => set(10)}>
            <Network size={17} />
            查看知识图谱
            <ChevronRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
