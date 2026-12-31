import { useDrawerFocus } from "./useDrawerFocus";
import {
  memo,
  useEffect,
  useRef,
  useState,
  useMemo,
  useDeferredValue,
} from "react";
import { S, active, item, patch, toast } from "./model";
import { rememberStudy } from "./learning";
import { blob } from "./storage";
import { B, I, toBoard, attach } from "./ui";
import { pairNote } from "./handout";
import { CaptureEvidence } from "./ResearchTools";
import workerURL from "pdfjs-dist/build/pdf.worker.min.mjs?url";

export const isSlides = (i) =>
  i?.format === "pptx" ||
  /\.pptx$/i.test(i?.name) ||
  i?.mime ===
    "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export async function pdfText(doc, n) {
  const page = await doc.getPage(n);
  const t = await page.getTextContent();
  return t.items
    .map((s) => (s.str ? s.str + (s.hasEOL ? "\n" : " ") : ""))
    .join("")
    .trim();
}

function useDocument(i, slides, preview = false, previewFile) {
  const [doc, set] = useState(null);
  const [error, fail] = useState("");
  useEffect(() => {
    let loading,
      stop = false,
      idle;
    const load = async () => {
      const file = previewFile || (await blob(i.id));
      if (stop) return;
      let d;
      if (slides) {
        const { openSlides } = await import("./slides");
        d = await openSlides(file);
      } else {
        const pdf = await import("pdfjs-dist");
        pdf.GlobalWorkerOptions.workerSrc = workerURL;
        const data = await file.arrayBuffer();
        if (stop) return;
        loading = pdf.getDocument({
          data,
          cMapUrl: new URL("./cmaps/", location.href).href,
          cMapPacked: true,
          standardFontDataUrl: new URL("./standard_fonts/", location.href).href,
          isEvalSupported: false,
        });
        d = await loading.promise;
      }
      if (stop) return;
      set(d);
      if (preview || (i.indexed && Array.isArray(i.pageLengths))) return;
      // Defer bulk text extraction so the active page renders first. Never keep
      // every page in memory just to populate the workspace search index.
      let size = 0,
        n = 1;
      const pages = [];
      async function index() {
        for (
          let batch = 0;
          batch < 5 && !stop && n <= d.numPages && size < 3000000;
          batch++, n++
        ) {
          try {
            const text = slides ? (await d.page(n)).text : await pdfText(d, n);
            pages.push(text.slice(0, 3000000 - size));
            size += text.length;
            if (!slides && item(i.id)?.page !== n && n !== 1)
              await d
                .getPage(n)
                .then((p) => p.cleanup())
                .catch(() => {});
          } catch {
            pages.push(""); // Keep matches aligned to the original page numbers.
          }
        }
        if (stop) return;
        if (n <= d.numPages && size < 3000000)
          idle = requestIdleCallback(index, { timeout: 700 });
        else if (item(i.id))
          patch(i.id, {
            text: pages.join("\n\n"),
            indexed: true,
            pageLengths: pages.map((t) => t.length),
            indexTruncated: size >= 3000000,
          });
      }
      idle = requestIdleCallback(index, { timeout: 400 });
    };
    load().catch(() => {
      if (!stop)
        fail(
          slides
            ? "课件无法读取，请检查是否为未加密的 .pptx 文件。"
            : "无法读取 PDF，请确认文件完整且未加密。",
        );
    });
    return () => {
      stop = true;
      if (idle) cancelIdleCallback(idle);
      loading?.destroy();
    };
  }, [i.id, slides, previewFile]);
  return { doc, error };
}

