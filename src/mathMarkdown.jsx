import { useLayoutEffect, useRef } from "react";
import { noteChecks } from "./noteChecks";
import { Marked } from "marked";
import DOMPurify from "dompurify";
import katex from "katex";
import "katex/dist/katex.min.css";
import "./mathMarkdown.css";

// Let the Markdown lexer skip code fences, code spans and escaped dollars.
// Inline delimiters hug the expression. A following digit means a new price.
const inline = /^\$(?![\s$])((?:\\[^\n]|[^\\$\n])+)(?<!\s)\$(?![\d$])/;
const display =
  /^ {0,3}\$\$(?!\$)((?:\\[^\n]|[^\\$]|\\(?=\n))+)\$\$[ \t]*(?:\n|$)/;

function mathFragment(text, notes, policy, checklist) {
  const checks = noteChecks(text, checklist);
  const formulas = new Map();
  const prefix = crypto.randomUUID();
  function extension(block) {
    const name = block ? "displayEquation" : "inlineEquation";
    return {
      name,
      level: block ? "block" : "inline",
      start(src) {
        return block ? src.search(/^ {0,3}\$\$/m) : src.indexOf("$");
      },
      tokenizer(src) {
        const match = (block ? display : inline).exec(src);
        if (!match || !match[1].trim()) return;
        const tex = match[1].trim();
        if (
          !block &&
          (/^\d[\d.,]*$/.test(tex) || /^\d[\d.,]*\s+[\p{L}]/u.test(tex))
        )
          return;
        return { type: name, raw: match[0], tex, block };
      },
      renderer(token) {
        const key = prefix + "-" + formulas.size;
        formulas.set(key, token);
        return "<i>" + key + "</i>";
      },
    };
  }
  const parser = new Marked({
    breaks: notes,
    extensions: [extension(true), extension(false)],
    renderer: { checkbox: checks.checkbox },
  });
  const fragment = DOMPurify.sanitize(parser.parse(text), {
    ...policy,
    RETURN_DOM_FRAGMENT: true,
  });
  // Only replace markers produced during this parse. User HTML never enters
  // KaTeX's generated subtree or receives an expanded sanitizer allowlist.
  for (const marker of fragment.querySelectorAll("i")) {
    const token = formulas.get(marker.textContent);
    if (!token) continue;
    if (marker.closest("pre,code") || token.tex.length > 12000) {
      marker.replaceWith(token.raw);
      continue;
    }
    const slot = document.createElement("span");
    slot.className = token.block ? "noteEquation display" : "noteEquation";
    try {
      katex.render(token.tex, slot, {
        trust: false,
        displayMode: token.block,
        throwOnError: true,
        maxSize: 12,
        maxExpand: 500,
        strict: "ignore",
      });
    } catch {
      slot.classList.add("invalid");
      slot.title = "公式语法不完整，已保留原文";
      slot.textContent = token.raw;
    }
    marker.replaceWith(slot);
  }
  checks.mount(fragment, parser);
  return fragment;
}

export default function MathMarkdown({ text, notes, policy, checklist }) {
  const root = useRef(null);
  useLayoutEffect(() => {
    root.current.replaceChildren(mathFragment(text, notes, policy, checklist));
  }, [text, notes, policy, checklist]);
  return <div className="markdown" ref={root} />;
}
