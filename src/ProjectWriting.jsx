import {
  useState,
  useRef,
  useEffect,
  useDeferredValue,
  useLayoutEffect,
} from "react";
import {
  results,
  resultSlides,
  citeEvidence,
  selectionSlides,
  validDraft,
  validDeck,
} from "./projectReports.mjs";
import { ProjectSync } from "./ProjectSync";
import { Versions, saveWithUndo } from "./Versions";
import { useEditorPosition } from "./editorPosition";
import { position, putPosition } from "./workTrail";
import { createPortal, flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Presentation as PresentIcon,
  Play,
  RefreshCcw,
  Plus,
  Trash2,
  ArrowLeft,
  ArrowRight,
  Check,
  X,
} from "lucide-react";
import {
  S,
  config,
  ask,
  patch,
  item,
  trashed,
  toast,
  day,
  ui,
  uid,
  windowPatch,
} from "./model";
import { Markdown } from "./library";
import { sourceName } from "./ResearchTools";
import { saveAs } from "./storage";
import slideCSS from "./projectSlide.css?inline";
import "./projectSlide.css";
import "./projectWriting.css";

function formattedPaper(r) {
  return [
    Array.isArray(r.authors) ? r.authors.join(", ") : r.authors,
    r.title,
    r.year,
    r.doi && "DOI " + r.doi,
  ]
    .filter(Boolean)
    .join(". ");
}
function references(p) {
  const papers = (p.papers || []).map(formattedPaper);
  const pdf = (p.refs || [])
    .map(item)
    .filter((r) => r?.type === "paper" && !trashed(r))
    .map((r) => r.name);
  return Array.from(new Set([...papers, ...pdf].filter(Boolean)));
}
function evidence(r) {
  return [
    sourceName(r) + " · 第 " + r.page + " 页",
    r.quote && "> " + r.quote.replaceAll("\n", "\n> "),
    r.note,
  ]
    .filter(Boolean)
    .join("\n\n");
}
function outline(p, rows) {
  const refs = references(p);
  return [
    "# " + p.name,
    "## 摘要",
    "[概括问题、方法、主要发现和适用条件]",
    "## 研究背景",
    p.text || "[补充研究问题和动机]",
    "## 相关工作",
    ...(p.evidence?.length
      ? p.evidence.map(evidence)
      : ["[比较已有工作并注明出处]"]),
    "## 方法",
    "[说明数据来源、样本、对照、参数和评价协议]",
    "## 实验结果",
    results(p, rows) || "[完成实验后插入结果表]",
    "## 讨论与局限",
    p.conclusion || "[分析结果及其他解释]",
    "## 参考文献",
    refs.map((t, i) => "[" + (i + 1) + "] " + t).join("\n\n") ||
      "[添加文献并核对书目信息]",
  ].join("\n\n");
}
const getHeading = (s) =>
  s
    .split(/\r?\n/)
    .find((t) => t.startsWith("# "))
    ?.slice(2)
    .trim();
