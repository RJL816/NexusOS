import { useState } from "react";
import { marked } from "marked";
import { B, I } from "./ui";
import { S, item, patch, currentSpace } from "./model";
import { makeCard } from "./learning";
import { cell } from "./notebookFormat";

const templates = [
  {
    name: "康奈尔课堂笔记",
    hint: "提问、课堂记录与课后小结",
    icon: "GraduationCap",
    text: `## 本节问题

- 这节课要解决什么问题？

## 课堂记录

| 线索与提问 | 要点与例子 |
| --- | --- |
| 关键概念 | |
| 如何应用 | |

## 课后小结

用自己的话写下最重要的三个要点。

## 温习清单

- [ ] 遮住笔记，回答本节问题
- [ ] 把容易忘记的知识点做成复习卡
`,
  },
  {
    name: "Python 实验记录",
    hint: "目标、可运行的代码与实验结论",
    icon: "CodeXml",
    text: `## 实验目标

比较样本均值与单个观测值。

## 实验代码

~~~python
scores = [72, 83, 90, 85]
mean = sum(scores) / len(scores)
print(f"平均分为 {mean:.1f}")
~~~

## 观察与解释

修改其中一个数值，均值会怎样变化？

## 下一步

- [ ] 试试长度不同的样本
`,
  },
  {
    name: "错题复盘",
    hint: "还原思路，记录错因与解法",
    icon: "RotateCw",
    text: `## 题目与出处

## 我的思路

## 错因

> 哪一步偏离了题意？

## 正确解法

1. 

## 再做一遍

- [ ] 独立完成
- [ ] 说清容易出错的那一步
`,
  },
];

export function NoteTemplates({ parent, create }) {
  return (
    <>
      <b>从模板新建</b>
      <small className="ell">保存到 {item(parent)?.name || "桌面"}</small>
      {templates.map((t) => (
        <button
          className="line templateChoice"
          key={t.name}
          onClick={() => create(t)}
        >
          <I n={t.icon} size={21} />
          <span>
            {t.name}
            <small>{t.hint}</small>
          </span>
        </button>
      ))}
    </>
  );
}

export const noteTags = (note) =>
  Array.isArray(note?.tags)
    ? note.tags.filter((tag) => typeof tag === "string")
    : [];

export function NoteTags({ note, close }) {
  const [value, set] = useState(noteTags(note).join(" "));
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        patch(note.id, {
          tags: [...new Set(value.split(/[\s,#，、]+/).filter(Boolean))],
        });
        close();
      }}
    >
      <b>编辑标签</b>
      <input
        autoFocus
        value={value}
        aria-label="笔记标签"
        placeholder="高数 期中复习"
        onChange={(e) => set(e.target.value)}
      />
      <small>用空格或逗号分隔。输入 #标签 可搜索。</small>
      <div className="line">
        <div className="flex" />
        <B fn={close}>取消</B>
        <button className="btn primary">保存标签</button>
      </div>
    </form>
  );
}

export function CardEditor({ note, excerpt, close }) {
  const [question, ask] = useState(() => {
    const definition = excerpt
      .trim()
      .match(/^([^。！？\n]{1,32}?)(?:是指|指的是|等于|就是|[：:])/);
    if (definition) return "什么是「" + definition[1] + "」？";
    const offset = note.text.indexOf(excerpt);
    const section =
      offset > 0 &&
      marked
        .lexer(note.text.slice(0, offset))
        .findLast((t) => t.type === "heading");
    return "如何解释「" + (section?.text || note.name) + "」中的这个知识点？";
  });
  const [answer, set] = useState(excerpt);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!question.trim() || !answer.trim()) return;
        makeCard({
          sourceId: note.id,
          question: question.trim(),
          answer: answer.trim(),
        });
        close();
      }}
    >
      <b>新建复习卡</b>
      <label>
        问题
        <input
          autoFocus
          value={question}
          onFocus={(e) => e.target.select()}
          onChange={(e) => ask(e.target.value)}
        />
      </label>
      <label>
        答案
        <textarea
          rows={5}
          value={answer}
          onChange={(e) => set(e.target.value)}
        />
      </label>
      <div className="line">
        <small className="ell flex">{note.name}</small>
        <B fn={close}>取消</B>
        <button
          className="btn primary"
          disabled={!question.trim() || !answer.trim()}
        >
          保存复习卡
        </button>
      </div>
    </form>
  );
}

