// A disposable old workspace with synthetic PaperInsight metadata, no PDF
// backend or account. Check the dark theme and drafts with manual sections.
const assert = require("node:assert/strict");
const JSZip = require("jszip");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /\.tests[\\/]session-\d+$/);
  const q = (s) => p.locator(s),
    nav = (t) => q('.projectNav button[aria-label="' + t + '"]').click(),
    btn = (t) =>
      q(".win.front").getByRole("button", { name: t, exact: true }).first(),
    sheet = q("dialog.prSyncSheet[open]"),
    draft = p.getByLabel("论文草稿", { exact: true }),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const paper = {
    key: "test-publication",
    title: "Long-term retention",
    authors: ["A. Example", "B. Demo"],
    year: 2024,
    doi: "10.0000/example",
  };
  const source =
    "A. Example, B. Demo. Long-term retention. 2024. DOI 10.0000/example";
  const project = {
    id: "research-1",
    parent: "",
    type: "research",
    name: "自定义稿件保护",
    updated: 1,
    refs: [],
    runs: [
      { id: "test-row", name: "Baseline", value: 81.25, date: "2026-12-30" },
    ],
    text: "如何衡量长期记忆？",
    conclusion: "尚需复核。",
    papers: [paper],
    evidence: [
      {
        id: "test-clip",
        paperRef: { key: paper.key },
        title: paper.title,
        page: 4,
        quote: "Report within-task uncertainty.",
        note: "注明重复次数。",
        date: "2026-12-30",
      },
    ],
    meetingSlides: [
      { title: "导师的意见", body: "跨任务对比要保持评估条件相同。" },
    ],
  };
  const backup = new JSZip();
  backup.file(
    "workspace.json",
    JSON.stringify({
      items: [project],
      tasks: [],
      cfg: {
        wall: 4,
        skin: 2,
        dark: true,
        endpoint: "http://localhost:11434/v1",
      },
      bookmarks: [],
      chat: [],
    }),
  );
  try {
    await resize(1190, 810);
    await q('.dock [aria-label="设置"]').click();
    await p.getByText("数据与应用", { exact: true }).first().click();
    const open = p.waitForEvent("filechooser");
    await p.getByText("恢复备份", { exact: true }).first().click();
    await (
      await open
    ).setFiles({
      name: "legacy.zip",
      mimeType: "application/zip",
      buffer: await backup.generateAsync({ type: "nodebuffer" }),
    });
    await q(".dialog .primary").click();
    await q(".desktop.dark").waitFor();
    await q('.dock [aria-label="科研项目"]').click();
    await nav("论文写作");
    assert.ok((await draft.inputValue()).includes("[1] " + source));
    const custom =
      "# 独立论文\n\n## 实验结果\n\n| 自定义 | 成绩 |\n|---|---|\n| 自编 | 78 |\n\n补充异常情况。\n\n## 参考文献\n\n[添加文献并核对书目信息]";
    await draft.fill(custom);
    await nav("文献证据");
    await p.getByLabel("搜索文献证据").fill("注明重复次数");
    await p.getByLabel("编辑证据解读").fill("保留随机种子与误差区间。");
    await btn("引用到论文").click();
    const cited = await draft.inputValue();
    assert.ok(cited.includes("[1] " + source));
    assert.ok(cited.includes("保留随机种子与误差区间。"));
    assert.ok(cited.includes("Long-term retention · 第 4 页"));
    await btn("插入实验表").click();
    await sheet.waitFor();
    assert.ok(await sheet.getByLabel("同步到论文草稿").isChecked());
    assert.equal(await sheet.getByLabel("同步到组会汇报").isChecked(), false);
    await shot("day-research-dark");
    await sheet.getByText("确认更新").click();
    await sheet.waitFor({ state: "detached" });
    const final = await draft.inputValue();
    assert.ok(final.includes("| 自编 | 78 |"));
    assert.ok(final.includes("补充异常情况。"));
    assert.ok(final.includes("| Baseline | 1 | 81.25 | 基线 |"));
    assert.ok(final.includes("[1] " + source));
    await nav("组会汇报");
    assert.equal(await q(".pwPages>div button").count(), 1);
    await btn("插入实验图").click();
    await sheet.getByText("确认更新").click();
    await sheet.waitFor({ state: "detached" });
    assert.equal(await q(".pwPages>div button").count(), 2);
    assert.equal(await p.getByLabel("汇报页标题").inputValue(), "导师的意见");
    await q(".pwPages>div button").last().click();
    assert.match(await q(".pwGraph").innerText(), /81\.25/);
    await nav("结果对比");
    await btn("同步到论文和组会").click();
    assert.ok(await sheet.getByText("确认更新").isDisabled());
    await sheet.getByLabel("打开论文草稿").click();
    await draft.waitFor();
    assert.equal(await draft.inputValue(), final);
    assert.deepEqual(errors, []);
    console.log(
      "PASS dark legacy draft, PaperInsight author/year/DOI, add one target at a time, keep custom table and meeting, no-op when already current",
    );
  } catch (e) {
    await shot("day-research-legacy-error");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
