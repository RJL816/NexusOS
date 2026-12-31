import { openRunSource } from "./sourceLinks";
import { writeEvidence } from "./ProjectWriting";
import { ProjectCsv, RunUndo } from "./ProjectCsv.jsx";
import { prepareCsv, contextFields, runFromCsv } from "./projectCsv.mjs";
import { ProjectSync } from "./ProjectSync";
import { ProjectGraph } from "./ProjectGraph.jsx";
import { ResearchAssistant, Weekly } from "./ProjectDesk";
import { Latex } from "./Latex";
import { useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { ChevronLeft, ChevronRight, PanelLeft } from "lucide-react";
import { active } from "./model";
import { scrollEditorTo } from "./noteTools";
import { projectSections, sectionOf } from "./workTrail";
import { Evidence, Reproduce, sourceName } from "./ResearchTools";
import {
  ProjectNav,
  ProjectOverview,
  ProjectLab,
  ProjectRefs,
  ProjectPlot,
  modules,
  tabs,
} from "./ProjectSpace";
import { windowPatch } from "./model";
import Papa from "papaparse";
import {
  S,
  config,
  create,
  openProjectFile,
  add,
  patch,
  item,
  trashed,
  uid,
  toast,
  day,
  ask,
  task,
} from "./model";
import { B, Empty, SelectDoc, Actions, toBoard, original } from "./ui";
import { pick, saveAs } from "./storage";
import { summary } from "./runSummary";
import "./researchChrome.css";
function ProjectHistory({ w }) {
  const tab = sectionOf(w.projectTab);
  const [trail, record] = useState(() => ({ list: [tab], at: 0 }));
  const { list, at } = trail;
  useLayoutEffect(() => {
    if (list[at] === tab) return;
    const next = [...list.slice(0, at + 1), tab].slice(-48);
    record({ list: next, at: next.length - 1 });
  }, [tab, trail]);
  function move(step) {
    const index = at + step;
    if (!list[index]) return;
    record({ list, at: index });
    windowPatch("research", { projectTab: list[index], destination: null });
  }
  useEffect(() => {
    function keys(e) {
      if (
        active() !== "research" ||
        S.dialog ||
        S.overlay ||
        e.defaultPrevented ||
        e.isComposing ||
        !e.altKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.metaKey ||
        e.target.closest?.("input,textarea,select,[contenteditable=true]")
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        move(e.key === "ArrowLeft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [trail]);
  return (
    <div className="projectHistory">
      {[
        [-1, "后退", ChevronLeft, "←"],
        [1, "前进", ChevronRight, "→"],
      ].map(([offset, label, Icon, arrow]) => (
        <button
          key={label}
          aria-label={label}
          title={
            label +
            (list[at + offset]
              ? "至" + projectSections[list[at + offset]]
              : "") +
            "  Alt + " +
            arrow
          }
          disabled={!list[at + offset]}
          onClick={() => move(offset)}
        >
          <Icon size={17} />
        </button>
      ))}
    </div>
  );
}
export function Research({ w, i }) {
  const sidebar = S.cfg.researchSidebar !== false;
  const sidebarLabel = sidebar ? "隐藏项目侧边栏" : "显示项目侧边栏";
  return (
    <div className="col full researchWindow">
      <div className="bar">
        {i && (
          <button
            type="button"
            data-toggle-sidebar=""
            className="btn projectToggle"
            aria-controls="project-nav"
            aria-expanded={sidebar}
            aria-label={sidebarLabel}
            aria-keyshortcuts="Control+Shift+S"
            title={sidebarLabel + "  Ctrl + Shift + S"}
            onClick={() => config({ researchSidebar: !sidebar })}
          >
            <PanelLeft size={17} />
          </button>
        )}
        {i && <ProjectHistory key={i.id} w={w} />}
        <SelectDoc w={w} />
        {i && !sidebar && (
          <strong className="projectTitle">
            {projectSections[sectionOf(w.projectTab)]}
          </strong>
        )}
        <div className="flex" />
        {window.desktop && (
          <B
            n="ExternalLink"
            t="打开原 Research OS"
            fn={() => original("research")}
          />
        )}
        {i && <Actions i={i} />}
      </div>
      {i ? (
        <Study key={i.id} i={i} w={w} sidebar={sidebar} />
      ) : (
        <Empty
          id="research"
          action={
            <B c="primary" fn={() => create("research")}>
              新建课题
            </B>
          }
        >
          比较多次实验结果
        </Empty>
      )}
    </div>
  );
}
function useDestination(target) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    if (!target || target.tab === "graph") return;
    const frame = requestAnimationFrame(() => {
      const root = ref.current;
      if (!root) return;
      let el = Array.from(root.querySelectorAll("[data-spot]")).find(
        (e) => e.dataset.spot === String(target.key),
      );
      if (!el) return;
      if (target.details) {
        const part = el.querySelector(
          'details[data-part="' + target.details + '"]',
        );
        if (part) {
          part.open = true;
          el = part.querySelectorAll("blockquote")[target.pos] || part;
        }
      }
      el.scrollIntoView({ block: "center", inline: "nearest" });
      if (
        el.matches("input,textarea") &&
        (target.term || Number.isInteger(target.offset))
      ) {
        const start =
          target.offset ?? el.value.toLowerCase().indexOf(target.term);
        if (start >= 0) {
          if (el.matches("textarea")) scrollEditorTo(el, start);
          else el.focus();
          el.setSelectionRange(
            start,
            start + (target.length ?? target.term.length),
          );
        }
      } else {
        el.classList.add("workHit");
        el.addEventListener(
          "animationend",
          () => el.classList.remove("workHit"),
          { once: true },
        );
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return ref;
}
const empty = [];
function Study({ i, w, sidebar }) {
  const tab = Math.max(
      0,
      tabs.findIndex((t) => t[0] === w.projectTab),
    ),
    set = (k) =>
      windowPatch("research", { projectTab: tabs[k][0], destination: null });
  const destination =
    w.destination?.tab === tabs[tab][0] ? w.destination : null;
  const body = useDestination(destination);
  const ProjectPapers = modules.papers,
    ProjectWriting = modules.writing;
  const [name, n] = useState(""),
    [value, v] = useState(""),
    [batch, importing] = useState(null);
  const {
    runs = empty,
    refs = empty,
    low = false,
    metric = "Accuracy",
    text = "",
    conclusion = "",
  } = i;
  const base = useMemo(
    () => runs.find((r) => r.name === i.base)?.name || runs[0]?.name,
    [runs, i.base],
  );
  const rows = useMemo(() => summary(runs, base, low), [runs, base, low]);
  const change = (v) => patch(i.id, v);
  const associated = refs
    .map((id) => "- " + (item(id)?.name || "已删除"))
    .join("\n");
  const report = useMemo(
    () =>
      [
        "# " + i.name,
        text,
        "## " + metric + "（" + (low ? "越低越好" : "越高越好") + "）",
        "基线为 " +
          (base || "未指定") +
          "。差值为各方法均值减去基线均值，单位与原指标相同。",
        "| 方法 | 次数 | 均值 ± 样本标准差 | 差值 |\n|---|---:|---:|---:|\n" +
          rows
            .map(
              (r) =>
                "| " +
                r.name.replaceAll("|", "\\|") +
                " | " +
                r.n +
                " | " +
                r.stats +
                " | " +
                r.deltaText +
                " |",
            )
            .join("\n"),
        "单次实验仅显示原值。描述性差异不能说明统计显著性。",
        ...runs
          .filter((r) => r.context)
          .map((r) => "- " + r.name + " · " + r.value + " · " + r.context),
        "## 结论与下一步",
        conclusion || "待填写",
        ...(i.evidence?.length
          ? [
              "## 文献证据",
              ...i.evidence.map((r) =>
                [
                  "### " + sourceName(r) + " · 第 " + r.page + " 页",
                  r.quote && "> " + r.quote.replaceAll("\n", "\n> "),
                  r.note && "解读　" + r.note,
                ]
                  .filter(Boolean)
                  .join("\n\n"),
              ),
            ]
          : []),
        ...(i.papers?.length
          ? [
              "## 参考文献",
              ...i.papers.map(
                (p) =>
                  "- " +
                  [p.authors, p.title, p.year].filter(Boolean).join(" · "),
              ),
            ]
          : []),
        "## 关联资料",
        associated,
      ].join("\n\n"),
    [
      i.name,
      i.evidence,
      i.papers,
      text,
      metric,
      low,
      base,
      rows,
      runs,
      conclusion,
      associated,
    ],
  );
  // A batch replacement can contain linked notebook snapshots. Retain the
  // actual previous records, not a lossy reconstruction of the CSV.
  const [changes, remember] = useState([]);
  const last = changes.at(-1);
  const canUndo =
    last &&
    last.after.runs === runs &&
    last.after.metric === i.metric &&
    last.after.base === i.base;
  function recordChange(fields, label) {
    const before = { runs, metric: i.metric, base: i.base };
    const after = { ...before, ...fields };
    remember([...(canUndo ? changes : []), { before, after, label }].slice(-8));
    change(fields);
  }
  function undo() {
    const live = item(i.id);
    if (
      !canUndo ||
      !live ||
      trashed(live) ||
      live.runs !== runs ||
      live.metric !== i.metric ||
      live.base !== i.base
    )
      return toast("实验记录已变化，已保留当前内容");
    remember(changes.slice(0, -1));
    change(last.before);
  }
  async function loadCSV([file]) {
    const csv = Papa.parse(await file.text(), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (s) => s.trim(),
    });
    const fields = csv.meta.fields;
    if (
      !fields ||
      fields.length < 2 ||
      fields.some((name) => !name) ||
      !csv.data.length ||
      csv.errors.length
    )
      return toast("需要带表头、至少两列且行宽一致的 CSV");
    importing(prepareCsv(fields, csv.data, metric));
  }
  async function applyCSV() {
    const { k, m, data } = batch;
    const today = day();
    const context = contextFields(batch).filter((f) =>
      batch.context.includes(f),
    );
    const next = data.map((row) => ({
      ...runFromCsv(row, batch, today, context),
      id: uid(),
    }));
    const invalidDate = next.findIndex((r) => !r.date);
    if (invalidDate >= 0)
      return toast(
        "第 " + (invalidDate + 1) + " 条日期无效，请检查日期列或选「使用今天」",
      );
    const bad = next.findIndex((r) => !r.name || !Number.isFinite(r.value));
    if (k === m || bad >= 0)
      return toast(
        k === m
          ? "请选择不同的两列"
          : "第 " + (bad + 1) + " 条数据缺少方法或有效数值",
      );
    if (
      runs.length &&
      metric !== m &&
      !(await ask(
        "替换原实验数据？",
        null,
        "指标列不同，将替换该课题的全部实验记录。也可取消并新建课题。",
      ))
    )
      return;
    const all = metric === m ? [...runs, ...next] : next;
    const live = item(i.id);
    if (
      !live ||
      trashed(live) ||
      live.runs !== i.runs ||
      live.metric !== i.metric ||
      live.base !== i.base
    )
      return toast("实验数据已变化，请重新核对");
    recordChange(
      { runs: all, metric: m, base: metric === m ? base : next[0].name },
      "已导入 " + next.length + " 条实验记录",
    );
    importing(null);
    set(0);
  }
  return (
    <div className="flex split projectSpace">
      <ProjectNav i={i} tab={tab} set={set} visible={sidebar} />
      <div
        className="projectBody"
        ref={body}
        key={tab + ":" + (destination?.stamp || "")}
      >
        {tab === 10 ? (
          <ProjectGraph
            onCite={(row) => writeEvidence(i, rows, row)}
            inspect={destination?.inspect}
            anchor={w.graphAnchor?.project === i.id ? w.graphAnchor.id : null}
            key={i.id}
            project={i}
            set={set}
          />
        ) : tab === 11 ? (
          <ResearchAssistant
            destination={destination}
            focus={w.inquiryFocus?.project === i.id ? w.inquiryFocus : null}
            i={i}
            rows={rows}
            set={set}
          />
        ) : tab === 12 ? (
          <Latex i={i} rows={rows} />
        ) : tab === 13 ? (
          <Weekly i={i} set={set} rows={rows} destination={destination} />
        ) : tab === 4 ? (
          <ProjectOverview i={i} rows={rows} set={set} />
        ) : tab === 5 ? (
          ProjectPapers && <ProjectPapers project={i} />
        ) : tab === 6 ? (
          <ProjectLab i={i} set={set} />
        ) : tab === 7 || tab === 8 ? (
          ProjectWriting && (
            <ProjectWriting
              destination={destination}
              key={tab}
              project={i}
              mode={tab === 7 ? "writing" : "meeting"}
              report={report}
              rows={rows}
            />
          )
        ) : tab === 9 ? (
          <ProjectRefs
            i={i}
            load={(f) => {
              set(0);
              loadCSV([{ text: async () => f.text }]);
            }}
          />
        ) : (
          <div className="study">
            <div className="pad">
              <div className="line researchTabs">
                <div className="flex">
                  <small className="ell">{i.name}</small>
                  <h2>{tabs[tab][1]}</h2>
                </div>
                {tab === 0 && <ProjectSync project={i} rows={rows} />}
                {tab < 2 && (
                  <B n="Upload" fn={() => pick(loadCSV, ".csv", false)}>
                    导入 CSV
                  </B>
                )}
                <B n="Shapes" fn={() => toBoard(i, report)}>
                  发送到画布
                </B>
                <B
                  c="primary"
                  n="FileText"
                  fn={() => {
                    const id = add("notes", i.name + " · 实验报告", i.parent, {
                      text: report,
                      researchId: i.id,
                    });
                    change({ refs: [id, ...refs] });
                    openProjectFile(i.id, id);
                  }}
                >
                  生成实验报告
                </B>
              </div>
              {tab < 2 && (
                <div className="projectMetric">
                  <label>
                    评价指标
                    <input
                      value={metric}
                      onChange={(e) => change({ metric: e.target.value })}
                    />
                  </label>
                  <label>
                    优化方向
                    <select
                      value={low ? "min" : "max"}
                      onChange={(e) =>
                        change({ low: e.target.value === "min" })
                      }
                    >
                      <option value="max">越高越好 ↑</option>
                      <option value="min">越低越好 ↓</option>
                    </select>
                  </label>
                  <label>
                    基线方法
                    <select
                      value={base || ""}
                      onChange={(e) => change({ base: e.target.value })}
                    >
                      {rows.map((r) => (
                        <option key={r.name} value={r.name}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {batch && tab < 2 && (
                <ProjectCsv
                  batch={batch}
                  set={importing}
                  apply={applyCSV}
                  replace={runs.length > 0 && metric !== batch.m}
                />
              )}
              {tab === 0 && rows.length > 0 && (
                <ProjectPlot i={i} rows={rows} base={base} />
              )}
              {tab === 3 ? (
                <Evidence
                  project={i}
                  onCite={(row) => writeEvidence(i, rows, row)}
                />
              ) : tab !== 2 ? (
                <>
                  <form
                    className="line"
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (name.trim() && value.trim())
                        change({
                          runs: [
                            ...runs,
                            {
                              id: uid(),
                              name: name.trim(),
                              value: +value,
                              date: day(),
                            },
                          ],
                        });
                      v("");
                    }}
                  >
                    <input
                      className="flex"
                      required
                      value={name}
                      list="methods"
                      placeholder="方法名，如 Baseline"
                      onChange={(e) => n(e.target.value)}
                    />
                    <datalist id="methods">
                      {rows.map((r) => (
                        <option key={r.name}>{r.name}</option>
                      ))}
                    </datalist>
                    <input
                      className="flex"
                      required
                      type="number"
                      step="any"
                      value={value}
                      placeholder={metric}
                      onChange={(e) => v(e.target.value)}
                    />
                    <button className="btn primary">添加记录</button>
                  </form>
                  {!rows.length ? (
                    <p className="hint">
                      输入一条数据，或导入
                      CSV。每行代表一次实验，同名方法自动合并。
                    </p>
                  ) : tab === 0 ? (
                    <>
                      <table>
                        <thead>
                          <tr>
                            <th>方法</th>
                            <th>次数</th>
                            <th>均值 ± 标准差</th>
                            <th>与基线差值</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rows.map((r) => (
                            <tr key={r.name} data-spot={"m:" + r.name}>
                              <td>
                                <b>{r.name}</b>
                              </td>
                              <td>{r.n}</td>
                              <td>{r.stats}</td>
                              <td
                                className={
                                  r.better
                                    ? "positive"
                                    : r.delta
                                      ? "negative"
                                      : ""
                                }
                              >
                                {r.deltaText}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <small>
                        按均值排序。重复实验使用样本标准差，单次仅显示原值。
                      </small>
                      <Reproduce
                        project={i}
                        base={base}
                        low={low}
                        metric={metric}
                        report={report}
                      />
                    </>
                  ) : (
                    <>
                      <table>
                        <thead>
                          <tr>
                            <th>方法</th>
                            <th>{metric}</th>
                            <th>记录日期</th>
                            <th>来源与条件</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {runs.map((r) => (
                            <tr key={r.id} data-spot={r.id}>
                              <td>{r.name}</td>
                              <td>{r.value}</td>
                              <td>{r.date}</td>
                              <td>
                                {r.book && (
                                  <button
                                    className="runLink"
                                    onClick={() => openRunSource(i, r)}
                                  >
                                    查看实验本 ↗
                                  </button>
                                )}
                                <input
                                  aria-label="实验条件"
                                  placeholder="种子、数据集、配置"
                                  value={r.context || ""}
                                  onChange={(e) =>
                                    change({
                                      runs: runs.map((a) =>
                                        a === r
                                          ? { ...r, context: e.target.value }
                                          : a,
                                      ),
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <B
                                  n="X"
                                  t="删除记录"
                                  fn={() =>
                                    recordChange(
                                      { runs: runs.filter((a) => a !== r) },
                                      "已删除「" +
                                        r.name +
                                        " · " +
                                        r.value +
                                        "」",
                                    )
                                  }
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <B
                        n="Download"
                        fn={() =>
                          saveAs(
                            "\ufeff" +
                              Papa.unparse(
                                [
                                  ["method", metric, "date", "context"],
                                  ...runs.map((r) => [
                                    r.name,
                                    r.value,
                                    r.date || "",
                                    r.context || "",
                                  ]),
                                ],
                                { escapeFormulae: true },
                              ),
                            i.name + ".csv",
                          )
                        }
                      >
                        导出 CSV
                      </B>
                    </>
                  )}
                </>
              ) : (
                <>
                  <h4>问题与实验设计</h4>
                  <textarea
                    data-spot="text"
                    aria-label="问题与实验设计"
                    value={text}
                    onChange={(e) => change({ text: e.target.value })}
                    placeholder="数据集、参数、评价协议…"
                  />
                  <h4>结论与下一步</h4>
                  <textarea
                    data-spot="conclusion"
                    aria-label="结论与下一步"
                    value={conclusion}
                    onChange={(e) => change({ conclusion: e.target.value })}
                    placeholder="什么假设得到了支持？还有哪些替代解释？"
                  />
                  <B
                    n="CalendarPlus"
                    fn={async () => {
                      const t = await ask(
                        "添加到今日待办",
                        conclusion.split("\n").at(-1) || "复核 " + i.name,
                      );
                      if (t) {
                        task(t, day(), {
                          file: i.id,
                          tab: "notes",
                          field: "conclusion",
                          line: conclusion.split("\n").length,
                          offset: conclusion.lastIndexOf("\n") + 1,
                          end: conclusion.length,
                        });
                        toast("已添加到今日待办");
                      }
                    }}
                  >
                    加入待办
                  </B>
                </>
              )}
              {tab < 2 && canUndo && !batch && (
                <RunUndo
                  label={last.label}
                  undo={undo}
                  clear={() => remember([])}
                />
              )}
            </div>
          </div>
        )}{" "}
      </div>
    </div>
  );
}
