const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");
const fs = require("node:fs"),
  path = require("node:path"),
  JSZip = require("jszip");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = (name) => q('.dock [aria-label="' + name + '"]').click(),
    label = (name) => p.getByTitle(name, { exact: true }).first(),
    button = (name) => p.getByRole("button", { name, exact: true }).first();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await resize(1440, 900);
  try {
    const pdf = await PDFDocument.create();
    pdf
      .addPage([720, 405])
      .drawText("Learning dynamics", { x: 40, y: 235, size: 24 });
    pdf
      .addPage([720, 405])
      .drawText("We evaluate forgetting after each task.", {
        x: 40,
        y: 210,
        size: 22,
      });
    await dock("学习中心");
    await q(".learnHub").getByText("新建课程", { exact: true }).last().click();
    await q(".dialog input").fill("持续学习");
    await q(".dialog .primary").click();
    const chooser = p.waitForEvent("filechooser");
    await q(".learnHub").getByText("添加资料", { exact: true }).first().click();
    await (
      await chooser
    ).setFiles({
      name: "实验设计.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    });
    await q(".learnFile").filter({ hasText: "实验设计.pdf" }).first().click();
    await q(".handoutSheet canvas").first().waitFor();
    await label("下一页").click();
    await button("本页原文").click();
    await q(".extract").filter({ hasText: "forgetting" }).waitFor();
    await label("收进课题 · 保存文献证据").click();
    assert.match(await p.getByLabel("原文摘录").inputValue(), /forgetting/);
    await p
      .getByLabel("证据解读")
      .fill("固定任务顺序，比较各方法在旧任务上的表现。");
    await button("保存证据").click();
    await q(".captureEvidence").waitFor({ state: "hidden" });
    await label("上一页").click();
    await dock("科研项目");
    await button("文献证据").click();
    await q(".researchEvidence blockquote").waitFor();
    await q(".researchEvidence .ell").first().click();
    await q(".front[data-app=paper] .pageCount")
      .filter({ hasText: "2 / 2" })
      .waitFor();
    await p.keyboard.press("Control+w");
    await p.reload();
    await q(".dock").waitFor();
    await dock("科研项目");
    await button("文献证据").click();
    assert.match(
      await q(".researchEvidence textarea").inputValue(),
      /固定任务顺序/,
    );
    await button("结果对比").click();
    await p.mouse.move(2, 2);
    await p.waitForTimeout(350);
    await shot("research-19");
    const target = path.resolve(".tests/lab-" + Date.now() + ".zip");
    await app.evaluate(({ session, app }, file) => {
      app.zipReady = new Promise((resolve) => {
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(file);
          item.once("done", (_, state) => resolve(state));
        });
      });
    }, target);
    await q(".reproduce button").last().click();
    const state = await app.evaluate(({ app }) =>
      Promise.race([
        app.zipReady,
        new Promise((resolve) => setTimeout(() => resolve("timeout"), 12000)),
      ]),
    );
    assert.equal(state, "completed");
    const zip = await JSZip.loadAsync(fs.readFileSync(target));
    const report = await zip.file("report.md").async("string");
    assert.match(report, /第 2 页/);
    assert.match(report, /forgetting/);
    assert.equal(
      JSON.parse(await zip.file("analysis.ipynb").async("string")).nbformat,
      4,
    );
    assert.equal(
      JSON.parse(await zip.file("evidence.json").async("string"))[0].page,
      2,
    );
    assert.equal(
      (await zip.file("runs.csv").async("string")).split(/\r?\n/).length,
      9,
    );
    fs.unlinkSync(target);
    await q(".reproduce button").first().click();
    await q(".nbCell.python .cm-content").first().click();
    await p.keyboard.press("Control+Enter");
    await q(".dialog")
      .filter({ hasText: "允许运行" })
      .or(q(".dialog").filter({ hasText: "运行 Python" }))
      .locator(".primary")
      .first()
      .click();
    await q(".nbOut pre").filter({ hasText: "79.5000" }).first().waitFor();
    assert.match(await q(".nbOut").first().innerText(), /\+6\.5000/);
    await shot("research-run-19");
    await label("返回实验对比").click();
    await q(".front .reproduce").waitFor();
    await button("生成实验报告").click();
    assert.match(
      await q(".front .write").inputValue(),
      /实验设计.pdf · 第 2 页/,
    );
    await dock("设置");
    await q(".front .side").getByText("关于", { exact: true }).click();
    await q(".osUpdates").waitFor();
    await shot("about-19");
    assert.deepEqual(errors, []);
    console.log(
      "PASS PDF evidence, original page, restart, Markdown, ZIP with Jupyter, Python mean and baseline delta, update panel",
    );
  } catch (error) {
    await shot("research-error");
    throw error;
  }
});
