import { useRef, useState, useDeferredValue } from "react";
import { Download } from "lucide-react";
import { patch } from "./model";
import { saveAs } from "./storage";
import { lazy, Suspense } from "react";
const Preview = lazy(() => import("./TexPreview"));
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
    <div className="prPage texPage">
      <div className="prHead">
        <div className="flex">
          <small>{i.name}</small>
          <h2>LaTeX</h2>
        </div>
        <button
          className="prPrimary"
          onClick={() => saveAs(source, i.name + ".tex")}
        >
          <Download size={15} />
          导出 .tex
        </button>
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
        <small>本地预览常用语法 · 完整排版用 XeLaTeX</small>
      </div>
      <div className="texGrid" style={{ "--tex": size + "%" }}>
        <textarea
          className="texCode"
          ref={editor}
          aria-label="LaTeX 源码"
          spellCheck={false}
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
        <article ref={preview} className="texPreview">
          <Suspense fallback="排版中…">
            <Preview source={deferred} />
          </Suspense>
        </article>
      </div>
    </div>
  );
}
