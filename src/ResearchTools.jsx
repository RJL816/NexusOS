import { useState } from "react";
import { openProjectPaper } from "./Insight";
import {
  ArrowUpRight,
  FilePenLine,
  Network,
  Search,
  Quote,
  FlaskConical,
  FolderArchive,
  NotebookPen,
  X,
} from "lucide-react";
import {
  add,
  ask,
  day,
  item,
  list,
  currentProject,
  openProjectFile,
  S,
  windowPatch,
  patch,
  show,
  toast,
  trashed,
  uid,
} from "./model";
import { cell, encodeBook } from "./notebookFormat";
import { saveAs } from "./storage";
import Papa from "papaparse";
import "./researchTools.css";

export function CaptureEvidence({ paper, page, excerpt, close }) {
  const choices = list("research");
  const [project, select] = useState(() => {
    const from = S.wins.find((w) => w.file === paper.id)?.projectId;
    return (
      currentProject(paper.id, from)?.id ||
      choices.find((p) => p.id === from)?.id ||
      choices[0]?.id ||
      ""
    );
  });
  const [quote, edit] = useState(excerpt.slice(0, 6000));
  const [note, setNote] = useState("");
  const [name, rename] = useState("");
  function save(e) {
    e.preventDefault();
    if (!project && !name.trim()) return;
    const reveal = e.nativeEvent.submitter?.value === "reveal";
    const target = item(project || add("research", name.trim(), paper.parent));
    if (!target || trashed(target) || target.type !== "research")
      return toast("课题已移除，请重新选择");
    const row = {
      id: uid(),
      source: paper.id,
      title: paper.name,
      page,
      quote: quote.trim(),
      note: note.trim(),
      date: day(),
    };
    const rows = target.evidence || [];
    const exists = rows.find(
      (r) =>
        r.source === row.source &&
        r.page === page &&
        r.quote === row.quote &&
        r.note === row.note,
    );
    if (!exists) {
      patch(target.id, {
        evidence: [row, ...rows],
        refs: [...new Set([...(target.refs || []), paper.id])],
      });
    } else if (!reveal) return toast("此条证据已在课题中");
    close();
    if (reveal)
      return show("research", target.id, {
        projectTab: "evidence",
        destination: { tab: "evidence", key: (exists || row).id, stamp: uid() },
      });
    toast("已存到「" + target.name + "」的文献证据");
  }
  return (
    <form
      className="captureEvidence"
      onSubmit={save}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          close();
        }
      }}
    >
      <div className="line">
        <FlaskConical size={16} />
        <strong>收进课题</strong>
        <small className="flex ell">
          {paper.name} · 第 {page} 页
        </small>
        <button type="button" title="取消摘录" onClick={close}>
          <X size={16} />
        </button>
      </div>
      <select
        aria-label="目标课题"
        value={project}
        onChange={(e) => select(e.target.value)}
      >
        {choices.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
        <option value="">＋ 新建课题</option>
      </select>
      {!project && (
        <input
          required
          aria-label="新课题名称"
          placeholder="课题名称"
          value={name}
          onChange={(e) => rename(e.target.value)}
        />
      )}
      <textarea
        aria-label="原文摘录"
        maxLength={6000}
        placeholder="粘贴原文，留空只记录页码"
        value={quote}
        onChange={(e) => edit(e.target.value)}
      />
      {excerpt.length > 6000 && <small>预填了前 6000 字，请核对选段。</small>}
      <input
        placeholder="这段证据支持或质疑了什么？"
        aria-label="证据解读"
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <div className="evidenceChoices">
        <button type="submit" className="btn primary">
          保存证据
        </button>
        <button
          type="submit"
          value="reveal"
          className="btn"
          title="保存后查看本条证据"
        >
          保存并查看
          <ArrowUpRight size={14} />
        </button>
      </div>
    </form>
  );
}
export function sourceName(row) {
  if (row.paperRef) return row.title;
  const src = item(row.source);
  return src && !trashed(src) ? src.name : row.title;
}
export function Evidence({ project, onCite }) {
  const [search, set] = useState("");
  const [active, hold] = useState(null);
  const rows = project.evidence || [];
  const results = rows.filter(
    (r) =>
      r.id === active ||
      [sourceName(r), r.quote, r.note]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const change = (evidence) => patch(project.id, { evidence });
  return (
    <div className="researchEvidence">
      <div className="evSearch">
        <Search size={15} />
        <input
          type="search"
          placeholder="搜索来源、摘录或解读"
          aria-label="搜索文献证据"
          value={search}
          onChange={(e) => set(e.target.value)}
        />
        <small>
          {search ? results.length + " / " : ""}
          {rows.length} 条
        </small>
      </div>
      {!rows.length ? (
        <p>
          打开「论文阅读」，点工具栏的烧瓶图标，即可把选段、页码和解读存到这个课题。
        </p>
      ) : (
        !results.length && <p>没有匹配的证据</p>
      )}
      {results.map((r) => {
        const source = item(r.source),
          gone = !r.paperRef && (source?.type !== "paper" || trashed(source));
        return (
          <section
            key={r.id}
            data-spot={r.id}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) hold(null);
            }}
          >
            <div className="line">
              <button
                disabled={gone}
                className="ell"
                onClick={() => {
                  if (r.paperRef)
                    return openProjectPaper(project.id, r.paperRef, r.page);
                  patch(source.id, { page: r.page });
                  openProjectFile(project.id, source.id);
                }}
              >
                {sourceName(r)} · 第 {r.page} 页{" "}
                {gone ? "（原件已移除）" : <ArrowUpRight size={14} />}
              </button>
              <div className="flex" />
              <small>{r.date}</small>
              <button
                title="移除证据"
                onClick={async () => {
                  if (
                    await ask(
                      "移除这条证据？",
                      null,
                      "原始文档和资料关联会保留。",
                    )
                  )
                    change(rows.filter((v) => v.id !== r.id));
                }}
              >
                <X size={15} />
              </button>
            </div>
            {r.quote && (
              <blockquote>
                <Quote size={17} aria-hidden="true" />
                <span>{r.quote}</span>
              </blockquote>
            )}
            <textarea
              aria-label="编辑证据解读"
              placeholder="写下你的判断、适用条件和局限性…"
              value={r.note}
              onFocus={() => hold(r.id)}
              onChange={(e) =>
                change(
                  rows.map((v) =>
                    v.id === r.id ? { ...r, note: e.target.value } : v,
                  ),
                )
              }
            />
            <div className="evActions">
              <button
                onClick={() =>
                  windowPatch("research", {
                    projectTab: "graph",
                    graphAnchor: { project: project.id, id: "e:" + r.id },
                    destination: { tab: "graph", inspect: true, stamp: uid() },
                  })
                }
              >
                <Network size={15} />
                在图谱中查看
              </button>
              <button onClick={() => onCite(r)}>
                <FilePenLine size={15} />
                引用到论文
              </button>
            </div>
          </section>
        );
      })}
    </div>
  );
}

