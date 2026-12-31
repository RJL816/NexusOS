import { useState, useEffect, useRef } from "react";
import {
  ArrowUpRight,
  Search,
  Plus,
  Check,
  Link2Off,
  RefreshCw,
  BookOpen,
  NotebookPen,
  Quote,
  Upload,
} from "lucide-react";
import {
  S,
  ask,
  openProjectFile,
  patch,
  add,
  item,
  uid,
  day,
  toast,
  trashed,
  show,
} from "./model";
import { pick } from "./storage";
import { openProjectPaper } from "./Insight";
import "./projectPapers.css";
import { PaperStatus, PaperEditor, hasDraft } from "./PaperAutosync";

async function call(action, data) {
  if (!window.desktop) throw Error("请使用桌面版打开 PaperInsight。");
  const response = await window.desktop("paper:" + action, data);
  if (!response?.ok) throw Error(response?.error || "无法连接 PaperInsight");
  return response;
}
function reference(p) {
  return { id: p.id, key: p.key };
}
export function ProjectPapers({ project }) {
  const [library, setLibrary] = useState(0),
    [query, setQuery] = useState(""),
    [page, next] = useState(1),
    [revision, refresh] = useState(0);
  const [results, setResults] = useState(null),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const touched = useRef(false);
  const linked = project.papers || [];
  const originals = linked.filter((p) => p.source === "original");
  const standalone = library === 2;
  function mode(value) {
    setLibrary(value);
    setResults(null);
    setQuery("");
    next(1);
    fail("");
  }
  useEffect(() => {
    if (!library) return;
    let active = true;
    setResults(null);
    fail("");
    const timer = setTimeout(
      async () => {
        touched.current = true;
        try {
          const data = await call(standalone ? "original" : "list", {
            keyword: query.trim(),
            page,
          });
          if (active) setResults(data);
        } catch (e) {
          if (active) fail(e.message);
        }
      },
      query ? 240 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [library, query, page, revision]);
  useEffect(
    () => () => {
      if (touched.current && !S.wins.some((w) => w.id === "insight"))
        window.desktop?.("paper:stop").catch(() => {});
    },
    [],
  );
  function current() {
    const p = item(project.id);
    if (!p || trashed(p)) throw Error("课题已移除");
    return p;
  }
  async function sync(p) {
    lock(true);
    fail("");
    touched.current = true;
    try {
      const { paper } = await call("link", reference(p));
      paper.syncedAt = Date.now();
      const previous = current().papers || [];
      const exists = previous.some((row) => row.key === paper.key);
      patch(project.id, {
        papers: exists
          ? previous.map((row) => (row.key === paper.key ? paper : row))
          : [paper, ...previous],
      });
      toast(exists ? "已更新文献、笔记与高亮" : "已加入当前项目");
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  async function syncOriginals(rows, adding = false) {
    lock(true);
    fail("");
    try {
      const refreshed = new Map();
      const syncedAt = Date.now();
      for (let i = 0; i < rows.length; i += 50) {
        const { papers } = await call(
          "originalSync",
          rows.slice(i, i + 50).map(reference),
        );
        for (const paper of papers)
          refreshed.set(paper.key, { ...paper, syncedAt });
      }
      const previous = current().papers || [];
      const next = previous.map((row) => refreshed.get(row.key) || row);
      const known = new Set(previous.map((row) => row.key));
      const extra = adding
        ? [...refreshed.values()].filter((row) => !known.has(row.key))
        : [];
      if (refreshed.size) patch(project.id, { papers: [...extra, ...next] });
      if (rows.length !== refreshed.size)
        fail(
          "有 " +
            (rows.length - refreshed.size) +
            " 篇无法读取，已保留项目中的旧记录。请检查原库或单篇同步。",
        );
      if (refreshed.size)
        toast(
          (adding ? "已加入项目 " : "已从原库同步 ") + refreshed.size + " 篇",
        );
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  async function remove(p) {
    if (hasDraft(current(), p)) return toast("请先处理这篇论文的待同步草稿。");
    if (
      await ask(
        "移除论文关联？",
        null,
        "只从当前项目移除「" +
          p.title +
          "」。PaperInsight 的原文与单独摘录的证据会保留。",
      )
    ) {
      patch(project.id, {
        papers: (current().papers || []).filter((row) => row.key !== p.key),
      });
    }
  }
  function saveEvidence(p, h) {
    const rows = current().evidence || [];
    if (
      rows.some(
        (row) =>
          row.paperRef?.key === p.key &&
          row.page === h.page &&
          row.quote === h.text,
      )
    )
      return toast("这段高亮已加入文献证据");
    const row = {
      id: uid(),
      paperRef: reference(p),
      page: h.page,
      title: p.title,
      quote: h.text,
      note: h.note,
      date: day(),
    };
    patch(project.id, { evidence: [row, ...rows] });
    toast("已加入项目的文献证据");
  }
  function makeNote(p) {
    const text = [
      "# " + p.title,
      [p.authors, p.year].filter(Boolean).join(" · "),
      p.abstract && "## 摘要\n\n" + p.abstract,
      p.notes && "## 阅读笔记\n\n" + p.notes,
      p.highlights?.length && "## 原文高亮",
      ...(p.highlights || []).map(
        (h) =>
          "### 第 " +
          h.page +
          " 页\n\n> " +
          h.text.replaceAll("\n", "\n> ") +
          "\n\n" +
          h.note,
      ),
    ]
      .filter(Boolean)
      .join("\n\n");
    const id = add("notes", p.title + " · 阅读摘记", project.parent, {
      text,
      paperKey: p.key,
    });
    patch(project.id, { refs: [id, ...(current().refs || [])] });
    openProjectFile(project.id, id);
  }
  async function importFile([file]) {
    if (!file || file.size > 100 * 1024 * 1024)
      return toast("请选择 100 MB 以内的 PDF");
    if (
      !(await ask(
        "导入并关联这篇论文？",
        null,
        "将「" +
          file.name +
          "」复制到内嵌 PaperInsight。解析时可能向 Crossref 或 arXiv 查询元数据。",
      ))
    )
      return;
    lock(true);
    fail("");
    touched.current = true;
    try {
      await call("start");
      const imported = await call("import", {
        name: file.name,
        bytes: await file.arrayBuffer(),
      });
      mode(0);
      await sync(imported.paper);
    } catch (e) {
      fail(e.message);
    } finally {
      lock(false);
    }
  }
  const papers = library
    ? results?.papers || []
    : linked.filter((p) =>
        [
          p.title,
          p.authors,
          p.year,
          p.keywords,
          p.notes,
          p.abstract,
          ...(p.highlights || []).map((h) => h.text + " " + h.note),
        ]
          .join(" ")
          .toLowerCase()
          .includes(query.trim().toLowerCase()),
      );
  return (
    <div className="prPage projectPapers">
      <div className="prHead">
        <div className="flex">
          <small>{project.name}</small>
          <h2>论文库</h2>
        </div>
        <button onClick={() => openProjectPaper(project.id)}>
          PaperInsight <ArrowUpRight size={15} />
        </button>
        <button disabled={busy} onClick={() => pick(importFile, ".pdf", false)}>
          <Upload size={15} />
          导入 PDF
        </button>
      </div>
      <div className="piTools">
        <div className="piSwitch">
          {["已关联 " + linked.length, "从文献库添加", "PaperInsight 原库"].map(
            (label, k) => (
              <button
                key={k}
                aria-pressed={library === k}
                disabled={busy}
                onClick={() => mode(k)}
              >
                {label}
              </button>
            ),
          )}
        </div>
        <label>
          <Search size={15} />
          <input
            type="search"
            aria-label="搜索论文"
            placeholder={
              library ? "标题、作者、关键词" : "检索论文、笔记和高亮"
            }
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              next(1);
            }}
          />
        </label>
        {!!library && (
          <button title="刷新文献库" onClick={() => refresh((v) => v + 1)}>
            <RefreshCw size={15} />
          </button>
        )}
      </div>
      {standalone ? (
        <div className="piSyncLine">
          <div className="flex">
            <strong>
              {results
                ? results.name + " · " + results.total + " 篇"
                : "独立版当前文献库"}
            </strong>
            <div>
              关联后自动更新题录、笔记和高亮。编辑已关联的阅读笔记与高亮批注将自动写回独立版。
            </div>
          </div>
          {papers.some((p) => !linked.some((row) => row.key === p.key)) && (
            <button
              disabled={busy}
              onClick={() =>
                syncOriginals(
                  papers.filter(
                    (p) => !linked.some((row) => row.key === p.key),
                  ),
                  true,
                )
              }
            >
              <Plus size={14} />
              加入本页未关联论文
            </button>
          )}
        </div>
      ) : library ? (
        <p className="piHint">
          内嵌文献库 ·
          添加时会复制题录、已有笔记与高亮。独立版文献请切换至「PaperInsight
          原库」。
        </p>
      ) : (
        originals.length > 0 && (
          <div className="piSyncLine">
            <PaperStatus project={project} />
            <button disabled={busy} onClick={() => syncOriginals(originals)}>
              <RefreshCw size={14} />
              同步全部原库论文
            </button>
          </div>
        )
      )}
      {error && (
        <div className="piWarning" role="alert">
          {error}
          {!standalone && !originals.length && (
            <button onClick={() => show("settings", "", { page: 2 })}>
              关联桌面应用
            </button>
          )}
        </div>
      )}
      {!!library && !results && !error && (
        <div className="piBlank" role="status">
          正在读取本地文献库…
        </div>
      )}
      {!papers.length && !error && (!library || results) && (
        <div className="piBlank">
          <BookOpen size={30} />
          <strong>
            {query
              ? "没有匹配的论文"
              : standalone
                ? "原库还没有论文"
                : library
                  ? "内嵌文献库还没有论文"
                  : "为这个项目选几篇参考文献"}
          </strong>
          {!query && !library && (
            <button onClick={() => mode(2)}>
              <Plus size={16} />从 PaperInsight 添加
            </button>
          )}
        </div>
      )}
      {papers.map((p) => {
        const saved = linked.some((row) => row.key === p.key);
        return (
          <article key={p.key} data-spot={p.key} className="piRecord">
            <div className="piHeading">
              <button
                className="piName"
                onClick={() => openProjectPaper(project.id, p)}
                title={
                  p.source === "original"
                    ? "只读打开原库 PDF"
                    : "在 PaperInsight 阅读"
                }
              >
                {p.title} <ArrowUpRight size={15} />
              </button>
              {library ? (
                <button
                  className="piLink"
                  disabled={busy || saved}
                  onClick={() => sync(p)}
                >
                  {saved ? <Check size={15} /> : <Plus size={15} />}
                  {saved ? "已关联" : "加入项目"}
                </button>
              ) : (
                <div className="piActions">
                  <button
                    title="更新题录、笔记与高亮"
                    disabled={busy}
                    onClick={() => sync(p)}
                  >
                    <RefreshCw size={15} />
                    同步
                  </button>
                  <button
                    title="保存为独立项目笔记"
                    onClick={() => makeNote(p)}
                  >
                    <NotebookPen size={16} />
                  </button>
                  <button
                    title="移除关联"
                    disabled={busy}
                    onClick={() => remove(p)}
                  >
                    <Link2Off size={15} />
                  </button>
                </div>
              )}
            </div>
            <small>
              {p.source === "original" && !library && (
                <span
                  className="piSource"
                  title={new Date(p.syncedAt).toLocaleString()}
                >
                  原库 · {new Date(p.syncedAt).toLocaleDateString()} 同步
                </span>
              )}
              {[p.authors, p.year, p.keywords].filter(Boolean).join(" · ") ||
                "题录待补充"}
            </small>
            {p.abstract && (
              <details data-part="abstract">
                <summary>摘要</summary>
                <p>{p.abstract}</p>
              </details>
            )}
            {!library && p.source === "original" ? (
              <details data-part="notes">
                <summary>阅读笔记</summary>
                <PaperEditor project={project} paper={p} />
              </details>
            ) : (
              p.notes && (
                <details data-part="notes">
                  <summary>阅读笔记</summary>
                  <p>{p.notes}</p>
                </details>
              )
            )}
            {!!p.highlights?.length && (
              <details data-part="highlights">
                <summary>高亮与批注 · {p.highlights.length}</summary>
                {p.highlights.map((h, k) => (
                  <blockquote
                    key={h.created_at ? h.id + "-" + h.created_at : k}
                  >
                    <div className="piHeading">
                      <button
                        onClick={() => openProjectPaper(project.id, p, h.page)}
                      >
                        第 {h.page} 页 <ArrowUpRight size={13} />
                      </button>
                      <button onClick={() => saveEvidence(p, h)}>
                        <Quote size={14} />
                        收为证据
                      </button>
                    </div>
                    {h.text}
                    {p.source === "original" ? (
                      <PaperEditor project={project} paper={p} mark={h} />
                    ) : (
                      h.note && <small>{h.note}</small>
                    )}
                  </blockquote>
                ))}
              </details>
            )}
            {!library && hasDraft(project, p) && (
              <small className="piPending">
                请展开笔记或批注核对未同步的草稿
              </small>
            )}
            {!library &&
              Object.entries(project.paperDrafts || {})
                .filter(
                  ([k, d]) =>
                    k.startsWith(p.key + "/") &&
                    k !== p.key + "/notes" &&
                    !p.highlights?.some(
                      (h) =>
                        k === p.key + "/" + h.id && h.created_at === d.created,
                    ),
                )
                .map(([k, d]) => (
                  <div className="piConflict" key={k}>
                    原高亮已移除，草稿保留在本机。<p>{d.text}</p>
                    <button
                      onClick={async () => {
                        if (await ask("删除此批注草稿？")) {
                          const drafts = { ...current().paperDrafts };
                          delete drafts[k];
                          patch(project.id, { paperDrafts: drafts });
                        }
                      }}
                    >
                      删除草稿
                    </button>
                  </div>
                ))}
          </article>
        );
      })}
      {results && library && results.total > 20 && (
        <div className="piPager">
          <button disabled={page === 1} onClick={() => next(page - 1)}>
            上一页
          </button>
          {page} / {Math.ceil(results.total / 20)}
          <button
            disabled={page * 20 >= results.total}
            onClick={() => next(page + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </div>
  );
}
