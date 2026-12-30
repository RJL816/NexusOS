import katex from "katex";
import "katex/dist/katex.min.css";
function MathBox({ value, display }) {
  try {
    const html = katex.renderToString(value, {
      displayMode: display,
      trust: false,
      maxSize: 12,
      maxExpand: 500,
      throwOnError: true,
      strict: "ignore",
    });
    const Tag = display ? "div" : "span";
    return (
      <Tag className="texMath" dangerouslySetInnerHTML={{ __html: html }} />
    );
  } catch {
    return <mark>检查公式　{value}</mark>;
  }
}
export default function Preview({ source }) {
  const clean = source.replace(/(?<!\\)%[^\n]*/g, "");
  const title = clean.match(/\\title\{(.*)\}/)?.[1];
  const body = (clean.split("\\begin{document}")[1] ?? clean).split(
    "\\end{document}",
  )[0];
  const refs = [...body.matchAll(/\\bibitem\{([^}]+)\}/g)].map((m) => m[1]);
  const plain = (s) =>
    s
      .replace(/\\([%$&#_{}])/g, "$1")
      .replaceAll("\\textbackslash{}", "\\")
      .replaceAll("\\textasciitilde{}", "~")
      .replaceAll("\\textasciicircum{}", "^");
  const tokens = body
    .replace(/\\begin\{thebibliography\}\{[^}]*\}/g, "\\section{参考文献}")
    .replaceAll("\\end{thebibliography}", "")
    .split(
      /(\\maketitle|\\(?:sub)?section\*?\{(?:\\.|[^{}])*\}|\\(?:cite|bibitem|textbf|emph)\{[^}]*\}|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\\begin\{equation\*?\}[\s\S]*?\\end\{equation\*?\}|(?<!\\)\$\$[\s\S]*?\$\$|(?<!\\)\$(?:\\.|[^$\n])+\$)/g,
    );
  return tokens.map((s, k) => {
    if (k % 2 === 0)
      return (
        <span key={k} style={{ whiteSpace: "pre-line" }}>
          {plain(s.replace(/^\n+|\n+$/g,""))}
        </span>
      );
    if (s === "\\maketitle") return <h1 key={k}>{plain(title || "")}</h1>;
    const value = s.slice(s.indexOf("{") + 1, -1);
    if (s.startsWith("\\section")) return <h2 key={k}>{plain(value)}</h2>;
    if (s.startsWith("\\subsection") || s.startsWith("\\textbf"))
      return <strong key={k}>{plain(value)}</strong>;
    if (s.startsWith("\\emph")) return <em key={k}>{plain(value)}</em>;
    if (/^\\(bibitem|cite)/.test(s))
      return (
        <span key={k} style={{ color: "#1167ac" }}>
          [
          {value
            .split(",")
            .map((v) => refs.indexOf(v.trim()) + 1 || "?")
            .join(", ")}
          ]{" "}
        </span>
      );
    const display =
      s.startsWith("\\[") || s.startsWith("$$") || s.startsWith("\\begin");
    const n = s.startsWith("$$") || s.startsWith("\\") ? 2 : 1;
    return (
      <MathBox
        key={k}
        display={display}
        value={
          s.startsWith("\\begin")
            ? s.replace(/\\(begin|end)\{equation\*?\}/g, "")
            : s.slice(n, -n)
        }
      />
    );
  });
}