export function HandoutPeek({ i, previewFile, onPage, onSelectText }) {
  const slides = isSlides(i),
    { doc, error } = useDocument(i, slides, true, previewFile),
    pane = useRef(null);
  const [n, page] = useState(Number.isInteger(i.page) ? i.page : 1),
    [scale, zoom] = useState(i.scale || 1),
    [result, set] = useState(null);
  const total = doc?.numPages || 1,
    at = Math.max(1, Math.min(n, total));
  useEffect(() => {
    if (!doc) return;
    pane.current.scrollTop = 0;
    let gone = false;
    if (slides)
      doc
        .page(at)
        .then((content) => {
          if (!gone) set({ at, content });
        })
        .catch(() => {
          if (!gone) set({ at, error: true });
        });
    return () => {
      gone = true;
    };
  }, [doc, at]);
  useEffect(() => {
    if (doc && onPage) onPage({ doc, at, total, go: page, scale });
  }, [onPage, doc, at, total, scale]);
  if (!doc) return <p>{error || "正在打开课件…"}</p>;
  return (
    <div className="quickPaper col">
      <div className="line">
        <B
          t="预览上一页"
          n="ChevronLeft"
          disabled={at <= 1}
          fn={() => page(at - 1)}
        />
        {previewFile ? (
          <>
            第{" "}
            <input
              key={at}
              aria-label="跳转页码"
              inputMode="numeric"
              defaultValue={at}
              onFocus={(e) => e.target.select()}
              onBlur={(e) => {
                const value = Number(e.target.value);
                if (Number.isInteger(value) && value > 0 && value <= total)
                  page(value);
                else e.target.value = at;
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.target.blur();
                if (e.key === "Escape") {
                  e.stopPropagation();
                  e.target.value = at;
                  e.target.blur();
                }
              }}
            />{" "}
            / {total} 页
          </>
        ) : (
          <>
            第 {at} / {total} 页
          </>
        )}
        <B
          t="预览下一页"
          n="ChevronRight"
          disabled={at >= total}
          fn={() => page(at + 1)}
        />
        {previewFile && (
          <>
            <B
              n="Minus"
              t="缩小原文"
              disabled={scale <= 0.6}
              fn={() => zoom(Math.max(0.6, scale - 0.2))}
            />
            <B t="适应宽度" fn={() => zoom(1)}>
              {Math.round(scale * 100)}%
            </B>
            <B
              n="Plus"
              t="放大原文"
              disabled={scale >= 3}
              fn={() => zoom(Math.min(3, scale + 0.2))}
            />
          </>
        )}
      </div>
      <div className="handoutSheet flex scroll" ref={pane}>
        {slides ? (
          result?.at === at ? (
            result.error ? (
              "本页无法预览"
            ) : (
              <SlidePage
                page={at}
                doc={doc}
                content={result.content}
                scale={1}
              />
            )
          ) : (
            "载入中…"
          )
        ) : (
          <PDFPage
            doc={doc}
            page={at}
            scale={scale}
            pane={pane}
            onSelectText={onSelectText}
          />
        )}
      </div>
    </div>
  );
}
// Keep the canvas in physical pixels and the selectable text in CSS pixels.
function PDFText({ doc, page, scale, width, onSelectText }) {
  const ref = useRef(null);
  useEffect(() => {
    const node = ref.current;
    let stale = false,
      layer;
    async function render() {
      const [{ TextLayer }, source] = await Promise.all([
        import("pdfjs-dist"),
        doc.getPage(page),
      ]);
      if (stale) return;
      const factor =
        (scale * Math.max(160, width - 4)) /
        source.getViewport({ scale: 1 }).width;
      node.style.setProperty("--total-scale-factor", factor);
      layer = new TextLayer({
        container: node,
        textContentSource: source.streamTextContent(),
        viewport: source.getViewport({ scale: factor }),
      });
      await layer.render();
    }
    if (width)
      render().catch(() => {
        if (!stale) node.replaceChildren();
      });
    return () => {
      stale = true;
      layer?.cancel();
      node.replaceChildren();
    };
  }, [doc, page, scale, width]);
  return (
    <div
      ref={ref}
      className="pdfSelectable"
      onMouseUp={() => {
        const pick = window.getSelection();
        const text =
          pick &&
          ref.current.contains(pick.anchorNode) &&
          ref.current.contains(pick.focusNode)
            ? pick.toString().trim()
            : "";
        onSelectText(text ? { page, text } : null);
      }}
    />
  );
}
function PDFPage({ doc, page, scale, pane, onSelectText }) {
  const ref = useRef();
  const [width, size] = useState(0);
  const [error, fail] = useState(false);
  useEffect(() => {
    let t;
    const obs = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      clearTimeout(t);
      if (w) t = setTimeout(() => size(w), 100);
    });
    obs.observe(pane.current);
    return () => {
      clearTimeout(t);
      obs.disconnect();
    };
  }, [pane]);
  useEffect(() => {
    if (!width) return;
    let stop = false,
      job;
    const render = async () => {
      const p = await doc.getPage(page);
      if (stop) return;
      const c = ref.current;
      const base = p.getViewport({ scale: 1 });
      const visual = Math.max(160, width - 4) * scale;
      const factor = visual / base.width;
      // Keep HiDPI text sharp while bounding allocations on very large PDFs.
      const viewport = p.getViewport({
        scale: Math.min(
          factor * (devicePixelRatio || 1),
          Math.sqrt(12000000 / (base.width * base.height)),
          8192 / Math.max(base.width, base.height),
        ),
      });
      c.width = Math.max(1, Math.floor(viewport.width));
      c.height = Math.max(1, Math.floor(viewport.height));
      c.style.width = visual + "px";
      job = p.render({ canvasContext: c.getContext("2d"), viewport });
      await job.promise;
    };
    fail(false);
    render().catch(() => {
      if (!stop) fail(true);
    });
    return () => {
      stop = true;
      job?.cancel();
    };
  }, [width, doc, page, scale]);
  return (
    <>
      {error && <div>本页显示失败，请翻页或导出原件。</div>}
      {onSelectText ? (
        <div className="pdfSurface">
          <canvas ref={ref} aria-label={"PDF 第 " + page + " 页"} />
          <PDFText
            page={page}
            doc={doc}
            scale={scale}
            width={width}
            onSelectText={onSelectText}
          />
        </div>
      ) : (
        <canvas ref={ref} aria-label={"PDF 第 " + page + " 页"} />
      )}
    </>
  );
}

