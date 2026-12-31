import { useEffect, useRef, useState } from "react";
import {
  PanelRight,
  Quote,
  Search,
  BookMarked,
  X,
  ArrowUpRight,
  Check,
  Save,
} from "lucide-react";
import { active, S, patch, item, trashed, toast, day, uid } from "./model";
import { rememberPage } from "./workTrail";
import { HandoutPeek, pdfText } from "./handoutReader";
import { PaperEditor } from "./PaperAutosync";
import "./companion.css";

const norm = (s) => s.replace(/\s+/g, " ").trim().toLowerCase();
function FindPaper({ page, search }) {
  const [query, edit] = useState(""),
    [state, report] = useState({});
  const term = norm(query);
  const cache = useRef(new Map());
  useEffect(() => {
    if (!term || !page) return;
    let stop = false;
    const timer = setTimeout(async () => {
      const hits = [];
      let size = 0,
        missing = 0;
      for (let n = 1; n <= page.total && !stop; n++) {
        let text = cache.current.get(n);
        if (text == null) {
          try {
            text = (await pdfText(page.doc, n)).replace(/\s+/g, " ");
            if (cache.current.size < 120) cache.current.set(n, text);
          } catch {
            missing++;
            text = "";
          }
        }
        if (stop) return;
        const pos = text.toLowerCase().indexOf(term);
        if (pos >= 0)
          hits.push({
            n,
            s: text.slice(Math.max(0, pos - 26), pos + term.length + 52),
          });
        size += text.length;
        const capped = (size >= 5000000 || n >= 1000) && n < page.total;
        if (n === 1 || n % 6 === 0 || n === page.total || capped) {
          report({ term, hits: [...hits], n, missing, capped });
          if (capped) return;
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
    }, 200);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [term, page?.doc]);
  const ready = state.term === term;
  return (
    <>
      <div className="crSearch">
        <Search size={15} />
        <input
          ref={search}
          aria-label="查找 PDF 全文"
          placeholder="查找全文  Ctrl F"
          value={query}
          onChange={(e) => edit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              edit("");
            }
            if (e.key === "Enter" && ready && state.hits.length) {
              e.preventDefault();
              page.go(
                (state.hits.find((h) => h.n > page.at) || state.hits[0]).n,
              );
            }
          }}
        />
        {query && (
          <button aria-label="清除查找" onClick={() => edit("")}>
            <X size={14} />
          </button>
        )}
      </div>
      {term && (
        <section className="crHits">
          <small role="status">
            {ready
              ? (state.capped
                  ? "仅搜索前 " + state.n + " 页 · "
                  : state.n < page.total
                    ? "正在搜索 " + state.n + " / " + page.total + " · "
                    : "") +
                state.hits.length +
                " 页匹配" +
                (state.missing ? " · " + state.missing + " 页不可读取" : "")
              : "正在查找…"}
          </small>
          {ready &&
            state.hits.map((h) => (
              <button
                key={h.n}
                aria-current={h.n === page.at ? "page" : undefined}
                onClick={() => page.go(h.n)}
              >
                <b>第 {h.n} 页</b>
                <span>{h.s}</span>
              </button>
            ))}
          {ready && !state.hits.length && state.n === page.total && (
            <p>可搜索 PDF 文字层，扫描图片需手动翻页。</p>
          )}
        </section>
      )}
    </>
  );
}
function Clip({ paperRef, project, page, title, selection, dismiss }) {
  const { key, id } = paperRef;
  const draft = project.paperClips?.find((r) => r.key === key);
  const localNote = draft?.note || "",
    quote = draft?.quote || "",
    n = draft?.page || page.at;
  const [saved, mark] = useState(null);
  const form = useRef(null);
  function change(changes) {
    const cur = item(project.id);
    if (!cur || trashed(cur)) return;
    const existing = cur.paperClips || [];
    const next = {
      key,
      page: page.at,
      note: "",
      quote: "",
      ...existing.find((r) => r.key === key),
      ...changes,
    };
    const paperClips = existing.filter((r) => r.key !== key);
    if (next.quote || next.note) paperClips.unshift(next);
    patch(cur.id, { paperClips });
    mark(null);
  }
  useEffect(() => {
    if (!selection) return;
    if (n !== selection.page && draft) return;
    if (quote) return;
    change({ quote: selection.text.slice(0, 6000), page: selection.page });
    dismiss();
    form.current?.querySelector("textarea:last-of-type")?.focus();
  }, [selection]);
  function save(e) {
    e.preventDefault();
    const cur = item(project.id);
    if (!cur || trashed(cur)) return;
    const rows = cur.evidence || [],
      note = localNote.trim();
    if (
      rows.some(
        (r) =>
          r.paperRef?.key === key &&
          r.page === n &&
          norm(r.quote || "") === norm(quote) &&
          norm(r.note || "") === norm(note),
      )
    )
      return toast("这条证据已经在项目里");
    const row = {
      id: uid(),
      title,
      paperRef: { key, id },
      page: n,
      note,
      quote: quote.trim(),
      date: day(),
    };
    patch(cur.id, {
      evidence: [row, ...rows],
      paperClips: (cur.paperClips || []).filter((r) => r.key !== key),
    });
    mark(n);
  }
  return (
    <form className="crForm" ref={form} onSubmit={save}>
      <div className="crHeading">
        <h3>项目证据</h3>
        <button type="button" onClick={() => page.go(n)}>
          第 {n} 页
        </button>
      </div>
      <small className="crProject" title={project.name}>
        存入「{project.name}」
      </small>
      {selection && (
        <div className="crPending">
          <span>已有未保存的摘录，先处理第 {n} 页草稿。</span>
          <button type="button" onClick={dismiss}>
            取消选段
          </button>
        </div>
      )}
      <textarea
        rows={3}
        maxLength={6000}
        aria-label="证据选段"
        placeholder="在 PDF 中选取文字，或粘贴原文"
        value={quote}
        onChange={(e) => change({ quote: e.target.value })}
      />
      <textarea
        rows={2}
        aria-label="项目证据解读"
        placeholder="写下判断、适用条件或疑问…"
        value={localNote}
        onChange={(e) => change({ note: e.target.value })}
        onKeyDown={(e) => {
          if (e.ctrlKey && e.key === "Enter" && !e.nativeEvent.isComposing)
            save(e);
        }}
      />
      <div className="crSave">
        {draft ? (
          <>
            <small>草稿已留在本机</small>
            <button
              type="button"
              onClick={() => {
                change({ quote: "", note: "" });
                dismiss();
              }}
            >
              清空
            </button>
          </>
        ) : saved ? (
          <small role="status">
            <Check size={13} />
            已保存第 {saved} 页
          </small>
        ) : (
          <small>可只记录页码</small>
        )}
        <button type="submit" title="保存到项目  Ctrl + Enter">
          <Save size={14} />
          保存证据
        </button>
      </div>
    </form>
  );
}
export function CompanionReader({ project, paperRef, width, title, file }) {
  const [page, setPage] = useState(null),
    [manual, override] = useState(null),
    [selection, select] = useState(null),
    [capture, pick] = useState(null);
  const search = useRef(null);
  const show = manual ?? width >= 950;
  const paper = project?.papers?.find((p) => p.key === paperRef.key);
  const entries = (project?.evidence || []).filter(
    (e) => e.paperRef?.key === paperRef.key,
  );
  const highlights = paper?.highlights || [];
  useEffect(() => {
    if (page && project && S.cfg.rememberWork !== false)
      rememberPage(project.id, paperRef.key, page.at);
    select(null);
  }, [page?.at]);
  useEffect(() => {
    const keyboard = (e) => {
      if (
        active() !== "insight" ||
        S.dialog ||
        S.overlay ||
        e.isComposing ||
        !page
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        override(true);
        requestAnimationFrame(() => {
          search.current?.focus();
          search.current?.select();
        });
        return;
      }
      if (
        e.target.closest?.("textarea,input,select,[contenteditable=true]") ||
        e.ctrlKey ||
        e.altKey ||
        e.shiftKey ||
        e.metaKey
      )
        return;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        page.go(
          Math.max(
            1,
            Math.min(page.total, page.at + (e.key === "ArrowLeft" ? -1 : 1)),
          ),
        );
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [page]);
  return (
    <>
      <div className="crTop" data-page={page?.at}>
        <strong className="ell flex" title={title}>
          {title}
        </strong>
        {project && selection && selection.page === page?.at && (
          <button
            className="crCapture"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (selection.text.length > 6000)
                return toast("请缩短选段至 6000 字以内");
              override(true);
              pick(selection);
              select(null);
              window.getSelection()?.removeAllRanges();
            }}
          >
            <Quote size={15} />
            摘录选段
          </button>
        )}
        <button
          aria-label="论文伴读"
          aria-expanded={show}
          onClick={() => override(!show)}
          title="查找全文、摘录与阅读笔记"
        >
          <PanelRight size={16} />
          伴读
        </button>
      </div>
      <div className="crMain">
        <HandoutPeek
          previewFile={file}
          i={{ id: paperRef.key, page: paperRef.page }}
          onPage={setPage}
          onSelectText={select}
        />
        {show && page && (
          <aside className="crAside scroll">
            <div className="crTools">
              <FindPaper page={page} search={search} />
              <button
                className="crHide"
                aria-label="收起伴读"
                onClick={() => override(false)}
              >
                <X size={15} />
              </button>
            </div>
            {project && (
              <Clip
                paperRef={paperRef}
                project={project}
                page={page}
                title={title}
                selection={capture}
                dismiss={() => pick(null)}
              />
            )}
            {paper && (
              <section className="crNotes">
                <div className="crHeading">
                  <h3>
                    <BookMarked size={15} />
                    原库笔记
                  </h3>
                  <small>
                    {project.paperPaused ? "已暂停同步" : "编辑后同步至原库"}
                  </small>
                </div>
                <PaperEditor project={project} paper={paper} />
              </section>
            )}
            {!!(entries.length + highlights.length) && (
              <section className="crList">
                <div className="crHeading">
                  <h3>摘录与高亮</h3>
                  <small>
                    {entries.length} 条证据 · {highlights.length} 条高亮
                  </small>
                </div>
                {[
                  ...entries.map((r) => ({ ...r, type: "证据" })),
                  ...highlights.map((h) => ({
                    ...h,
                    type: "高亮",
                    quote: h.text,
                  })),
                ]
                  .sort((a, b) => a.page - b.page)
                  .map((r, k) => (
                    <button
                      key={r.type + (r.id || k)}
                      onClick={() => page.go(r.page)}
                      aria-current={r.page === page.at ? "page" : undefined}
                    >
                      <b>
                        {r.type} · 第 {r.page} 页<ArrowUpRight size={13} />
                      </b>
                      {r.quote && <span>{r.quote}</span>}
                      {r.note && <small>{r.note}</small>}
                    </button>
                  ))}
              </section>
            )}
          </aside>
        )}
      </div>
    </>
  );
}
