const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Papa = require("papaparse");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    nav = (t) => q('.projectNav [aria-label="' + t + '"]').click(),
    btn = (t) =>
      q(".win.front").getByRole("button", { name: t, exact: true }).first(),
    panel = q(".study .prCsv"),
    rows = q(".study table tbody tr"),
    undo = q(".prRunUndo").getByText("撤销", { exact: true }),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function upload(content) {
    const open = p.waitForEvent("filechooser");
    await btn("导入 CSV").click();
    await (
      await open
    ).setFiles({
      name: "results.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(content),
    });
    await panel.waitFor();
  }
  async function apply() {
    await btn("导入").click();
    await q(".dialog .primary").click();
    await panel.waitFor({ state: "hidden" });
  }
  try {
    await resize(1240, 828);
    await q('.dock [aria-label="科研项目"]').click();
    await nav("结果对比");
    const initial = await rows.allInnerTexts();
    await upload(
      "seed,日期,方法,Score,context,备注编号\n42,2025/3/12,Proposed,93.4,local-split,private-id\n43,2025-03-13,Proposed,95.6,second,hidden\n44,2025-03-14,Reference,88.1,context,skip",
    );
    assert.equal(await panel.getByLabel("CSV 方法").inputValue(), "方法");
    assert.equal(await panel.getByLabel("CSV 指标").inputValue(), "Score");
    await panel.locator("summary").click();
    assert.equal(await panel.getByLabel("seed").isChecked(), true);
    assert.equal(await panel.getByLabel("备注编号").isChecked(), false);
    assert.match(
      await panel.locator(".prCsvSample").innerText(),
      /seed=42 · local-split/,
    );
    await shot("day-research-csv");
    await apply();
    await nav("原始数据");
    assert.equal(await rows.count(), 3);
    const row = rows.first();
    assert.match(await row.innerText(), /2025-03-12/);
    assert.equal(
      await row.locator("input").inputValue(),
      "seed=42 · local-split",
    );
    const file = path.join(
      await app.evaluate(({ app }) => app.getPath("userData")),
      "roundtrip.csv",
    );
    assert.match(file, /\.tests[\\/]session-/);
    await app.evaluate(({ session, app }, file) => {
      app.runFile = new Promise((done) =>
        session.defaultSession.once("will-download", (_, it) => {
          it.setSavePath(file);
          it.once("done", (_, s) => done(s));
        }),
      );
    }, file);
    await btn("导出 CSV").click();
    assert.equal(await app.evaluate(({ app }) => app.runFile), "completed");
    const csv = fs.readFileSync(file, "utf8");
    assert.deepEqual(Papa.parse(csv, { header: true }).meta.fields, [
      "method",
      "Score",
      "date",
      "context",
    ]);
    assert.doesNotMatch(csv, /private-id|hidden/);
    await row.getByTitle("删除记录").click();
    assert.equal(await rows.count(), 2);
    await undo.click();
    assert.equal(await rows.count(), 3);
    assert.equal(
      await row.locator("input").inputValue(),
      "seed=42 · local-split",
    );
    await undo.click();
    assert.equal(await rows.count(), 8);
    await nav("结果对比");
    assert.deepEqual(await rows.allInnerTexts(), initial);
    await upload(csv);
    assert.equal(await panel.getByLabel("CSV 记录日期").inputValue(), "date");
    await apply();
    await nav("原始数据");
    assert.equal(
      await row.locator("input").inputValue(),
      "seed=42 · local-split",
    );
    assert.match(await row.innerText(), /2025-03-12/);
    await resize(830, 590);
    await upload("method,Score,date,context\nA,82,2025-02-30,check");
    assert.ok(
      await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await btn("导入").click();
    await q(".toast").filter({ hasText: "日期无效" }).waitFor();
    assert.equal(await rows.count(), 3);
    await panel.getByLabel("CSV 记录日期").selectOption("");
    await btn("导入").click();
    await nav("原始数据");
    assert.equal(await rows.count(), 4);
    await undo.click();
    assert.equal(await rows.count(), 3);
    await p.reload();
    await q('.dock [aria-label="科研项目"]').click();
    await nav("原始数据");
    assert.equal(
      await row.locator("input").inputValue(),
      "seed=42 · local-split",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS CSV column mapping and opt-in extra metadata, stable 4-column export, context and dates round trip, atomic invalid date rejection, undo import, replacement and deletion, restart",
    );
  } catch (e) {
    await shot("day-research-csv-error");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