function SlidePage({ page, content, doc, scale }) {
  const [images, display] = useState([]);
  useEffect(() => {
    let stop = false,
      urls = [];
    doc.pictures(content.pictures).then((blobs) => {
      if (stop) return;
      urls = blobs.map((b) => URL.createObjectURL(b));
      display(urls);
    });
    return () => {
      stop = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [doc, content]);
  return (
    <div className="slidePaper" style={{ width: scale * 100 + "%" }}>
      <div className="slideHeader">
        <b>PPTX</b>
        <span>阅读版</span>
        <span className="flex" />
        <span>
          {page} / {doc.numPages}
        </span>
      </div>
      {content.title && <h2>{content.title}</h2>}
      {content.body.map((line, j) => (
        <p key={j}>{line}</p>
      ))}
      {images.length > 0 && (
        <div className={"slidePics" + (images.length > 1 ? " multi" : "")}>
          {images.map((image, j) => (
            <img
              key={image}
              src={image}
              alt={"课件插图 " + (j + 1)}
              loading="lazy"
            />
          ))}
        </div>
      )}
      {content.notes && (
        <div className="slideNotes">
          <b>讲者备注</b>
          {content.notes}
        </div>
      )}
      {!content.text && !content.pictures.length && (
        <p>本页未提取到文字或插图，请导出原件查看。</p>
      )}
      {content.pictures.length > 12 && (
        <small>本页展示前 12 张插图，完整内容请导出原件查看。</small>
      )}
    </div>
  );
}

function PageList({ i, page, count, go, searchRef, search, find, close }) {
  const [limit, expand] = useState(80);
  const query = useDeferredValue(search.trim().toLocaleLowerCase());
  const pages = useMemo(() => {
    if (!Array.isArray(i.pageLengths) || !i.indexed) return null;
    let cursor = 0;
    return i.pageLengths.map((length, k) => {
      const n = Number.isSafeInteger(length) && length > 0 ? length : 0;
      const text = i.text.slice(cursor, cursor + n);
      cursor += n + 2;
      return { n: k + 1, text, lower: text.toLocaleLowerCase() };
    });
  }, [i.text, i.pageLengths, i.indexed]);
  const hits = useMemo(
    () => (query ? pages?.filter((p) => p.lower.includes(query)) : pages),
    [pages, query],
  );
  function reset(val) {
    find(val);
    expand(80);
  }
  const cursor = hits?.findIndex((row) => row.n === page) ?? -1;
  const fresh = search.trim().toLocaleLowerCase() === query;
  const total = hits?.length ?? 0;
  const step = (delta) => {
    if (!fresh || !total) return;
    const next =
      cursor < 0
        ? delta > 0
          ? 0
          : total - 1
        : (cursor + delta + total) % total;
    go(hits[next].n);
  };
  const selected = useRef();
  useEffect(() => {
    selected.current?.scrollIntoView({ block: "nearest" });
  }, [page, query, pages]);
  const visible = hits?.slice(0, Math.max(limit, cursor + 12));
  return (
    <div className="col flex handoutDirectory">
      <div className="line pageSearch">
        <I n="Search" size={15} />
        <input
          type="search"
          placeholder="搜索全文"
          aria-label="搜索课件全文"
          title="搜索课件全文 · Ctrl + F"
          ref={searchRef}
          value={search}
          onChange={(e) => reset(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              if (search) reset("");
              else close();
              return;
            }
            if (
              ["Enter", "ArrowUp", "ArrowDown", "F3"].includes(e.key) &&
              !e.ctrlKey &&
              !e.altKey &&
              !e.metaKey
            ) {
              e.preventDefault();
              e.stopPropagation();
              step(e.key === "ArrowUp" || e.shiftKey ? -1 : 1);
            }
          }}
        />
      </div>
      {query && hits && (
        <div className="line pageMatches">
          <span className="flex" role="status">
            {cursor < 0
              ? "匹配 " + total + " 页"
              : cursor + 1 + " / " + total + " 页"}
          </span>
          <B
            t="上一处匹配 (Shift + Enter)"
            n="ChevronUp"
            disabled={!fresh || !total}
            fn={() => step(-1)}
          />
          <B
            t="下一处匹配 (Enter)"
            n="ChevronDown"
            disabled={!fresh || !total}
            fn={() => step(1)}
          />
        </div>
      )}
      <div className="scroll flex" key={query}>
        {!hits && <small>{count ? "正在索引课件…" : "暂无目录"}</small>}
        {hits?.length === 0 && <small>无匹配页</small>}
        {visible?.map((row) => {
          const at = query ? row.lower.indexOf(query) : 0;
          return (
            <button
              key={row.n}
              title={"跳转第 " + row.n + " 页"}
              aria-current={row.n === page ? "page" : undefined}
              ref={row.n === page ? selected : null}
              onClick={() => go(row.n)}
            >
              <span>{row.n}</span>
              <span className="ell">
                {query ? row.text.slice(Math.max(0, at - 6), at) : ""}
                {query && <mark>{row.text.slice(at, at + query.length)}</mark>}
                {query
                  ? row.text.slice(at + query.length, at + query.length + 42)
                  : row.text.split("\n", 1)[0].slice(0, 70) ||
                    "第 " + row.n + " 页"}
              </span>
            </button>
          );
        })}
        {!!hits && hits.length > visible.length && (
          <button onClick={() => expand(visible.length + 80)}>
            显示更多页
          </button>
        )}
        {i.indexTruncated && <small>索引仅包含前 300 万字</small>}
      </div>
    </div>
  );
}
export const HandoutReader = memo(function HandoutReader({ i, narrow }) {
  const [evidence, capture] = useState(null);
  const slides = isSlides(i);
  const { doc, error } = useDocument(i, slides);
  const [result, read] = useState(null),
    [scale, zoom] = useState(1),
    [mode, tab] = useState(slides ? 2 : 0),
    [side, toggle] = useState(!narrow),
    [jump, edit] = useState(false);
  const searchRef = useRef();
  const [paperQuery, searchFor] = useState("");
  function closeSide() {
    toggle(false);
    root.current
      ?.querySelector("[data-toggle-sidebar]")
      ?.focus({ preventScroll: true });
  }
  useEffect(() => rememberStudy(i.id), [i.id]);
  const pane = useRef(),
    root = useRef();
  useDrawerFocus(
    root,
    side && narrow,
    ":scope > .excerpts",
    ":scope > .col > .handoutSheet",
  );
  const count = doc?.numPages;
  const page = Math.max(
    1,
    Math.min(count || 1, Number.isInteger(i.page) ? i.page : 1),
  );
  const content = result?.page === page ? result.content : null;
  const text = content?.text || "";
  const pageError = result?.page === page && result.error;
  function go(n) {
    if (!count || n === page) return;
    if (!Number.isInteger(n) || n < 1 || n > count)
      return toast("请填写 1 至 " + count + " 之间的页码");
    patch(i.id, { page: n });
  }
  useEffect(() => toggle(!narrow), [narrow]);
  useEffect(() => {
    if (!doc) return;
    let stop = false;
    pane.current.scrollTo(0, 0);
    const load = slides
      ? doc.page(page)
      : pdfText(doc, page).then((text) => ({ text }));
    load
      .then((content) => {
        if (!stop) read({ page, content });
      })
      .catch(() => {
        if (!stop) read({ page, error: true });
      });
    return () => {
      stop = true;
    };
  }, [doc, page, slides]);
  useEffect(() => {
    function keys(e) {
      if (e.isComposing || e.defaultPrevented) return;
      if (
        active() === "paper" &&
        !S.overlay &&
        !S.dialog &&
        e.ctrlKey &&
        e.key.toLowerCase() === "f"
      ) {
        e.preventDefault();
        toggle(true);
        tab(2);
        requestAnimationFrame(() => searchRef.current?.select());
        return;
      }
      if (
        !count ||
        active() !== "paper" ||
        S.overlay ||
        S.dialog ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        e.target.closest?.("input,textarea,select,[contenteditable=true]")
      )
        return;
      const to = {
        ArrowLeft: page - 1,
        ArrowRight: page + 1,
        Home: 1,
        End: count,
      }[e.key];
      if (to && to <= count) {
        e.preventDefault();
        go(to);
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, [page, count]);
  function excerpt() {
    const sel = window.getSelection();
    if (
      sel?.anchorNode &&
      sel.focusNode &&
      root.current.contains(sel.anchorNode) &&
      root.current.contains(sel.focusNode) &&
      sel.anchorNode.parentElement?.closest(".extract,.slidePaper")
    )
      return sel.toString().trim() || text;
    return mode === 1 && side ? i.annotation || "" : text;
  }
  return (
    <div ref={root} className="split flex handoutReader">
      {evidence && (
        <CaptureEvidence paper={i} {...evidence} close={() => capture(null)} />
      )}
      <div className="col flex">
        <div className="bar handoutTools">
          <B
            n="ChevronLeft"
            t="上一页"
            disabled={page <= 1}
            fn={() => go(page - 1)}
          />
          {jump ? (
            <form
              className="pageForm"
              onSubmit={(e) => {
                e.preventDefault();
                go(Number(e.currentTarget.elements.number.value));
                edit(false);
              }}
            >
              <input
                name="number"
                type="text"
                inputMode="numeric"
                aria-label="输入页码"
                autoFocus
                defaultValue={page}
                onFocus={(e) => e.target.select()}
                onBlur={() => edit(false)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") edit(false);
                }}
              />
            </form>
          ) : (
            <B c="pageCount" t="跳转页码" disabled={!doc} fn={() => edit(true)}>
              {page} / {count || "…"}
            </B>
          )}
          <B
            n="ChevronRight"
            t="下一页"
            disabled={!count || page >= count}
            fn={() => go(page + 1)}
          />
          <div className="flex" />
          <B
            n="Minus"
            t="缩小"
            disabled={scale <= 0.6}
            fn={() => zoom(Math.max(0.6, scale - 0.2))}
          />
          <B c="handoutZoom" t="适应宽度" fn={() => zoom(1)}>
            {Math.round(scale * 100)}%
          </B>
          <B
            n="Plus"
            t="放大"
            disabled={scale >= 3}
            fn={() => zoom(Math.min(3, scale + 0.2))}
          />
          <div className="flex" />
          <B
            n="Quote"
            t="摘录到笔记"
            c="handoutClip"
            disabled={!content && !pageError}
            onMouseDown={(e) => e.preventDefault()}
            fn={() => pairNote(i, { page, text: excerpt() })}
          >
            <span>摘录</span>
          </B>
          <B
            n="FlaskConical"
            t="收进课题 · 保存文献证据"
            disabled={!doc}
            onMouseDown={(e) => e.preventDefault()}
            fn={() =>
              capture(
                evidence
                  ? null
                  : { page, excerpt: mode === 1 && side ? text : excerpt() },
              )
            }
          />
          <B
            n="PanelRight"
            t={side ? "收起阅读侧栏" : "显示阅读侧栏"}
            c={side ? "sel" : ""}
            aria-pressed={side}
            aria-expanded={side}
            data-toggle-sidebar=""
            fn={() => toggle(!side)}
          />
        </div>
        <div className="pdf flex scroll handoutSheet" ref={pane}>
          {error ? (
            <div className="handoutStatus">{error}</div>
          ) : !doc ? (
            <div className="handoutStatus">正在读取…</div>
          ) : slides ? (
            content ? (
              <SlidePage
                key={page}
                doc={doc}
                page={page}
                content={content}
                scale={scale}
              />
            ) : pageError ? (
              "无法读取此页，请导出原件查看。"
            ) : (
              "正在读取…"
            )
          ) : (
            <PDFPage doc={doc} page={page} scale={scale} pane={pane} />
          )}
        </div>
      </div>
      {side && (
        <aside
          className="col excerpts"
          aria-label="阅读侧栏"
          onKeyDown={(e) => {
            if (
              e.key === "Escape" &&
              !e.nativeEvent.isComposing &&
              !e.defaultPrevented
            ) {
              e.preventDefault();
              e.stopPropagation();
              closeSide();
            }
          }}
        >
          <div className="bar handoutAside">
            <B
              aria-pressed={mode === 2}
              c={mode === 2 ? "sel" : ""}
              fn={() => tab(2)}
            >
              目录
            </B>
            <B
              aria-pressed={mode === 0}
              c={mode === 0 ? "sel" : ""}
              fn={() => tab(0)}
            >
              本页原文
            </B>
            <B
              aria-pressed={mode === 1}
              c={mode === 1 ? "sel" : ""}
              fn={() => tab(1)}
            >
              批注
            </B>
            <div className="flex" />
            {narrow && <B t="关闭侧栏" n="X" fn={closeSide} />}
          </div>
          {mode === 2 ? (
            <PageList
              search={paperQuery}
              find={searchFor}
              close={closeSide}
              searchRef={searchRef}
              i={i}
              page={page}
              count={count}
              go={(n) => {
                go(n);
                if (narrow) toggle(false);
              }}
            />
          ) : mode === 1 ? (
            <textarea
              className="flex write"
              value={i.annotation || ""}
              placeholder="记录整份资料的阅读想法…"
              onChange={(e) => patch(i.id, { annotation: e.target.value })}
            />
          ) : (
            <div key={page} className="flex scroll extract">
              {text ||
                (!content && !pageError && !error
                  ? "正在提取文字…"
                  : "此页暂无可提取文字")}
            </div>
          )}
          <div
            className="bar handoutActions"
            onMouseDown={(e) => e.preventDefault()}
          >
            <B
              n="Shapes"
              fn={() => toBoard(i, i.name + " · p." + page + "\n" + excerpt())}
            >
              到画布
            </B>
            <B n="Sparkles" fn={() => attach(null, excerpt())}>
              询问 AI
            </B>
          </div>
        </aside>
      )}
    </div>
  );
});
