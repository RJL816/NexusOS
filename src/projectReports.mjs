// Keep the original 1.13 output format so existing drafts can be refreshed.
// We only replace complete, recognisable generated tables and chart data.
// All other prose and hand-edited slide titles stay in the user's control.
const heading = "| 方法 | 次数 | 均值 ± 样本标准差 | 差值 |";
const align = "|---|---:|---:|---:|";
const footnote = "单次记录仅显示原值。差值为描述性结果，未检验统计显著性。";
const emptyResults = "[完成实验后插入结果表]";
const emptyReferences = "[比较已有工作并注明出处]";
const intro =
  /^.+（越[低高]越好），基线为 .+。差值按当前均值减去基线均值计算。$/u;
const chartTitle = /^.+ · 越[低高]越好$/u;
const chartNote = /^均值 ± 样本标准差，条长表示均值绝对值。差值相对 .+。$/u;

function base(rows) {
  return rows.find((r) => r.deltaText === "基线")?.name || rows[0]?.name || "";
}
function rowBreaks(text) {
  return String(text).replace(/[\r\n]+/g, " ");
}
function description(project, rows) {
  return (
    rowBreaks(project.metric || "Accuracy") +
    "（" +
    (project.low ? "越低越好" : "越高越好") +
    "），基线为 " +
    rowBreaks(base(rows)) +
    "。差值按当前均值减去基线均值计算。"
  );
}
export function results(project, rows) {
  if (!rows.length) return "";
  const table = [
    heading,
    align,
    ...rows.map((r) =>
      [
        "",
        rowBreaks(r.name).replaceAll("|", "\\|"),
        r.n,
        r.stats,
        r.deltaText,
        "",
      ]
        .join(" | ")
        .trim(),
    ),
  ];
  return [description(project, rows), table.join("\n"), footnote].join("\n\n");
}
export function resultSlides(project, rows) {
  const slides = [];
  if (!rows.length) return slides;
  const range = rows.reduce(
    (v, r) => Math.max(v, Math.abs(r.mean)),
    Number.MIN_VALUE,
  );
  for (let k = 0; k < rows.length; k += 5) {
    slides.push({
      title:
        (project.metric || "Accuracy") +
        " · " +
        (project.low ? "越低越好" : "越高越好"),
      body:
        "均值 ± 样本标准差，条长表示均值绝对值。差值相对 " + base(rows) + "。",
      range,
      rows: rows.slice(k, k + 5),
    });
  }
  return slides;
}

// Preserve the draft's line endings. Do not treat headings, placeholders or
// tables in fenced examples as real publication targets.
function scan(text) {
  const lines = text.split(/\r?\n/);
  const structural = [];
  let fence;
  for (const [i, line] of lines.entries()) {
    const marker = /^ {0,3}([~]{3,}|[\x60]{3,})(.*)$/.exec(line);
    if (marker) {
      const tag = marker[1];
      if (!fence) fence = tag;
      else if (
        fence[0] === tag[0] &&
        fence.length <= tag.length &&
        !marker[2].trim()
      )
        fence = null;
      continue;
    }
    if (!fence) structural[i] = line;
  }
  return {
    lines,
    structural,
    sep: text.includes("\r\n") ? "\r\n" : "\n",
    openFence: !!fence,
  };
}

function section(doc, title) {
  const start = doc.structural.indexOf("## " + title);
  let end = doc.lines.length;
  if (start !== -1) {
    for (let i = start + 1; i < doc.lines.length; i++) {
      if (/^#{1,2}\s/u.test(doc.structural[i])) {
        end = i;
        break;
      }
    }
  }
  return { start, end };
}

