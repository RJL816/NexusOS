// Full working session in the launcher's empty profile and a synthetic paper.
const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    dock = (t) => q('.dock [aria-label="' + t + '"]').click(),
    nav = (t) => q('.projectNav button[aria-label="' + t + '"]').click(),
    action = (name) =>
      q(".win.front").getByRole("button", { name, exact: true }).first(),
    press = (k) => p.keyboard.press(k),
    editor = p.getByLabel("论文草稿", { exact: true }),
    title = p.getByLabel("汇报页标题"),
    body = p.getByLabel("汇报页正文"),
    sheet = q("dialog.prSyncSheet[open]"),
    chart = q(".pwPages button").filter({ hasText: "主要比较" }).first(),
    abstract = "观察不同随机种子下的历史任务保留率。",
    comment = "只比较同一任务顺序下的结果。",
    caption = "组会保留的手写分析，需补充独立重复。",
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const write = async (name) => {
    await q(".dialog input").fill(name);
    await q(".dialog .primary").click();
  };
  const compare = async () => {
    await sheet.waitFor();
    assert.ok(await sheet.getByLabel("同步到论文草稿").isChecked());
    assert.ok(await sheet.getByLabel("同步到组会汇报").isChecked());
    const row = sheet.locator("tr").filter({ hasText: "完整方法" }).first();
    assert.match(await row.innerText(), /79\.5/);
    assert.match(await row.locator(".prSyncUpdated").innerText(), /^80 ±/);
    await sheet.getByLabel("对照组会汇报").click();
    assert.match(await row.innerText(), /79\.5/);
  };
  async function viewport() {
    assert.deepEqual(
      await sheet.evaluate((el) =>
        [el, ...el.querySelectorAll("section,table,footer")]
          .filter((t) => t.scrollWidth > t.clientWidth + 1)
          .map((t) => t.tagName),
      ),
      [],
    );
  }
  try {
    await resize(1450, 930);
    await dock("科研项目");
    await nav("论文写作");
    await editor.fill(
      (await editor.inputValue()).replace(
        "[概括问题、方法、主要发现和适用条件]",
        abstract,
      ),
    );
    await nav("组会汇报");
    await q(".pwPages button").filter({ hasText: "Accuracy" }).first().click();
    await title.fill("主要比较");
    await body.fill(caption);
    await q('[title="新增一页"]').click();
    await title.fill("待讨论的问题");
    await body.fill("训练设置是否公平？");
    const initialSlides = await q(".pwPages>div button").count();
    const pdf = await PDFDocument.create();
    pdf.addPage([720, 450]).drawText("Sequential learning", { x: 40, y: 250 });
    pdf
      .addPage([720, 450])
      .drawText("Measure retention after every task.", { x: 40, y: 295 });
    await dock("学习中心");
    await q(".learnHub").getByText("新建课程", { exact: true }).last().click();
    await write("持续学习研讨课");
    const upload = p.waitForEvent("filechooser");
    await q(".learnHub").getByText("添加资料", { exact: true }).first().click();
    await (
      await upload
    ).setFiles({
      name: "度量协议.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    });
    await q(".learnFile").filter({ hasText: "度量协议.pdf" }).first().click();
    await q(".handoutSheet canvas").first().waitFor();
    await p.getByTitle("下一页", { exact: true }).first().click();
    await action("本页原文").click();
    await q(".extract").filter({ hasText: "Measure retention" }).waitFor();
    await p.getByTitle("收进课题 · 保存文献证据", { exact: true }).click();
    await p.getByLabel("证据解读").fill(comment);
    await action("保存并查看").click();
    await q(".front .researchEvidence blockquote").waitFor();
    await shot("day-research-evidence");
    await action("在图谱中查看").click();
    await q(".kgNode[aria-current=true]")
      .filter({ hasText: "retention" })
      .waitFor();
    await action("编辑解读").click();
    assert.equal(await p.getByLabel("编辑证据解读").inputValue(), comment);
    await action("在图谱中查看").click();
    await shot("day-research-node");
    await action("引用到论文").click();
    const selected = () =>
      editor.evaluate((t) => t.value.slice(t.selectionStart, t.selectionEnd));
    await q('.front textarea[aria-label="论文草稿"]:focus').waitFor();
    assert.match(await selected(), /度量协议.pdf · 第 2 页/);
    assert.ok((await selected()).includes(comment));
    assert.ok((await editor.inputValue()).includes(abstract));
    await shot("day-research-writing");
    await action("选段加入组会").click();
    assert.ok((await body.inputValue()).includes(comment));
    assert.equal(await q(".pwPages>div button").count(), initialSlides + 1);
    await nav("文献证据");
    await action("引用到论文").click();
    await action("选段加入组会").click();
    assert.equal(await q(".pwPages>div button").count(), initialSlides + 1);
    await nav("论文写作");
    assert.equal((await editor.inputValue()).split(comment).length, 2);
    console.log(
      "PASS read page 2, reveal evidence, graph round trip, cite and reselect one excerpt, append to custom meeting once",
    );
    await nav("实验本");
    await action("新建实验本").click();
    await write("第三次独立重复");
    await q(".nbCell.python .cm-content").first().click();
    await press("Control+End");
    await p.keyboard.insertText(
      "\nscores = [80,81,82]\nprint(sum(scores)/len(scores))",
    );
    await press("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").filter({ hasText: "81.0" }).waitFor();
    await p.getByTitle("将当前单元的结果记入项目").click();
    await p.getByLabel("实验方法").fill("完整方法");
    await p.getByLabel("实验条件").fill("seed=2027");
    await action("保存并对比").click();
    await q(".study table").getByText("完整方法").waitFor();
    await action("同步到论文和组会").click();
    await compare();
    await viewport();
    await p.mouse.move(1, 1);
    await shot("day-research-compare");
    await press("Escape");
    await sheet.waitFor({ state: "detached" });
    await nav("论文写作");
    assert.match(await editor.inputValue(), /79\.5/);
    await action("更新实验表").click();
    assert.ok(!(await sheet.getByLabel("同步到组会汇报").isChecked()));
    await sheet.getByLabel("同步到组会汇报").check();
    await compare();
    await resize(838, 610);
    await viewport();
    await shot("day-research-compact");
    await sheet.getByText("确认更新").click();
    await sheet.waitFor({ state: "detached" });
    const updated = await editor.inputValue();
    assert.match(updated, /\| 完整方法 \| 3 \| 80 ±/);
    assert.ok(updated.includes(abstract) && updated.includes(comment));
    assert.match(updated, /\[1\] 度量协议\.pdf/);
    assert.doesNotMatch(updated, /79\.5/);
    await resize(1450, 930);
    await nav("组会汇报");
    await chart.click();
    assert.equal(await body.inputValue(), caption);
    assert.match(await q(".pwGraph").innerText(), /80 ±/);
    assert.equal(await q(".pwPages>div button").count(), initialSlides + 1);
    await q(".pwPages button").filter({ hasText: "待讨论的问题" }).click();
    assert.equal(await body.inputValue(), "训练设置是否公平？");
    await q(".front .verTrigger").click();
    await q("dialog.versions").getByText("更新实验结果前").waitFor();
    assert.match(
      await q("dialog.versions pre").innerText(),
      /完整方法 · n = 2 · 79\.5/,
    );
    await q("dialog.versions").getByText("对照当前内容").click();
    assert.match(
      await q("dialog.versions pre").innerText(),
      /完整方法 · n = 3 · 80 ±/,
    );
    await press("Escape");
    await p.reload();
    await dock("科研项目");
    await nav("论文写作");
    assert.equal(await editor.inputValue(), updated);
    await q(".front .verTrigger").click();
    await q("dialog.versions").getByText("更新实验结果前").waitFor();
    assert.match(await q("dialog.versions pre").textContent(), /79\.5/);
    await press("Escape");
    await nav("组会汇报");
    await chart.click();
    assert.match(await q(".pwGraph").innerText(), /80 ±/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS saved Python run, compare before applying, cancel, preview both targets, update just data, preserve manual text and chart notes, snapshots and relaunch",
    );
  } catch (e) {
    await shot("day-research-error");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
