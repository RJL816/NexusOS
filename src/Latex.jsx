import {
  useRef,
  useState,
  useDeferredValue,
  useEffect,
  lazy,
  Suspense,
} from "react";
import {
  Download,
  LoaderCircle,
  Play,
  Square,
  FileText,
  Eye,
} from "lucide-react";
import { patch, ask } from "./model";
import { saveAs } from "./storage";
import "./texPdf.css";
const Preview = lazy(() => import("./TexPreview"));
const Pdf = lazy(() =>
  import("./handoutReader").then((m) => ({ default: m.HandoutPeek })),
);
function escape(s) {
  return String(s).replace(
    /[\\#$%&_{}~^]/g,
    (c) =>
      ({
        "\\": "\\textbackslash{}",
        "~": "\\textasciitilde{}",
        "^": "\\textasciicircum{}",
      })[c] || "\\" + c,
  );
}
function results(i, rows) {
  return (
    rows
      .map(
        (r) =>
          escape(
            r.name + " (" + (i.metric || "Accuracy") + ", n=" + r.n + ") ",
          ) +
          r.stats.replace("±", "$\\pm$") +
          "。",
      )
      .join("\n\n") + "\n\n"
  );
}
function template(i, rows) {
  return (
    "\\documentclass[UTF8]{ctexart}\n\\usepackage{amsmath}\n\\title{" +
    escape(i.name) +
    "}\n\\author{}\n\\date{}\n\\begin{document}\n\\maketitle\n\n\\section{研究问题}\n" +
    escape(i.text || "") +
    "\n\n\\section{方法}\n\\[\n\\bar{x}=\\frac{1}{n}\\sum_{j=1}^{n}x_j\n\\]\n\n\\section{结果}\n" +
    results(i, rows) +
    "\\section{讨论}\n" +
    escape(i.conclusion || "") +
    "\n\n\\end{document}\n"
  );
}
function cursor(source, el) {
  const start = source.indexOf("\\begin{document}"),
    end = source.search(/\\(?:end\{document\}|begin\{thebibliography\})/);
  const min = start < 0 ? 0 : start + 16;
  if (el.selectionStart < min) {
    const title = source.indexOf("\\maketitle", min);
    if (title >= 0) return title + 10;
  }
  return Math.max(
    min,
    Math.min(end < 0 ? source.length : end, el.selectionStart),
  );
}
function cite(p, source, el, save) {
  const key =
    "ref" +
    Array.from(p.key).reduce(
      (n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0,
      2166136261,
    );
  const entry =
    "\\bibitem{" +
    key +
    "} " +
    escape([p.authors, p.title, p.year, p.doi].filter(Boolean).join(". ")) +
    "\n";
  const token = "\\cite{" + key + "}";
  const pos = cursor(source, el);
  let next = source.slice(0, pos) + token + source.slice(pos);
  if (!source.includes("\\bibitem{" + key + "}")) {
    const end = next.lastIndexOf("\\end{thebibliography}"),
      doc = next.lastIndexOf("\\end{document}");
    const at = end >= 0 ? end : doc >= 0 ? doc : next.length;
    next =
      next.slice(0, at) +
      (end >= 0
        ? entry
        : "\n\\begin{thebibliography}{99}\n" +
          entry +
          "\\end{thebibliography}\n") +
      next.slice(at);
  }
  save(next);
  el.focus();
  requestAnimationFrame(() =>
    el.setSelectionRange(pos + token.length, pos + token.length),
  );
}
export function Latex({ i, rows }) {
  const editor = useRef(),
    preview = useRef(),
    [size, resize] = useState(50);
  const source = i.latex ?? template(i, rows);
  const deferred = useDeferredValue(source);
  const [pdf, setPdf] = useState(null),
    [result, setResult] = useState(null),
    [mode, choose] = useState("live"),
    [busy, setBusy] = useState(false);
  const running = useRef(null),
    trusted = useRef(false);
  function stop() {
    if (running.current)
      window.desktop("tex:stop", { id: running.current }).catch(() => {});
  }
  useEffect(
    () => () => {
      stop();
      running.current = null;
    },
    [],
  );
  async function compile() {
    if (!window.desktop || running.current || !source.trim()) return;
    if (!trusted.current) {
      const consent = await ask(
        "在本机运行 XeLaTeX？",
        null,
        "请先核对源码，只编译可信文档。编译使用本机环境，在临时目录执行两遍，禁用 Shell 命令并限制文件访问。此编辑页内再次手动编译将不再询问。",
      );
      if (!consent || !editor.current || editor.current.value !== source)
        return;
      trusted.current = true;
    }
    const id = (running.current = crypto.randomUUID());
    setBusy(true);
    setResult(null);
    try {
      const r = await window.desktop("tex:compile", { id, source });
      if (running.current !== id) return;
      if (!r?.bytes) {
        setResult({
          source,
          error: r?.error || "未生成 PDF",
          line: r?.line,
          detail: r?.detail,
        });
        return;
      }
      const file = new Blob([r.bytes], { type: "application/pdf" });
      setPdf({ id, file, source });
      choose(
        editor.current?.closest(".projectBody")?.clientWidth < 720
          ? "read"
          : "pdf",
      );
      setResult({ source, detail: r.detail });
    } catch {
      if (running.current === id)
        setResult({ source, error: "编译服务未响应，请重试。" });
    } finally {
      if (running.current === id) {
        running.current = null;
        setBusy(false);
      }
    }
  }
  function locate(n) {
    if (mode === "read") choose("pdf");
    const el = editor.current;
    const lines = source.split("\n");
    const start = lines.slice(0, n - 1).reduce((a, s) => a + s.length + 1, 0);
    el.focus();
    el.setSelectionRange(start, start + (lines[n - 1]?.length || 0));
    el.scrollTop = Math.max(
      0,
      (n - 1) * parseFloat(getComputedStyle(el).lineHeight) -
        el.clientHeight / 3,
    );
  }
  function save(latex) {
    patch(i.id, { latex });
  }
  function insert(text) {
    const el = editor.current,
      at = cursor(source, el);
    save(
      source.slice(0, at) +
        text +
        source.slice(at === el.selectionStart ? el.selectionEnd : at),
    );
    el.focus();
    requestAnimationFrame(() =>
      el.setSelectionRange(at + text.length, at + text.length),
    );
  }
  return (
    <div className={"prPage texPage" + (mode === "read" ? " texReading" : "")}>
      <div className="prHead">
        <div className="flex">
          <small>{i.name}</small>
          <h2>LaTeX</h2>
        </div>
        <button onClick={() => saveAs(source, i.name + ".tex")}>
          <Download size={15} />
          导出 .tex
        </button>
        {pdf && (
          <button
            disabled={source !== pdf.source || busy}
            title={
              source !== pdf.source ? "源码已修改，请重新编译" : "保存最新 PDF"
            }
            onClick={() => saveAs(pdf.file, i.name + ".pdf")}
          >
            <Download size={15} />
            导出 PDF
          </button>
        )}
        {window.desktop && (
          <button
            className="prPrimary"
            disabled={!busy && !source.trim()}
            title={busy ? "停止编译" : "使用本机 XeLaTeX 编译 · Ctrl + Enter"}
            onClick={busy ? stop : compile}
          >
            {busy ? (
              <>
                <Square size={13} />
                停止编译
              </>
            ) : (
              <>
                <Play size={14} />
                编译 PDF
              </>
            )}
          </button>
        )}
      </div>
      <div className="texTools">
        <button onClick={() => insert("\\section{新章节}\n")}>章节</button>
        <button onClick={() => insert("\n\\[ x = y \\]\n")}>公式</button>
        <button
          onClick={() => insert(results(i, rows))}
          disabled={!rows.length}
        >
          实验结果
        </button>
        <select
          aria-label="插入论文引用"
          value=""
          onChange={(e) =>
            cite(i.papers[e.target.value], source, editor.current, save)
          }
        >
          <option value="" disabled>
            插入引用 · {i.papers?.length || 0}
          </option>
          {i.papers?.map((p, j) => (
            <option key={p.key} value={j}>
              {p.title}
            </option>
          ))}
        </select>
        <div className="flex" />
        <div className="texTabs">
          <button aria-pressed={mode === "live"} onClick={() => choose("live")}>
            <Eye size={14} />
            即时预览
          </button>
          <button
            aria-pressed={mode === "pdf"}
            disabled={!pdf}
            onClick={() => choose("pdf")}
          >
            <FileText size={14} />
            PDF
          </button>
          {pdf && (
            <button
              aria-pressed={mode === "read"}
              onClick={() => choose(mode === "read" ? "pdf" : "read")}
            >
              {mode === "read" ? "返回双栏" : "单页阅读"}
            </button>
          )}
        </div>
      </div>
      <div className="texFeedback" role="status">
        {busy ? (
          <>
            <LoaderCircle className="texSpin" size={14} />
            XeLaTeX 排版中…
          </>
        ) : result?.error && source === result.source ? (
          <>
            <strong>{result.error}</strong>
            {result.line && (
              <button onClick={() => locate(result.line)}>
                定位第 {result.line} 行
              </button>
            )}
          </>
        ) : pdf ? (
          pdf.source === source ? (
            "已编译 · XeLaTeX"
          ) : (
            "源码已修改 · PDF 为上次结果，请重新编译"
          )
        ) : window.desktop ? (
          "即时预览支持常用语法 · Ctrl + Enter 编译完整 PDF"
        ) : (
          "在桌面版使用 XeLaTeX 编译 PDF"
        )}
        {result?.detail && source === result.source && (
          <details>
            <summary>{result.error ? "错误详情" : "排版提示"}</summary>
            <pre>{result.detail}</pre>
          </details>
        )}
      </div>
      <div className="texGrid" style={{ "--tex": size + "%" }}>
        <textarea
          className="texCode"
          ref={editor}
          aria-label="LaTeX 源码"
          spellCheck={false}
          onKeyDown={(e) => {
            if (
              (e.ctrlKey || e.metaKey) &&
              e.key === "Enter" &&
              window.desktop
            ) {
              e.stopPropagation();
              e.preventDefault();
              if (!busy) compile();
            }
          }}
          onScroll={(e) => {
            const { scrollHeight, scrollTop, clientHeight } = e.currentTarget;
            const out = preview.current;
            if (out)
              out.scrollTop =
                ((out.scrollHeight - out.clientHeight) * scrollTop) /
                Math.max(1, scrollHeight - clientHeight);
          }}
          value={source}
          onChange={(e) => save(e.target.value)}
        />
        <button
          className="texHandle"
          aria-label="拖动调整双栏宽度"
          title="拖动调整双栏宽度，双击复位"
          onDoubleClick={() => resize(50)}
          onKeyDown={(e) => {
            if (["ArrowLeft", "ArrowRight"].includes(e.key))
              resize(
                Math.max(
                  30,
                  Math.min(70, size + (e.key === "ArrowLeft" ? -2 : 2)),
                ),
              );
          }}
          onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const rect = e.currentTarget.parentElement.getBoundingClientRect();
            resize(
              Math.max(
                30,
                Math.min(70, (100 * (e.clientX - rect.left)) / rect.width),
              ),
            );
          }}
        />
        {mode !== "live" && pdf ? (
          <article className="texPaper">
            <Suspense fallback="正在渲染 PDF…">
              <Pdf
                key={pdf.id}
                i={{ id: pdf.id, mime: "application/pdf" }}
                previewFile={pdf.file}
              />
            </Suspense>
          </article>
        ) : (
          <article ref={preview} className="texPreview">
            <Suspense fallback="排版中…">
              <Preview source={deferred} />
            </Suspense>
          </article>
        )}
      </div>
    </div>
  );
}