function appendBlock(doc, title, block, placeholder) {
  const { lines, structural, sep } = doc;
  const { start, end } = section(doc, title);
  const at = structural.indexOf(placeholder, start + 1);
  if (start >= 0 && at >= 0 && at < end) {
    const next = lines.slice();
    next[at] = block;
    return next.join(sep);
  }
  const refs = structural.indexOf("## 参考文献");
  let index = start >= 0 ? end : refs >= 0 ? refs : lines.length;
  const needsTitle = start < 0;
  // Never strand a new block inside an unfinished code fence.
  if (index === lines.length && doc.openFence) {
    index = start >= 0 ? start + 1 : 0;
  }
  const before = lines.slice(0, index).join(sep);
  const after = lines.slice(index).join(sep);
  const insertion = (needsTitle ? "## " + title + sep + sep : "") + block;
  return [before, insertion, after].filter(Boolean).join(sep + sep);
}
// Only extend the app's numbered bibliography. Leave custom reference
// managers, hand-written styles and nonstandard sections untouched.
function ensureReference(draft, reference) {
  if (!reference) return draft;
  const doc = scan(draft);
  const { start, end } = section(doc, "参考文献");
  if (start < 0) return draft;
  const entries = doc.lines.slice(start + 1, end).filter((line) => line.trim());
  const placeholder = "[添加文献并核对书目信息]";
  const blank = entries.length === 1 && entries[0] === placeholder;
  if (
    !blank &&
    (!entries.every((line, k) => line.startsWith("[" + (k + 1) + "] ")) ||
      entries.some((line, k) => line === "[" + (k + 1) + "] " + reference))
  )
    return draft;
  return appendBlock(
    doc,
    "参考文献",
    "[" + (blank ? 1 : entries.length + 1) + "] " + rowBreaks(reference),
    placeholder,
  );
}
export function citeEvidence(draft, source, reference) {
  const doc = scan(draft);
  const block = source.replace(/\r?\n/g, doc.sep);
  const found = draft.indexOf(block);
  if (found >= 0) return { next: draft, offset: found, length: block.length };
  const next = ensureReference(
    appendBlock(doc, "相关工作", block, emptyReferences),
    reference,
  );
  return { next, offset: next.indexOf(block), length: block.length };
}

