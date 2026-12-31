const assert = require("node:assert/strict");
const { test } = require("node:test");
const { prepareCsv, runFromCsv } = require("../src/projectCsv.mjs");
const {
  citeEvidence,
  draftUpdate,
  results,
  resultSlides,
  deckUpdate,
  selectionSlides,
} = require("../src/projectReports.mjs");
const project = { metric: "Error (%)", low: true };
const rows = [
  {
    name: "Proposed | larger",
    n: 3,
    mean: 0.000005,
    stats: "5e-6 ± 2e-7",
    deltaText: "-1.5e-6",
  },
  {
    name: "Base",
    n: 2,
    mean: 0.0000065,
    stats: "6.5e-6 ± 4.2e-7",
    deltaText: "基线",
  },
];
const older = [
  { ...rows[0], n: 1, stats: "0.12", deltaText: "+0.1199935" },
  rows[1],
];
const fence = "~~~md\n" + results(project, older) + "\n~~~";
const text = "# 稿件\n\n## 实验结果\n\n";
test("Only the generated report block is replaced, never a fenced snippet or unrelated prose", () => {
  const old = (
    text +
    fence +
    "\n\n" +
    results(project, older) +
    "\n\n手写结论。\n\n## 附录\n\n脚注"
  ).replaceAll("\n", "\r\n");
  const current = draftUpdate({ ...project, manuscript: old }, rows);
  assert.equal(current.status, "changed");
  assert.equal(current.previous[0].name, "Proposed | larger");
  assert.equal(current.previous[0].n, 1);
  assert.equal(
    current.next,
    (
      text +
      fence +
      "\n\n" +
      results(project, rows) +
      "\n\n手写结论。\n\n## 附录\n\n脚注"
    ).replaceAll("\n", "\r\n"),
  );
  assert.equal(
    draftUpdate({ ...project, manuscript: current.next }, rows).status,
    "same",
  );
});
test("Modified Markdown, including edited table cells, is kept when inserting a new result block", () => {
  const edited =
    text + results(project, older).replace("0.12 |", "0.12 手工校正 |");
  const next = draftUpdate({ ...project, manuscript: edited }, rows);
  assert.equal(next.status, "insert");
  assert.ok(next.next.startsWith(edited));
  assert.equal(
    draftUpdate({ ...project, manuscript: next.next }, rows).status,
    "same",
  );
});
test("No experiment data or live project views never trigger an overwrite", () => {
  assert.equal(draftUpdate(project, rows).status, "live");
  assert.equal(deckUpdate(project, rows).status, "live");
  assert.equal(
    draftUpdate({ ...project, manuscript: text }, []).status,
    "empty",
  );
  assert.equal(
    deckUpdate(
      { ...project, meetingSlides: [{ title: "备注", body: "内容" }] },
      [],
    ).status,
    "empty",
  );
});
test("Evidence goes into related work and app-generated references without duplicating or renumbering", () => {
  const doc =
    "## 相关工作\n\n[比较已有工作并注明出处]\n\n## 参考文献\n\n[1] Existing";
  const sample = "Reference · 第 3 页\n\n> A line\n\n实验依据。";
  const cited = citeEvidence(doc, sample, "Reference");
  assert.equal(
    cited.next.slice(cited.offset, cited.offset + cited.length),
    sample,
  );
  assert.ok(cited.next.includes("[1] Existing\n\n[2] Reference"));
  assert.equal(citeEvidence(cited.next, sample, "Reference").next, cited.next);
  const changed = citeEvidence(cited.next, sample + " extra", "Reference");
  assert.equal(changed.next.split("[2] Reference").length, 2);
  const custom = citeEvidence(
    "## 参考文献\n\n@article{Example}",
    sample,
    "Reference",
  );
  assert.ok(custom.next.endsWith("@article{Example}"));
});
test("Chart pagination grows or shrinks while preserving extra pages and user annotations", () => {
  const manual = { title: "手写要点", body: "检查数据分割。" };
  const many = Array.from({ length: 8 }, (_, i) => ({
    ...rows[0],
    name: "方法" + i,
  }));
  const deck = [
    manual,
    ...resultSlides(project, older),
    { title: "参考文献", body: "自定义参考" },
  ];
  const grow = deckUpdate({ ...project, meetingSlides: deck }, many);
  assert.equal(grow.next.length, 4);
  assert.equal(grow.next[2].rows.length, 3);
  assert.deepEqual(grow.next.at(-1), deck.at(-1));
  const less = deckUpdate({ ...project, meetingSlides: grow.next }, rows);
  assert.equal(less.next.length, 3);
  assert.deepEqual(less.next[0], manual);
  const annotated = grow.next.map((s) => ({ ...s }));
  annotated[1].title = "特别比较 · 越低越好";
  annotated[1].customTitle = true;
  annotated[2].body = "结果页手写分析";
  const safe = deckUpdate({ ...project, meetingSlides: annotated }, rows);
  assert.equal(safe.next.length, 4);
  assert.equal(safe.next[1].title, annotated[1].title);
  assert.equal(safe.next[2].body, "结果页手写分析");
  assert.equal(safe.next[2].rows, undefined);
  assert.equal(
    deckUpdate({ ...project, meetingSlides: safe.next }, rows).status,
    "same",
  );
});
test("Long selected text keeps complete Unicode codepoints and the nearest section heading", () => {
  const body = "模型🧠".repeat(162);
  const doc = "## 误差检查\n\n" + body;
  const slides = selectionSlides(doc, doc.indexOf(body), doc.length);
  assert.ok(slides.length > 1);
  assert.equal(slides[0].title, "误差检查");
  assert.equal(slides.map((s) => s.body).join(""), body);
  assert.ok(
    slides.every(
      (s) => Array.from(s.body).length <= 220 && s.body.isWellFormed(),
    ),
  );
});
test("Archived and ambiguous result sections are never treated as a single replacement target", () => {
  const old = results(project, older);
  for (const manuscript of [
    "## 历史实验\n\n" + old,
    text + old + "\n\n" + old,
    text + old + "\n\n## 实验结果\n\n" + old,
  ]) {
    const next = draftUpdate(Object.freeze({ ...project, manuscript }), rows);
    assert.equal(next.status, "insert");
    assert.equal(next.next.split(old).length, manuscript.split(old).length);
    assert.ok(next.next.includes(results(project, rows)));
  }
});
test("Unrecognized backup fields produce no write plan, frozen chart records stay unchanged", () => {
  for (const meetingSlides of [
    "custom deck",
    [null],
    [{ title: "表", body: "实验", rows: [null], range: 1 }],
    [{ title: "表", body: "实验", rows: {} }],
  ]) {
    assert.deepEqual(deckUpdate({ meetingSlides }, rows), {
      status: "invalid",
    });
  }
  assert.deepEqual(draftUpdate({ manuscript: {} }, rows), {
    status: "invalid",
  });
  const meetingSlides = Object.freeze(
    resultSlides(project, older).map((s) =>
      Object.freeze({
        ...s,
        rows: Object.freeze(s.rows.map((r) => Object.freeze({ ...r }))),
      }),
    ),
  );
  const changed = deckUpdate(
    Object.freeze({ ...project, meetingSlides }),
    rows,
  );
  assert.equal(changed.status, "changed");
  assert.deepEqual(meetingSlides, resultSlides(project, older));
});
test("CSV import reads only explicitly chosen own fields and never edits the input", () => {
  const fields = Object.freeze([
    "method",
    "Error",
    "date",
    "seed",
    "private",
    "__proto__",
  ]);
  const row = Object.freeze({
    method: "A",
    Error: "1.25",
    date: "2026-12-30",
    seed: "42",
    private: "omit",
  });
  const batch = Object.freeze(
    prepareCsv(fields, Object.freeze([row]), "Error"),
  );
  assert.deepEqual(runFromCsv(row, batch, "2026-12-31"), {
    name: "A",
    value: 1.25,
    date: "2026-12-30",
    context: "seed=42",
  });
  assert.equal(runFromCsv(row, batch, "", ["__proto__"]).context, undefined);
  assert.equal(runFromCsv(row, { ...batch, k: "__proto__" }, "").name, "");
  assert.equal(row.private, "omit");
});