// Parse only when a tool is opened. Headings in code fences are not chapters.
export function NoteOutline({ text, jump }) {
  const headings = [];
  let offset = 0;
  const source = text.replace(/\r\n?/g, "\n");
  for (const token of marked.lexer(source)) {
    const start = source.indexOf(token.raw, offset);
    if (start < 0) continue;
    if (token.type === "heading") headings.push({ ...token, start });
    offset = start + token.raw.length;
  }
  return (
    <>
      <b>笔记大纲</b>
      {headings.length ? (
        headings.map(({ depth, text, start }, index) => (
          <button
            key={start}
            className="noteSection ell"
            style={{ paddingLeft: 12 + (depth - 1) * 14 }}
            title={text}
            onClick={() => jump(start, index)}
          >
            {text.replace(/[*_`]/g, "") || "未命名章节"}
          </button>
        ))
      ) : (
        <small>在行首输入「## 」和章节名称即可生成大纲。</small>
      )}
    </>
  );
}

// Measure wrapped lines with the same font and content width as the editor.
function editorMirror(editor, text) {
  const style = getComputedStyle(editor);
  const mirror = document.createElement("div");
  Object.assign(mirror.style, {
    position: "absolute",
    visibility: "hidden",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    font: style.font,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    tabSize: style.tabSize,
    width: editor.clientWidth + "px",
    padding: style.padding,
  });
  mirror.textContent = text;
  document.body.appendChild(mirror);
  return mirror;
}
export function scrollEditorTo(editor, offset) {
  editor.focus();
  editor.setSelectionRange(offset, offset);
  const style = getComputedStyle(editor);
  const mirror = editorMirror(editor, editor.value.slice(0, offset) + "\u200b");
  editor.scrollTop =
    mirror.offsetHeight -
    parseFloat(style.lineHeight) -
    parseFloat(style.paddingBottom) -
    parseFloat(style.paddingTop);
  mirror.remove();
}

// Chromium hides the textarea selection while the Find field owns focus.
// Measure just through the matched paragraph, including its soft wraps.
export function markMatch(editor, start, end) {
  const newline = editor.value.indexOf("\n", end);
  const mirror = editorMirror(
    editor,
    newline < 0 ? editor.value : editor.value.slice(0, newline),
  );
  const origin = mirror.getBoundingClientRect();
  const range = document.createRange();
  range.setStart(mirror.firstChild, start);
  range.setEnd(mirror.firstChild, end);
  const rects = Array.from(range.getClientRects());
  mirror.remove();
  editor.style.setProperty(
    "--find-mark",
    rects
      .map(
        (r) =>
          `linear-gradient(#ffbd386b,#ffbd386b) ${r.left - origin.left - 1}px ${r.top - origin.top - 1}px / ${r.width + 2}px ${r.height + 2}px no-repeat local`,
      )
      .join(","),
  );
  if (rects.length)
    editor.scrollTop = rects[0].top - origin.top - editor.clientHeight * 0.35;
}

export function notebookContent(source, isSelection) {
  const cells = [];
  let prose = "",
    hasFence = false;
  function flush() {
    if (prose.trim()) cells.push(cell(prose.trimEnd(), "markdown"));
    prose = "";
  }
  for (const token of marked.lexer(source)) {
    if (token.type === "code" && token.codeBlockStyle !== "indented") {
      hasFence = true;
      if (/^(py|python|python3)?$/i.test(token.lang?.trim() || "")) {
        flush();
        cells.push(cell(token.text));
        continue;
      }
    }
    prose += token.raw;
  }
  if (isSelection && !hasFence) return { code: source };
  if (!hasFence || !cells.length) return { markdown: source };
  flush();
  return { cells };
}

// Only replace a companion pane when this exact lecture is in a study split.
export function lessonPartner(note, app) {
  if (!note?.lectureId) return;
  const win = S.wins.find((w) => w.id === "lecture");
  if (
    (win?.lessonPair !== app && win?.lessonPair !== "triple") ||
    !win.lessonLayout ||
    win.min ||
    !currentSpace(win) ||
    win.file !== note.lectureId
  )
    return;
  const video = item(win.file);
  if (video?.sourceId === note.id) return video;
}

// Use the same language whitelist as full-note conversion. Output fences
// (text, stdout, ...) must never be sent back to the interpreter as Python.
export function practiceSnippet(selection, editor) {
  if (selection) {
    const snippet = notebookContent(selection, true);
    if (snippet.code) return snippet.code;
    if (snippet.cells?.length === 1) return snippet.cells[0].source;
    return "";
  }
  if (!editor || editor.hidden) return "";
  const { value, selectionStart } = editor;
  let start = 0;
  for (const token of marked.lexer(value)) {
    const end = start + token.raw.length;
    if (
      selectionStart >= start &&
      selectionStart <= end &&
      token.type === "code" &&
      token.codeBlockStyle !== "indented" &&
      /^(py|python|python3)?$/i.test(token.lang?.trim() || "")
    )
      return token.text;
    start = end;
  }
  return "";
}

export function labRecord(code, result) {
  function fence(text, lang) {
    let width = 3;
    for (const match of text.matchAll(/~{3,}/g))
      width = Math.max(width, match[0].length + 1);
    const marker = "~".repeat(width);
    return marker + lang + "\n" + text + "\n" + marker;
  }
  return (
    "### 实验记录\n\n" +
    fence(code, "python") +
    "\n\n**运行结果**\n\n" +
    fence(result.replace(/\n$/, ""), "text") +
    "\n"
  );
}