const numeric = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/i;
function parseRow(line) {
  if (!line?.startsWith("| ") || !line.endsWith(" |")) return;
  const [method, n, stats, delta, other] = line.slice(2, -2).split(" | ");
  if (other !== undefined || !method || !/^\d+$/.test(n) || !stats || !delta)
    return;
  const values = stats.split(" ± ");
  if (values.length > 2 || !values.every((s) => numeric.test(s))) return;
  if (delta !== "基线" && !numeric.test(delta)) return;
  return {
    name: method.replaceAll("\\|", "|"),
    n: Number(n),
    stats,
    deltaText: delta,
  };
}
function templateTable(doc) {
  const { structural, lines } = doc;
  const { start, end } = section(doc, "实验结果");
  // Renamed sections often archive earlier runs. Never guess which of
  // several template sections or data blocks a researcher meant to refresh.
  if (start < 0 || structural.indexOf("## 实验结果", start + 1) >= 0) return;
  let table;
  for (let i = start + 1; i < end; i++) {
    if (
      structural[i] !== heading ||
      structural[i + 1] !== align ||
      !intro.test(structural[i - 2]) ||
      lines[i - 1] !== ""
    )
      continue;
    let k = i + 2;
    const previous = [];
    while (k < end) {
      const row = parseRow(structural[k]);
      if (!row) break;
      previous.push(row);
      k++;
    }
    if (previous.length && lines[k] === "" && structural[k + 1] === footnote) {
      if (table) return;
      table = { start: i - 2, end: k + 2, previous };
    }
  }
  return table;
}
export function validDraft(text) {
  return text == null || typeof text === "string";
}
export function validDeck(slides) {
  return (
    slides == null ||
    (Array.isArray(slides) &&
      slides.every(
        (s) =>
          s &&
          typeof s.title === "string" &&
          typeof s.body === "string" &&
          (s.rows == null ||
            (Array.isArray(s.rows) &&
              Number.isFinite(s.range) &&
              s.range > 0 &&
              s.rows.every(
                (r) =>
                  r &&
                  typeof r.name === "string" &&
                  typeof r.stats === "string" &&
                  typeof r.deltaText === "string" &&
                  Number.isFinite(r.mean),
              ))),
      ))
  );
}
export function draftUpdate(project, rows) {
  if (!validDraft(project.manuscript)) return { status: "invalid" };
  if (project.manuscript == null) return { status: "live" };
  if (!rows.length) return { status: "empty" };
  const text = project.manuscript;
  const doc = scan(text);
  const block = results(project, rows).replaceAll("\n", doc.sep);
  const table = templateTable(doc);
  if (!table) {
    if (text.includes(block)) return { status: "same" };
    return {
      status: "insert",
      next: appendBlock(doc, "实验结果", block, emptyResults),
      previous: [],
    };
  }
  const next = doc.lines.slice();
  next.splice(table.start, table.end - table.start, block);
  const value = next.join(doc.sep);
  return {
    status: value === text ? "same" : "changed",
    next: value,
    previous: table.previous,
  };
}
export function deckUpdate(project, rows) {
  const slides = project.meetingSlides;
  if (!validDeck(slides)) return { status: "invalid" };
  if (!slides?.length) return { status: "live" };
  if (!rows.length) return { status: "empty" };
  const charts = resultSlides(project, rows);
  const previous = slides.flatMap((s) => s.rows || []);
  const next = [];
  let used = 0,
    lastChart = -1;
  for (const slide of slides) {
    if (!Array.isArray(slide.rows)) {
      next.push(slide);
      continue;
    }
    const fresh = charts[used++];
    const autoTitle = !slide.customTitle && chartTitle.test(slide.title),
      autoBody = !slide.customBody && chartNote.test(slide.body);
    if (fresh) {
      next.push({
        ...slide,
        ...fresh,
        title: autoTitle ? fresh.title : slide.title,
        body: autoBody ? fresh.body : slide.body,
      });
      lastChart = next.length;
    } else if (!autoTitle || !autoBody) {
      // Extra pages no longer needed for the chart may still contain user notes.
      const { rows: unused, range: ignored, ...page } = slide;
      next.push({
        ...page,
        body: autoBody ? "" : slide.body,
      });
    }
  }
  if (used < charts.length) {
    const tail = next.findIndex(
      (s) => s.title === "参考文献" || s.title === "阶段结论与下一步",
    );
    next.splice(
      lastChart >= 0 ? lastChart : tail >= 0 ? tail : next.length,
      0,
      ...charts.slice(used),
    );
  }
  return {
    status: !used
      ? "insert"
      : JSON.stringify(slides) === JSON.stringify(next)
        ? "same"
        : "changed",
    previous,
    next,
  };
}
export function selectionSlides(draft, start, end) {
  const selected = draft.slice(start, end).trim();
  if (!selected) return [];
  const prefix = draft.slice(0, start);
  const heading = selected.match(/^#{1,3}\s+([^\n]+)/)?.[1]?.trim();
  const section = prefix
    .match(/^#{1,3}\s+([^\n]+)/gm)
    ?.at(-1)
    ?.replace(/^#{1,3}\s+/, "");
  const title = heading || section || "论文摘录";
  const text =
    (heading ? selected.slice(selected.indexOf("\n") + 1).trim() : selected) ||
    selected;
  const parts = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    const chars = Array.from(paragraph.trim());
    if (!chars.length) continue;
    const prior = parts.at(-1);
    if (prior && Array.from(prior).length + chars.length + 2 <= 220) {
      parts[parts.length - 1] = prior + "\n\n" + paragraph.trim();
    } else {
      for (let k = 0; k < chars.length; k += 220)
        parts.push(chars.slice(k, k + 220).join(""));
    }
  }
  return parts.map((body, i) => ({ title: title + (i ? "（续）" : ""), body }));
}
