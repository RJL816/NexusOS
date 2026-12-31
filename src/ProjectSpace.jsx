import { useState } from "react";
import {
  Network,
  Sparkles,
  FileCode2,
  CalendarDays,
  LayoutDashboard,
  BookOpen,
  Quote,
  NotebookPen,
  ChartNoAxesCombined,
  Table2,
  FilePenLine,
  Presentation,
  FolderOpen,
  SquareTerminal,
  Plus,
  ChevronRight,
} from "lucide-react";
import {
  add,
  item,
  patch,
  uid,
  openFile,
  live,
  show,
  toast,
  ask,
  trashed,
} from "./model";
import { pick, ingest } from "./storage";
import { cell } from "./notebookFormat";
import { RunVersions } from "./RunVersions";
import "./project.css";
import { ProjectWriting } from "./ProjectWriting";
import { ProjectPapers } from "./ProjectPapers";
export const modules = { papers: ProjectPapers, writing: ProjectWriting };
export const tabs = [
  ["results", "结果对比", ChartNoAxesCombined],
  ["raw", "原始数据", Table2],
  ["notes", "研究笔记", NotebookPen],
  ["evidence", "文献证据", Quote],
  ["home", "项目概览", LayoutDashboard],
  ["papers", "论文库", BookOpen],
  ["lab", "实验本", SquareTerminal],
  ["writing", "论文写作", FilePenLine],
  ["meeting", "组会汇报", Presentation],
  ["files", "项目资料", FolderOpen],
  ["graph", "知识图谱", Network],
  ["assistant", "科研助手", Sparkles],
  ["latex", "LaTeX", FileCode2],
  ["weekly", "科研周报", CalendarDays],
];
const linked = (i) => (i.refs || []).map(item).filter((f) => f && !trashed(f));
export function ProjectNav({ i, tab, set }) {
  return (
    <nav className="projectNav" aria-label="项目导航">
      {[
        ["项目", 4, 9, 2, 11],
        ["阅读", 5, 3, 10],
        ["实验", 6, 0, 1],
        ["成果", 7, 12, 13, 8],
      ].map(([label, ...ids]) => (
        <section key={label}>
          <small>{label}</small>
          {ids.map((k) => {
            const [key, name, Icon] = tabs[k];
            const count = {
              3: i.evidence?.length,
              5: i.papers?.length,
              1: i.runs?.length,
              9: linked(i).length,
            }[k];
            return (
              <button
                key={k}
                title={name}
                aria-label={name}
                aria-current={tab === k ? "page" : undefined}
                onClick={() => set(k)}
              >
                <Icon size={17} />
                <span>{name}</span>
                {!!count && <em>{count}</em>}
              </button>
            );
          })}
        </section>
      ))}
    </nav>
  );
}
function Head({ i, title, children }) {
  return (
    <div className="prHead">
      <div className="flex">
        <small>{i.name}</small>
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}
export { ProjectOverview } from "./ProjectOverview";
const link = (id, ids) =>
  patch(id, { refs: [...new Set([...ids, ...(item(id).refs || [])])] });
function importFiles(i, lab = false) {
  pick(
    async (files) => {
      const before = new Set(live().map((f) => f.id));
      await ingest(files, i.parent);
      const added = live().filter(
        (f) =>
          !before.has(f.id) &&
          files.some((a) => a.name === f.name || a.name === f.name + ".ipynb"),
      );
      if (added.length)
        link(
          i.id,
          added.map((f) => f.id),
        );
    },
    lab ? ".ipynb" : ".pdf,.pptx,.ipynb,.csv,.md,.txt,.py,.tex,.json,.png,.jpg",
  );
}
export function ProjectRefs({ i, load }) {
  const [q, find] = useState("");
  const refs = linked(i);
  const matches = (f) => f.name.toLowerCase().includes(q.toLowerCase());
  return (
    <div className="prPage">
      <Head i={i} title="项目资料">
        <button onClick={() => importFiles(i)}>导入本地文件</button>
      </Head>
      <input
        type="search"
        placeholder="搜索文件名"
        value={q}
        onChange={(e) => find(e.target.value)}
      />
      <h3>已关联 · {refs.length}</h3>
      {refs.filter(matches).map((f) => (
        <div className="prRow" key={f.id}>
          <button className="flex ell" onClick={() => openFile(f.id)}>
            {f.name}
          </button>
          {f.type === "notes" && /\.csv$/i.test(f.name) && (
            <button onClick={() => load(f)}>分析 CSV</button>
          )}
          <button
            onClick={() =>
              patch(i.id, { refs: i.refs.filter((id) => id !== f.id) })
            }
          >
            取消关联
          </button>
        </div>
      ))}
      <h3>从工作区添加</h3>
      {live()
        .filter(
          (f) =>
            !["folder", "research"].includes(f.type) &&
            !refs.includes(f) &&
            matches(f),
        )
        .slice(0, 100)
        .map((f) => (
          <button
            className="prRow"
            key={f.id}
            onClick={() => link(i.id, [f.id])}
          >
            <Plus />
            <span className="flex ell">{f.name}</span>
          </button>
        ))}
    </div>
  );
}
export function ProjectLab({ i, set }) {
  const books = linked(i).filter((f) => f.type === "notebook");
  async function start() {
    const name = await ask(
      "新建实验本",
      i.name + " · 实验 " + (books.length + 1),
    );
    if (!name) return;
    const code = cell("# 替换为自己的实验代码，运行后可将数值记入项目\n");
    const id = add("notebook", name, i.parent, {
      researchId: i.id,
      cells: [
        cell(
          "## " + name + "\n\n" + (i.text || "实验目的、数据集与设置"),
          "markdown",
        ),
        code,
      ],
      position: code.id,
    });
    link(i.id, [id]);
    show("notebook", id, { projectId: i.id });
  }
  return (
    <div className="prPage">
      <Head i={i} title="实验本">
        <button onClick={() => importFiles(i, true)}>导入 .ipynb</button>
        <button className="prPrimary" onClick={start}>
          <Plus size={16} />
          新建实验本
        </button>
      </Head>
      <p>
        运行 Python
        后点「记入项目」，核对指标值和实验条件。为确保执行历史完整，建议重启内核并全部运行。
      </p>
      {books.map((f) => (
        <button
          key={f.id}
          className="prRow"
          onClick={() => show("notebook", f.id, { projectId: i.id })}
        >
          <SquareTerminal />
          <span className="flex ell">{f.name}</span>
          {f.cells.length} 个单元
          <ChevronRight />
        </button>
      ))}
      <h3>实验记录</h3>
      <RunVersions project={i} />
      <button onClick={() => set(0)}>
        查看结果对比 <ChevronRight size={15} />
      </button>
    </div>
  );
}
export function ProjectPlot({ i, rows, base }) {
  const range = rows.flatMap((r) => [
    r.mean - (r.sd || 0),
    r.mean + (r.sd || 0),
  ]);
  const lo = Math.min(...range),
    hi = Math.max(...range),
    pos = (x) => (hi === lo ? 50 : 4 + (92 * (x - lo)) / (hi - lo));
  const ref = rows.find((r) => r.name === base) || rows[0];
  return (
    <div className="prPlot">
      <div className="prLegend">
        <strong>{i.metric || "Accuracy"}</strong>
        <span>均值 ± 样本标准差</span>
        <small>虚线为基线</small>
      </div>
      {rows.slice(0, 8).map((r, j) => (
        <div key={r.name} className="prTrack">
          <span className="ell" title={r.name}>
            {r.name}
          </span>
          <div>
            <i style={{ left: pos(ref.mean) + "%" }} />
            <b
              style={{
                left: pos(r.mean - (r.sd || 0)) + "%",
                width:
                  pos(r.mean + (r.sd || 0)) - pos(r.mean - (r.sd || 0)) + "%",
                color: j === 0 ? "#008c80" : "var(--blue)",
              }}
            />
          </div>
          <strong>{Number(r.mean.toPrecision(6))}</strong>
        </div>
      ))}
      {rows.length > 8 && <small>仅显示前 8 个方法，完整数据见下表</small>}
    </div>
  );
}