// Serialize all user-controlled labels as JSON data, never as Python syntax.
function snapshot(i, base, low, metric) {
  const data = {
    metric,
    base,
    low,
    runs: i.runs.map(({ name, value, date }) => [name, value, date || ""]),
  };
  const code = `import statistics as stats

metric = ${JSON.stringify(data.metric)}
baseline = ${JSON.stringify(data.base)}
lower_is_better = ${low ? "True" : "False"}
# 每行依次为方法、指标值、记录日期
runs = [
${data.runs.map((row) => "    " + JSON.stringify(row) + ",").join("\n")}
]

groups = {}
for method, value, date in runs:
    groups.setdefault(method, []).append(value)
ref = stats.mean(groups[baseline])
print(metric, "· 基线", baseline)
for method in sorted(groups, key=lambda m: stats.mean(groups[m]), reverse=not lower_is_better):
    values = groups[method]
    mean = stats.mean(values)
    sd = f" ± {stats.stdev(values):.4f}" if len(values) > 1 else ""
    print(f"{method}   n={len(values)}   {mean:.4f}{sd}   Δ {mean-ref:+.4f}")`;
  return [
    cell(
      "## " +
        i.name +
        " · 统计复核\n\n" +
        day() +
        " 的数据快照。运行下面的单元计算各组均值、样本标准差和相对基线的绝对差值。只需 Python 3 标准库。",
      "markdown",
    ),
    cell(code),
  ];
}
export function Reproduce({ project: i, base, low, metric, report }) {
  const [busy, set] = useState(false);
  if (!i.runs?.length) return null;
  function createBook() {
    const cells = snapshot(i, base, low, metric);
    const id = add("notebook", i.name + " · 统计复核", i.parent, {
      cells,
      position: cells[1].id,
      researchId: i.id,
    });
    patch(i.id, { refs: [id, ...(i.refs || [])] });
    openProjectFile(i.id, id);
  }
  async function bundle() {
    set(true);
    try {
      const zip = new (await import("jszip")).default();
      zip.file("report.md", report);
      zip.file("experiments.json", JSON.stringify(i.runs, null, 2));
      zip.file(
        "references.json",
        JSON.stringify(
          (i.papers || []).map(({ title, authors, year }) => ({
            title,
            authors,
            year,
          })),
          null,
          2,
        ),
      );
      zip.file(
        "analysis.ipynb",
        encodeBook({ cells: snapshot(i, base, low, metric) }),
      );
      zip.file(
        "runs.csv",
        "\ufeff" +
          Papa.unparse(
            [
              ["method", metric, "date", "context"],
              ...i.runs.map((r) => [
                r.name,
                r.value,
                r.date || "",
                r.context || "",
              ]),
            ],
            { escapeFormulae: /^[=+@\t\r]|^-(?!\d)/ },
          ),
      );
      zip.file(
        "evidence.json",
        JSON.stringify(
          (i.evidence || []).map((r) => ({
            source: sourceName(r),
            page: r.page,
            quote: r.quote,
            note: r.note,
            date: r.date,
          })),
          null,
          2,
        ),
      );
      saveAs(
        await zip.generateAsync({ type: "blob", compression: "DEFLATE" }),
        i.name + " · 复核资料.zip",
      );
    } catch {
      toast("资料导出失败，请重试");
    } finally {
      set(false);
    }
  }
  return (
    <div className="reproduce">
      <div className="line">
        <FlaskConical size={16} />
        <strong>统计复核</strong>
        <span>{i.runs.length} 条记录</span>
      </div>
      <div className="line">
        <button
          type="button"
          onClick={createBook}
          title="用当前数据创建独立的 Python 复核快照"
        >
          <NotebookPen size={15} />
          生成复核本
        </button>
        <button
          type="button"
          onClick={bundle}
          disabled={busy}
          title="导出报告、CSV、Jupyter 笔记本和证据摘录，不包含原始论文"
        >
          <FolderArchive size={15} />
          {busy ? "正在导出…" : "导出复核包"}
        </button>
      </div>
    </div>
  );
}
