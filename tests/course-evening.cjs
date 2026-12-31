// Continue the morning's course in the very same workspace and project.
// Exercise a literature citation, a second kernel, an evening update and next-day return.
const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");

module.exports = async function continueDay({
  p,
  shot,
  resize,
  project,
  cell,
  note,
  original,
  verifyGuest,
  errors,
}) {
  const q = (s) => p.locator(s),
    front = q(".win.front"),
    key = (k) => p.keyboard.press(k),
    dock = (name) => q('.dock [aria-label="' + name + '"]').click(),
    nav = (name) =>
      front.locator('.projectNav [aria-label="' + name + '"]').click(),
    click = (name) =>
      front.getByRole("button", { name, exact: true }).first().click(),
    draft = front.getByLabel("论文草稿", { exact: true }),
    caption = front.getByLabel("汇报页正文"),
    memo = "以相同的指令序列测量平均周期。",
    question = "下周讨论不同采样方式的影响。",
    selectTask = async () => {
      await dock("日程");
      await front
        .locator(".todo")
        .filter({ hasText: "复现实验基线" })
        .locator(".sourceTask")
        .click();
      await front.locator(".nbDesk").waitFor();
      assert.equal(
        await front.locator(".nbCell.current").getAttribute("data-cell-id"),
        cell,
      );
    };

  await resize(1450, 930);
  await dock("科研项目");
  await nav("论文写作");
  assert.match(await draft.inputValue(), /课堂基线/);
  await draft.fill((await draft.inputValue()) + "\n\n" + memo);
  await nav("组会汇报");
  await front
    .locator(".pwPages button")
    .filter({ hasText: "平均时钟周期" })
    .first()
    .click();
  await caption.fill(question);

  const pdf = await PDFDocument.create();
  pdf.addPage([700, 440]).drawText("Scheduling policies", { x: 40, y: 330 });
  pdf
    .addPage([700, 440])
    .drawText("Compare the mean cycles of the same trace.", { x: 40, y: 300 });
  await dock("文件");
  const chooser = p.waitForEvent("filechooser");
  await front.getByText("导入文件", { exact: true }).first().click();
  await (
    await chooser
  ).setFiles({
    name: "调度协议.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await pdf.save()),
  });
  await front
    .locator("button[data-file]")
    .filter({ hasText: "调度协议.pdf" })
    .first()
    .click();
  await front.locator(".handoutSheet canvas").first().waitFor();
  await front.getByTitle("下一页", { exact: true }).click();
  await click("本页原文");
  await front.locator(".extract").filter({ hasText: "same trace" }).waitFor();
  await front.getByTitle("收进课题 · 保存文献证据", { exact: true }).click();
  await front.getByLabel("目标课题").selectOption({ label: project });
  await front.getByLabel("证据解读").fill("仅改变调度策略。");
  await click("保存并查看");
  await front.locator(".researchEvidence blockquote").waitFor();
  await click("在图谱中查看");
  await front
    .locator(".kgNode[aria-current=true]")
    .filter({ hasText: "trace" })
    .waitFor();
  await click("引用到论文");
  await q('.front textarea[aria-label="论文草稿"]:focus').waitFor();
  assert.match(await draft.inputValue(), /调度协议\.pdf · 第 2 页/);
  await click("选段加入组会");
  assert.match(await caption.inputValue(), /仅改变调度策略/);
  await shot("day-long-cite");
  await verifyGuest(original);
  console.log(
    "PASS same course project from morning sample through PDF page 2, evidence, graph, citation and talk",
  );

  await nav("实验本");
  await click("新建实验本");
  await q(".dialog input").fill("负载对照");
  await q(".dialog .primary").click();
  const editor = front.locator(".nbCell.python .cm-content").first();
  await editor.click();
  await key("Control+a");
  await p.keyboard.insertText(
    "cycles = [33, 48, 69]\nprint(sum(cycles) / len(cycles))",
  );
  await key("Control+Enter");
  await q(".dialog .primary").click();
  await front
    .locator(".nbOut pre")
    .filter({ hasText: "50.0" })
    .first()
    .waitFor();
  await front.getByTitle("将当前单元的结果记入项目").click();
  assert.equal(await front.locator(".metricEntry strong").innerText(), project);
  await front.getByLabel("实验方法").fill("调度对照");
  await front.getByLabel("实验条件").fill("第二组");
  await click("保存并对比");
  await front.locator(".study table").getByText("调度对照").waitFor();
  await click("同步到论文和组会");
  const sheet = q("dialog.prSyncSheet[open]");
  await sheet.waitFor();
  assert.ok(await sheet.getByLabel("同步到论文草稿").isChecked());
  assert.ok(await sheet.getByLabel("同步到组会汇报").isChecked());
  assert.match(
    await sheet.locator("tr").filter({ hasText: "调度对照" }).innerText(),
    /50[\s\S]*\+2/,
  );
  await shot("day-long-results");
  await sheet.getByText("确认更新").click();
  await sheet.waitFor({ state: "detached" });
  await nav("论文写作");
  const saved = await draft.inputValue();
  for (const piece of [
    "平均时钟周期（越低越好）",
    "课堂基线",
    "调度对照",
    "调度协议.pdf · 第 2 页",
    "仅改变调度策略",
    memo,
  ])
    assert.ok(saved.includes(piece), piece);
  await nav("组会汇报");
  await front
    .locator(".pwPages button")
    .filter({ hasText: "平均时钟周期" })
    .first()
    .click();
  assert.equal(await caption.inputValue(), question);
  assert.match(await front.locator(".pwGraph").innerText(), /调度对照/);
  await verifyGuest(original);
  console.log(
    "PASS same-day independent experiment updates both documents, retaining the evidence and hand-written comments",
  );
  await selectTask();
  await front.locator(".nbCell.current .cm-content").click();
  await key("Control+End");
  await p.keyboard.insertText("\nprint('morning', sum(cycles))");
  await key("Control+Enter");
  await front
    .locator(".nbOut pre")
    .filter({ hasText: "morning 144" })
    .first()
    .waitFor();
  await q("header .pythonStatus").click();
  assert.equal(await q(".kernelMenu .kernelRow").count(), 2);
  await shot("day-long-return");
  await key("Escape");
  await verifyGuest(original);
  console.log(
    "PASS evening calendar returns to the morning cell, still holding its own cycles sum of 144 instead of 150",
  );
  await p.reload();
  await q(".dock").waitFor();
  await selectTask();
  await front
    .locator(".nbOut pre")
    .filter({ hasText: "morning 144" })
    .first()
    .waitFor();
  assert.equal(await q("header .pythonStatus").count(), 0);
  await dock("科研项目");
  await nav("论文写作");
  assert.equal(await draft.inputValue(), saved);
  await nav("项目资料");
  await front
    .locator(".prLinkedRow")
    .filter({ hasText: "随堂笔记" })
    .locator(".attachmentOpen")
    .click();
  assert.equal(await front.locator("textarea.write").inputValue(), note);
  assert.deepEqual(errors, []);
  console.log(
    "PASS next-day reload has both results and original linked note without a running kernel",
  );
};