function articleSections(text) {
  return text
    .split(/^## /m)
    .slice(1)
    .map((part) => {
      const [title, ...body] = part.trim().split("\n");
      const content = body
        .filter((line) => !line.startsWith("|") && !/^\[.+\]$/.test(line))
        .join("\n")
        .trim();
      return { title, body: content };
    })
    .filter((r) => r.title && r.body);
}
function manuscriptSlides(text) {
  return articleSections(text).flatMap((s) => {
    const lines = Array.from(s.body);
    const chunks = [];
    for (let i = 0; i < lines.length; i += 230)
      chunks.push({
        title: s.title + (i ? "（续）" : ""),
        body: lines.slice(i, i + 230).join(""),
      });
    return chunks;
  });
}
function evidencePage(r) {
  return [
    r.note,
    r.quote && "“" + r.quote + "”",
    sourceName(r) + " · 第 " + r.page + " 页",
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function makeSlides(p, rows) {
  const draft = typeof p.manuscript === "string" ? p.manuscript : "";
  const slides = [
    {
      title: getHeading(draft) || p.name,
      body: "课题进展汇报\n" + day(),
      cover: true,
    },
  ];
  const fromText = manuscriptSlides(draft);
  const opening = fromText.filter(
    (s) => !/实验结果|参考文献|讨论|局限|下一步|结论/.test(s.title),
  );
  if (opening.length) slides.push(...opening);
  else slides.push({ title: "研究问题与方法", body: p.text || "" });
  if (!fromText.length)
    for (const r of p.evidence || [])
      slides.push({
        title: "文献证据",
        body: evidencePage(r),
      });
  slides.push(...resultSlides(p, rows));
  const tail = fromText.filter(
    (s) =>
      /实验结果|讨论|局限|下一步|结论/.test(s.title) &&
      !s.body.startsWith((p.metric || "Accuracy") + "（"),
  );
  if (tail.length) slides.push(...tail);
  else slides.push({ title: "阶段结论与下一步", body: p.conclusion || "" });
  const refs = references(p);
  for (let i = 0; i < refs.length; i += 4)
    slides.push({
      title: "参考文献",
      body: refs
        .slice(i, i + 4)
        .map((s, k) => "[" + (i + k + 1) + "] " + s)
        .join("\n\n"),
    });
  return slides;
}
export function writeEvidence(project, rows, row) {
  if (!validDraft(project.manuscript))
    return toast("无法识别论文格式，已保留原稿");
  const draft = project.manuscript ?? outline(project, rows);
  const paper =
    row.paperRef && project.papers?.find((p) => p.key === row.paperRef.key);
  const { next, offset, length } = citeEvidence(
    draft,
    evidence(row),
    paper ? formattedPaper(paper) : sourceName(row),
  );
  if (next !== draft)
    saveWithUndo(project, "manuscript", draft, next, "插入文献证据前");
  windowPatch("research", {
    projectTab: "writing",
    destination: {
      tab: "writing",
      key: "manuscript",
      offset,
      length,
      stamp: uid(),
    },
  });
  toast(
    next === draft
      ? "已定位稿件里的这条证据"
      : "已加入相关工作，原稿已保留在版本中",
  );
}
export function ProjectWriting({ project, report, rows, mode, destination }) {
  if (
    mode === "writing"
      ? !validDraft(project.manuscript)
      : !validDeck(project.meetingSlides)
  ) {
    return (
      <p role="status">
        无法识别稿件格式，已保留原始数据。请核对导入的项目备份。
      </p>
    );
  }
  return (
    <div className="projectWriting">
      {mode === "writing" ? (
        <Writer key={project.id} p={project} report={report} rows={rows} />
      ) : (
        <Meeting
          key={project.id}
          p={project}
          rows={rows}
          destination={destination}
        />
      )}
    </div>
  );
}
function PaperDivider({ host }) {
  const [vertical, stack] = useState(false);
  const initial = Number.isFinite(S.cfg.manuscriptSplit)
    ? Math.min(70, Math.max(30, S.cfg.manuscriptSplit))
    : 50;
  const [percent, move] = useState(initial);
  const gesture = useRef(null);
  function set(value, persist = false) {
    const pct = Math.min(70, Math.max(30, Math.round(value)));
    host.current?.style.setProperty("--pw-share", pct + "%");
    move(pct);
    if (persist && initial !== pct) config({ manuscriptSplit: pct });
  }
  useLayoutEffect(() => {
    const el = host.current;
    el.style.setProperty("--pw-share", initial + "%");
    const observer = new ResizeObserver(([entry]) =>
      stack(entry.contentRect.width < 540),
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      el.style.removeProperty("--pw-share");
    };
  }, [host, initial]);
  return (
    <div
      className="pwDivider"
      role="separator"
      tabIndex={0}
      aria-label="调整草稿和预览比例"
      aria-orientation={vertical ? "horizontal" : "vertical"}
      aria-valuemin={30}
      aria-valuemax={70}
      aria-valuenow={percent}
      title="拖动调整比例，双击恢复等分"
      onDoubleClick={() => set(50, true)}
      onKeyDown={(e) => {
        if (e.key === "Escape" && gesture.current) {
          gesture.current = null;
          set(initial);
        } else {
          if (e.ctrlKey || e.altKey || e.metaKey) return;
          const next = {
            ArrowLeft: percent - 2,
            ArrowRight: percent + 2,
            ArrowUp: percent - 2,
            ArrowDown: percent + 2,
            Home: 30,
            End: 70,
            Enter: 50,
          }[e.key];
          if (!Number.isFinite(next)) return;
          set(next, true);
        }
        e.preventDefault();
        e.stopPropagation();
      }}
      onPointerDown={(e) => {
        if (e.button || !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current = {
          id: e.pointerId,
          rect: host.current.getBoundingClientRect(),
          pct: percent,
        };
      }}
      onPointerMove={(e) => {
        const drag = gesture.current;
        if (drag?.id !== e.pointerId) return;
        const box = drag.rect;
        const ratio = vertical
          ? (e.clientY - box.top) / box.height
          : (e.clientX - box.left) / box.width;
        drag.pct = ratio * 100;
        set(drag.pct);
      }}
      onPointerUp={(e) => {
        if (gesture.current?.id !== e.pointerId) return;
        set(gesture.current.pct, true);
        gesture.current = null;
      }}
      onLostPointerCapture={() => {
        if (!gesture.current) return;
        gesture.current = null;
        set(initial);
      }}
    />
  );
}

function Writer({ p, report, rows }) {
  const draft = p.manuscript ?? outline(p, rows);
  const [view, change] = useState("编辑");
  const editor = useRef(null);
  const paper = useRef(null);
  const preview = useRef(null);
  const split = view === "分栏";
  const editing = view !== "预览";
  const rendered = useDeferredValue(split ? draft : null);
  const [selected, highlight] = useState(false);
  function captureSelection() {
    const t = editor.current;
    highlight(
      !!t &&
        t.selectionStart !== t.selectionEnd &&
        !!t.value.slice(t.selectionStart, t.selectionEnd).trim(),
    );
  }
  useEffect(() => {
    const el = editor.current;
    if (!el) return;
    captureSelection();
    el.addEventListener("selectionchange", captureSelection);
    el.addEventListener("select", captureSelection);
    return () => {
      el.removeEventListener("selectionchange", captureSelection);
      el.removeEventListener("select", captureSelection);
    };
  }, [view]);
  function send() {
    if (!validDeck(p.meetingSlides))
      return toast("无法识别汇报格式，已保留原稿");
    const t = editor.current;
    if (!t || t.selectionStart === t.selectionEnd) return;
    const selection = selectionSlides(
      t.value,
      t.selectionStart,
      t.selectionEnd,
    );
    if (!selection.length) return;
    const slides = p.meetingSlides?.length
      ? p.meetingSlides
      : makeSlides(p, rows);
    const ref = slides.findIndex((s) => s.title === "参考文献");
    const after = ref < 0 ? slides.length : ref;
    const excerpt = t.value.slice(t.selectionStart, t.selectionEnd).trim();
    const origin = p.evidence?.find((row) => evidence(row).trim() === excerpt);
    const clip = origin && evidencePage(origin);
    const duplicate = slides.findIndex(
      (s, k) =>
        (clip && s.body === clip) ||
        (s.body === selection[0].body &&
          selection.every((page, n) => slides[k + n]?.body === page.body)),
    );
    if (duplicate < 0) {
      saveWithUndo(
        p,
        "meetingSlides",
        slides,
        [...slides.slice(0, after), ...selection, ...slides.slice(after)],
        "追加稿件选段前",
      );
    }
    windowPatch("research", {
      projectTab: "meeting",
      destination: {
        tab: "meeting",
        pos: duplicate < 0 ? after : duplicate,
        stamp: uid(),
      },
    });
    toast(
      duplicate < 0
        ? "选段已加入组会汇报 · " + selection.length + " 页"
        : "已定位汇报中的相同选段",
    );
  }
  useEditorPosition(editor, p.id, "manuscript", editing);
  // Follow the source only while editing. The reader may scroll the rendered
  // paper independently to check a reference without moving the caret.
  useLayoutEffect(() => {
    if (!split) return;
    const source = editor.current,
      output = preview.current;
    function follow() {
      const range = source.scrollHeight - source.clientHeight;
      output.scrollTop =
        range > 0
          ? (source.scrollTop / range) *
            (output.scrollHeight - output.clientHeight)
          : 0;
    }
    source.addEventListener("scroll", follow, { passive: true });
    const frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
      source.removeEventListener("scroll", follow);
    };
  }, [split]);
  function save(v) {
    patch(p.id, { manuscript: v });
  }
  const choices = [
    ...(rows.length ? [["实验结果表", results(p, rows)]] : []),
    ...references(p).map((s, k) => ["文献 · " + s, "[" + (k + 1) + "] " + s]),
    ...(p.papers || []).flatMap((r) => [
      ...(r.notes
        ? [["阅读笔记 · " + r.title, r.title + "\n\n" + r.notes]]
        : []),
      ...(r.highlights || []).map((h) => [
        "高亮 · " + r.title + " · " + (h.page || "") + " " + h.text,
        evidence({
          title: r.title,
          page: h.page || "?",
          quote: h.text,
          note: h.note,
        }),
      ]),
    ]),
    ...(p.evidence || []).map((r) => [
      "证据 · " + sourceName(r) + " · 第 " + r.page + " 页",
      evidence(r),
    ]),
    ...(p.refs || [])
      .map(item)
      .filter((f) => f?.type === "notes" && !trashed(f) && f.text)
      .map((f) => ["笔记 · " + f.name, f.text]),
    ["完整实验报告", report],
  ];
  function insert(k) {
    const t = editor.current;
    if (!t || !choices[k]) return;
    const val = "\n\n" + choices[k][1] + "\n\n";
    t.focus();
    // Preserve native undo when inserting at the current caret.
    if (!document.execCommand("insertText", false, val)) {
      t.setRangeText(val, t.selectionStart, t.selectionEnd, "end");
      save(t.value);
    }
    toast("已插入，Ctrl + Z 可撤销");
  }
  async function reset() {
    if (
      p.manuscript !== undefined &&
      !(await ask(
        "按当前项目重建草稿？",
        null,
        "当前稿件将自动保留在版本历史中，可以随时恢复。",
      ))
    )
      return;
    saveWithUndo(p, "manuscript", draft, outline(p, rows), "重建前");
    change("编辑");
  }
  return (
    <>
      <div className="pwTools pwManuscriptTools">
        <div className="pwSegment">
          {["编辑", "分栏", "预览"].map((s) => (
            <button
              key={s}
              aria-pressed={view === s}
              title={s === "分栏" ? "同时编辑和预览论文" : undefined}
              onClick={() => change(s)}
            >
              {s}
            </button>
          ))}
        </div>
        {editing && (
          <label className="pwInsert" title="插入项目资料">
            <Plus size={14} />
            <span>插入资料</span>
            <ChevronDown size={13} />
            <select
              aria-label="插入项目资料"
              value=""
              onChange={(e) => insert(e.target.value)}
            >
              <option value="" disabled>
                选择要插入的内容
              </option>
              {choices.map(([name], k) => (
                <option key={k} value={k}>
                  {name.slice(0, 90)}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className="flex" />
        <Versions
          doc={p}
          field="manuscript"
          value={draft}
          onRestored={() => change("编辑")}
        />
        <button title="从项目重建草稿" onClick={reset}>
          <RefreshCcw size={15} />
        </button>
        <button
          className="pwPrimary"
          aria-label="导出 Markdown"
          title="导出 Markdown"
          onClick={() =>
            saveAs(draft, p.name + " · 论文草稿.md", "text/markdown")
          }
        >
          <Download size={14} />
          <span>导出 Markdown</span>
        </button>
      </div>
      <div className="pwPaper" ref={paper} data-split={split || undefined}>
        <textarea
          ref={editor}
          hidden={!editing}
          data-spot="manuscript"
          aria-label="论文草稿"
          value={draft}
          onChange={(e) => save(e.target.value)}
          spellCheck={false}
        />
        {split && <PaperDivider host={paper} />}
        {view !== "编辑" && (
          <div
            className="pwPreview"
            ref={preview}
            aria-label="论文预览"
            role="region"
            tabIndex={0}
          >
            <Markdown text={split ? (rendered ?? draft) : draft} notes math />
          </div>
        )}
      </div>
      <div className="pwStatus">
        {editing && (
          <button
            className="pwSendSelection"
            disabled={!selected}
            type="button"
            onPointerDown={(e) => e.preventDefault()}
            onClick={send}
            title={
              selected
                ? "将选中文字作为新页面加入组会汇报"
                : "请先选中一段稿件文字"
            }
          >
            <PresentIcon size={14} />
            选段加入组会
          </button>
        )}
        <span>{draft.replace(/\s/g, "").length} 字符</span>
        <span className="flex" />
        <ProjectSync project={p} rows={rows} source={0} />
        {p.manuscript === undefined ? (
          <span title="由项目自动整理，编辑后保存独立草稿">
            项目提纲<span className="pwHint">，编辑后保存独立草稿</span>
          </span>
        ) : (
          <>
            <Check size={13} />
            已保存到项目
          </>
        )}
      </div>
    </>
  );
}
function Slide({ s, n, count }) {
  return (
    <div className={"pwFrame" + (s.cover ? " cover" : "")}>
      <div className="pwSlideTop">
        <span>{s.cover ? "组会汇报" : s.rows ? "实验结果" : "研究进展"}</span>
        <span>
          {String(n + 1).padStart(2, "0") +
            " / " +
            String(count).padStart(2, "0")}
        </span>
      </div>
      <div className="pwSlideContent">
        <div className="pwHeading">{s.title}</div>
        {s.rows && (
          <div className="pwGraph">
            {s.rows.map((r, i) => (
              <div key={i} className="pwRow">
                <span>{r.name}</span>
                <div className="pwBar">
                  <div
                    style={{ width: (Math.abs(r.mean) * 100) / s.range + "%" }}
                  />
                </div>
                <span>{r.stats}</span>
                <span>{r.deltaText}</span>
              </div>
            ))}
          </div>
        )}
        <div className="pwParagraph">{s.body}</div>
      </div>
      <div className="pwLine">
        <div style={{ width: (100 * (n + 1)) / count + "%" }} />
      </div>
    </div>
  );
}
function Presentation({ slides, n, go, exit }) {
  const parent = useRef(null);
  useEffect(() => {
    const restore =
      !S.shellFull && !S.appFull && window.desktop
        ? window.desktop("fullscreen")
        : null;
    const off = window.onScreenCommand?.((cmd) => {
      if (cmd === "toggle") exit();
    });
    function listen(e) {
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      e.stopPropagation();
      if (e.key === "Escape" || e.key === "F11") exit();
      else if (["ArrowRight", "PageDown", " "].includes(e.key))
        go((k) => Math.min(slides.length - 1, k + 1));
      else if (["ArrowLeft", "PageUp"].includes(e.key))
        go((k) => Math.max(0, k - 1));
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(slides.length - 1);
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", listen, true);
    return () => {
      window.removeEventListener("keydown", listen, true);
      off?.();
      if (restore)
        restore.then(async (entered) => {
          if (entered && (await window.desktop("shell-full")))
            ui({ shellFull: await window.desktop("fullscreen") });
        });
    };
  }, []);
  useEffect(() => {
    parent.current?.querySelector(".pwSlideContent")?.scrollTo(0, 0);
  }, [n]);
  return createPortal(
    <div className="pwStage" role="dialog" aria-label="组会演示" ref={parent}>
      <Slide s={slides[n]} n={n} count={slides.length} />
      <div className="pwStageNav">
        <button title="上一张" disabled={n === 0} onClick={() => go(n - 1)}>
          <ChevronLeft />
        </button>
        {n + 1} / {slides.length}
        <button
          title="下一张"
          disabled={n === slides.length - 1}
          onClick={() => go(n + 1)}
        >
          <ChevronRight />
        </button>
        <button title="退出演示" onClick={exit}>
          <X />
        </button>
      </div>
    </div>,
    document.body,
  );
}
function Meeting({ p, rows, destination }) {
  const slides = p.meetingSlides?.length
    ? p.meetingSlides
    : makeSlides(p, rows);
  const [index, go] = useState(
      () =>
        destination?.pos ??
        p.weekSlide ??
        (S.cfg.rememberWork ? position(p.id, "meeting")?.page : 0) ??
        0,
    ),
    [show, play] = useState(false);
  useEffect(() => {
    if (p.weekSlide != null) patch(p.id, { weekSlide: null });
  }, []);
  const n = Math.min(index, slides.length - 1),
    s = slides[n];
  useEffect(() => {
    if (S.cfg.rememberWork) putPosition(p.id, "meeting", { page: n });
  }, [n, p.id]);
  const strip = useRef(null);
  const save = (meetingSlides) => patch(p.id, { meetingSlides });
  const edit = (update) =>
    save(
      slides.map((slide, i) =>
        i === n
          ? {
              ...slide,
              ...update,
              ...(slide.rows && update.title !== undefined
                ? { customTitle: true }
                : {}),
              ...(slide.rows && update.body !== undefined
                ? { customBody: true }
                : {}),
            }
          : slide,
      ),
    );
  function move(offset) {
    const arr = slides.slice();
    arr.splice(n + offset, 0, ...arr.splice(n, 1));
    save(arr);
    go(n + offset);
  }
  function add() {
    const arr = slides.slice();
    arr.splice(n + 1, 0, { title: "新页面", body: "" });
    save(arr);
    go(n + 1);
  }
  async function reset() {
    if (
      p.meetingSlides &&
      !(await ask(
        "重新生成组会汇报？",
        null,
        "将根据最新稿件和实验数据重建汇报。现有页面会自动保留在版本历史中。",
      ))
    )
      return;
    saveWithUndo(p, "meetingSlides", slides, makeSlides(p, rows), "重新生成前");
    go(0);
  }
  async function erase() {
    if (await ask("移除当前页？", null, s.title)) {
      saveWithUndo(
        p,
        "meetingSlides",
        slides,
        slides.filter((_, i) => i !== n),
        "删除页面前",
      );
      go(Math.max(0, n - 1));
    }
  }
  useEffect(() => {
    strip.current
      ?.querySelector("[aria-current=true]")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [n]);
  async function download() {
    const el = document.createElement("div"),
      root = createRoot(el);
    flushSync(() =>
      root.render(
        <>
          {slides.map((s, i) => (
            <section key={i} hidden={i !== 0}>
              <Slide s={s} n={i} count={slides.length} />
            </section>
          ))}
        </>,
      ),
    );
    const markup = el.innerHTML;
    root.unmount();
    saveAs(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>组会汇报</title><style>*{box-sizing:border-box}body{background:#091324;margin:0;color:white;font:16px system-ui,sans-serif}section{width:min(100vw,166vh);margin:auto}main{display:grid;height:95vh;align-items:center}nav{text-align:center}button{cursor:pointer;background:#233858;border:0;color:white;padding:5px 14px;border-radius:10px;margin:0 5px}@media print{nav{display:none}main{display:block}section[hidden],section{display:block;break-after:page;print-color-adjust:exact}}' +
        slideCSS +
        "</style><main>" +
        markup +
        '</main><nav><button onclick="step(-1)">上一页</button><button onclick="step(1)">下一页</button><button onclick="document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()">全屏</button></nav><script>const list=document.querySelectorAll("section");let n=0;function step(d){list[n].hidden=true;n=Math.min(list.length-1,Math.max(n+d,0));list[n].hidden=false}window.onkeydown=e=>{if(["ArrowRight","PageDown"," "].includes(e.key)){e.preventDefault();step(1)}if(["ArrowLeft","PageUp"].includes(e.key)){e.preventDefault();step(-1)}}<\/script></html>',
      p.name + " · 组会汇报.html",
      "text/html",
    );
  }
  return (
    <>
      <div className="pwTools pwMeetingTools">
        <button
          aria-label="重新生成"
          onClick={reset}
          title="按稿件和最新实验数据重新生成"
        >
          <RefreshCcw size={14} />
          <span>重新生成</span>
        </button>
        <span className="flex" />
        <Versions
          doc={p}
          field="meetingSlides"
          value={slides}
          onRestored={() => go(0)}
        />
        <button onClick={download} title="导出离线 HTML" aria-label="离线 HTML">
          <Download size={14} />
          <span>离线 HTML</span>
        </button>
        <button className="pwPrimary" onClick={() => play(true)}>
          <Play size={14} />
          放映
        </button>
      </div>
      <div className="pwPages">
        <div ref={strip}>
          {slides.map((slide, i) => (
            <button
              key={i}
              aria-current={n === i}
              title={slide.title}
              onClick={() => go(i)}
            >
              {i + 1}　{slide.title}
            </button>
          ))}
        </div>
        <button title="新增一页" onClick={add}>
          <Plus size={16} />
        </button>
      </div>
      <div className="pwWorkspace">
        <div className="pwScreen">
          <Slide key={n} s={s} n={n} count={slides.length} />
        </div>
        <div className="pwEditor">
          <div className="pwTools">
            <small>第 {n + 1} 页</small>
            <span className="flex" />
            <button title="前移一页" disabled={!n} onClick={() => move(-1)}>
              <ArrowLeft size={15} />
            </button>
            <button
              title="后移一页"
              disabled={n === slides.length - 1}
              onClick={() => move(1)}
            >
              <ArrowRight size={15} />
            </button>
            <button
              title="删除当前页"
              disabled={slides.length === 1}
              onClick={erase}
            >
              <Trash2 size={15} />
            </button>
          </div>
          <input
            data-spot="title"
            aria-label="汇报页标题"
            placeholder="标题"
            value={s.title}
            onChange={(e) => edit({ title: e.target.value })}
          />
          <textarea
            data-spot="body"
            aria-label="汇报页正文"
            placeholder="写下要点或下一步计划"
            value={s.body}
            onChange={(e) => edit({ body: e.target.value })}
          />
          <ProjectSync project={p} rows={rows} source={1} />
          <small>
            {p.meetingSlides
              ? "已独立保存，重新生成会重建全部页面"
              : "跟随项目变化，编辑后独立保存"}
          </small>
        </div>
      </div>
      {show && (
        <Presentation n={n} slides={slides} go={go} exit={() => play(false)} />
      )}
    </>
  );
}
