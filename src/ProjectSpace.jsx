import {
  projectAttachment,
  locationFor,
  sourceInfo,
  filePath,
} from "./sourceLinks";
import { FIcon } from "./ui";
import { useLayoutEffect, useRef, useState } from "react";
import {
  Network,
  Search,
  Undo2,
  Link2Off,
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
  openProjectFile,
  names,
  live,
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
const groups = [
  ["项目", 4, 9, 2, 11],
  ["阅读", 5, 3, 10],
  ["实验", 6, 0, 1],
  ["成果", 7, 12, 13, 8],
];
export function ProjectNav({ i, tab, set, visible }) {
  const root = useRef(null);
  const [folded, fold] = useState([]);
  const counts = {
    3: i.evidence?.length,
    5: i.papers?.length,
    1: i.runs?.length,
    9: linked(i).length,
  };
  useLayoutEffect(() => {
    if (!visible) return;
    const current = groups.find(([, ...ids]) => ids.includes(tab))?.[0];
    // A jump from a document or graph may target a group that was folded.
    fold((old) =>
      old.includes(current) ? old.filter((v) => v !== current) : old,
    );
    const el = root.current;
    const reveal = () => {
      const selected = el.querySelector("[aria-current]");
      if (!selected?.offsetHeight) return;
      const panel = el.getBoundingClientRect();
      const row = selected.getBoundingClientRect();
      if (row.top < panel.top + 8) el.scrollTop += row.top - panel.top - 8;
      else if (row.bottom > panel.bottom - 8)
        el.scrollTop += row.bottom - panel.bottom + 8;
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(el);
    const frame = requestAnimationFrame(reveal);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [tab, visible]);

  function navigate(e) {
    if (
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.nativeEvent.isComposing
    )
      return;
    const button = e.target.closest("button");
    if (!button) return;
    const section = button.closest("section");
    const group = section.querySelector(".projectGroup");
    const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
    if (horizontal && group.offsetHeight) {
      e.preventDefault();
      const expanded = group.getAttribute("aria-expanded") === "true";
      if (e.key === "ArrowLeft") {
        group.focus();
        if (expanded) group.click();
      } else if (!expanded) group.click();
      else if (button === group) section.querySelector("[data-module]").focus();
      return;
    }
    if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
    e.preventDefault();
    const buttons = [...root.current.querySelectorAll("button")].filter(
      (el) => el.offsetHeight,
    );
    const index = buttons.indexOf(button);
    const next = {
      Home: 0,
      End: buttons.length - 1,
      ArrowUp: index - 1,
      ArrowDown: index + 1,
    };
    buttons[next[e.key]]?.focus();
  }
  return (
    <nav
      id="project-nav"
      ref={root}
      hidden={!visible}
      onKeyDown={navigate}
      className="projectNav"
      aria-label="项目导航"
    >
      {groups.map(([label, ...ids]) => {
        const expanded = !folded.includes(label);
        return (
          <section key={label}>
            <button
              type="button"
              className="projectGroup"
              aria-expanded={expanded}
              aria-controls={"project-group-" + ids[0]}
              aria-label={label + "分组"}
              title={(expanded ? "收起" : "展开") + label}
              onClick={() =>
                fold(
                  expanded
                    ? [...folded, label]
                    : folded.filter((v) => v !== label),
                )
              }
            >
              {label}
              {!expanded && ids.includes(tab) && <small>{tabs[tab][1]}</small>}
              <ChevronRight size={12} />
            </button>
            <div className="projectModules" id={"project-group-" + ids[0]}>
              {ids.map((k) => {
                const [key, name, Icon] = tabs[k];
                const count = counts[k];
                return (
                  <button
                    key={k}
                    data-module={key}
                    title={name}
                    aria-label={name}
                    aria-current={tab === k ? "page" : undefined}
                    onClick={() => set(k)}
                  >
                    <Icon size={16} />
                    <span>{name}</span>
                    {!!count && (
                      <em title={String(count)}>
                        {count > 999 ? "999+" : count}
                      </em>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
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
function Attachment({ file, loc }) {
  const info = loc && sourceInfo(loc);
  const extra =
    info?.detail ||
    (file.type === "notebook" ? file.cells.length + " 个单元" : "");
  const place = filePath(file);
  return (
    <>
      <FIcon i={file} size={32} />
      <span className="fileSummary flex">
        <b className="ell">{file.name}</b>
        <small className="ell">
          {names[file.type] || "资料"} · {place}
          {extra ? " · " + extra : ""}
        </small>
      </span>
    </>
  );
}
export function ProjectRefs({ i, load }) {
  const [q, find] = useState(""),
    [limit, more] = useState(36),
    [removed, remember] = useState(null);
  const refs = linked(i),
    ids = new Set(refs.map((f) => f.id));
  const term = q.toLowerCase().trim();
  const matches = (f) =>
    !term ||
    [f.name, names[f.type], filePath(f)].some((t) =>
      t?.toLowerCase().includes(term),
    );
  const files = live().filter(
    (f) =>
      !["folder", "research"].includes(f.type) && !ids.has(f.id) && matches(f),
  );
  const chosen = refs.filter(matches);
  function unlink(f) {
    remember({
      id: f.id,
      index: i.refs.indexOf(f.id),
      loc: locationFor(i, f.id),
    });
    patch(i.id, {
      refs: i.refs.filter((id) => id !== f.id),
      refLocations: (i.refLocations || []).filter((v) => v.file !== f.id),
    });
  }
  function undo() {
    if (!removed) return;
    const old = item(removed.id),
      next = [...i.refs];
    if (old && !trashed(old) && !next.includes(old.id)) {
      next.splice(removed.index, 0, old.id);
      patch(i.id, {
        refs: next,
        ...(removed.loc
          ? { refLocations: [removed.loc, ...(i.refLocations || [])] }
          : {}),
      });
    }
    remember(null);
  }
  return (
    <div className="prPage prFiles">
      <Head i={i} title="项目资料">
        <button onClick={() => importFiles(i)}>
          <Plus size={15} />
          导入本地文件
        </button>
      </Head>
      <label className="fileLookup line">
        <Search size={16} />
        <input
          type="search"
          className="flex"
          placeholder="搜索文件名、类型或目录"
          aria-label="按文件名、类型或目录搜索"
          value={q}
          onChange={(e) => {
            find(e.target.value);
            more(36);
          }}
        />
      </label>
      <h3>已关联 · {refs.length}</h3>
      {removed && !ids.has(removed.id) && (
        <div role="status" className="unlinkHint line">
          <span className="flex ell">已取消关联，原文件仍保留</span>
          <button onClick={undo}>
            <Undo2 size={14} />
            撤销
          </button>
        </div>
      )}
      {!chosen.length && (
        <p>
          {refs.length
            ? "没有匹配的已关联资料"
            : "从下方选择资料，或在文档里按 Ctrl + Shift + L 关联当前位置。"}
        </p>
      )}
      {chosen.map((f) => (
        <div className="prRow prLinkedRow" key={f.id}>
          <button
            className="flex attachmentOpen"
            onClick={() => projectAttachment(i, f)}
            title={f.name + " · " + filePath(f)}
          >
            <Attachment file={f} loc={locationFor(i, f.id)} />
          </button>
          {f.type === "notes" && /\.csv$/i.test(f.name) && (
            <button onClick={() => load(f)}>分析 CSV</button>
          )}
          <button
            className="unlinkFile"
            title="取消关联"
            aria-label="取消关联"
            onClick={() => unlink(f)}
          >
            <Link2Off size={15} />
          </button>
        </div>
      ))}
      <h3>从工作区添加</h3>
      {files.slice(0, limit).map((f) => (
        <button
          className="prRow prAddFile"
          key={f.id}
          onClick={() => {
            link(i.id, [f.id]);
            remember(null);
          }}
          title={"关联 " + f.name + " · " + filePath(f)}
        >
          <Attachment file={f} />
          <Plus size={16} />
        </button>
      ))}
      {!files.length && <p>没有更多匹配的资料</p>}
      {limit < files.length && (
        <button className="prMoreFiles" onClick={() => more((n) => n + 60)}>
          显示更多 · 还有 {files.length - limit} 项
        </button>
      )}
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
    openProjectFile(i.id, id);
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
          onClick={() => projectAttachment(i, f)}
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
