const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");

require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    dock = (t) => q('.dock [aria-label="' + t + '"]').click(),
    nav = (t) => q('.projectNav button[aria-label="' + t + '"]').click(),
    btn = (t) =>
      p.getByRole("button", { name: t, exact: true }).first().click(),
    graph = () => nav("知识图谱"),
    focus = (t) => q(".kgNode").filter({ hasText: t }).first().click(),
    dialog = async (name) => {
      if (name) await q(".dialog input").fill(name);
      await q(".dialog .primary").click();
    },
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function geometry() {
    const state = await q(".kgMap").evaluate((el) => {
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return [...el.querySelectorAll(".kgNode,.kgCaption")]
        .filter((e) => {
          const r = e.getBoundingClientRect();
          return (
            r.left < left - 1 ||
            r.top < top - 1 ||
            r.right > right + 1 ||
            r.bottom > bottom + 1
          );
        })
        .map((e) => e.innerText);
    });
    assert.deepEqual(state, []);
  }
  try {
    await resize(1420, 920);
    const pdf = await PDFDocument.create();
    pdf.addPage([620, 430]).drawText("Memory retention");
    pdf
      .addPage([620, 430])
      .drawText("Measure loss after every task.", { x: 25, y: 160 });
    await dock("学习中心");
    await q(".learnHub").getByText("新建课程", { exact: true }).last().click();
    await dialog("持续学习");
    const upload = p.waitForEvent("filechooser");
    await q(".learnHub").getByText("添加资料", { exact: true }).first().click();
    await (
      await upload
    ).setFiles({
      name: "任务顺序与遗忘.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await pdf.save()),
    });
    await q(".learnFile").filter({ hasText: ".pdf" }).first().click();
    await q(".handoutSheet canvas").first().waitFor();
    await p.getByTitle("下一页", { exact: true }).first().click();
    await btn("本页原文");
    await q(".extract").filter({ hasText: "Measure loss" }).waitFor();
    await p.getByTitle("收进课题 · 保存文献证据", { exact: true }).click();
    await p
      .getByLabel("证据解读")
      .fill("原型约束与完整方法应使用同一任务顺序。");
    await btn("保存证据");
    await dock("科研项目");
    await graph();
    await p.mouse.move(1, 1);
    await q(".desktop")
      .getByText(/已存到.*文献证据/)
      .waitFor({ state: "hidden" });
    await shot("graph-overview");
    await geometry();
    await focus("Measure loss");
    await btn("查看原文 · 第 2 页");
    await q(".front[data-app=paper] .pageCount")
      .filter({ hasText: "2 / 2" })
      .waitFor();
    await p.keyboard.press("Control+w");
    await btn("新建问题");
    const question = "原型约束能否降低遗忘率？";
    await dialog(question);
    assert.match(await q(".kgRail").innerText(), /Measure loss/);
    await btn("关联节点");
    await p.getByLabel("关联类型").selectOption("对照");
    await p.getByLabel("节点类型").selectOption("run");
    await p.getByLabel("搜索图谱", { exact: true }).fill("Baseline");
    await q(".kgRow").first().click();
    await q(".kgLink").filter({ hasText: "对照" }).waitFor();
    await p.mouse.move(1, 1);
    await shot("graph-question");
    await btn("查找路径");
    await p.getByLabel("搜索图谱", { exact: true }).fill(".pdf");
    await q(".kgRow").filter({ hasText: "任务顺序与遗忘.pdf" }).first().click();
    await q(".kgRoute").getByText("最短路径 · 2 步").waitFor();
    assert.match(await q(".kgRoute").innerText(), /摘自/);
    await p.mouse.move(1, 1);
    await shot("graph-path");
    await btn("回到课题");
    await btn("下一组节点");
    await btn("上一组节点");
    await btn("放大图谱");
    await btn("复位图谱");
    const green = q(".front .lights button:last-child");
    await green.click();
    await q('.desktop[data-app-full="research"]').waitFor();
    await p.mouse.move(1, 1);
    await shot("graph-full");
    await geometry();
    await green.click();
    await p.waitForTimeout(600);
    await p.reload();
    await q(".dock").waitFor();
    await resize(825, 625);
    await dock("科研项目");
    await graph();
    await shot("graph-compact");
    await geometry();
    await btn("搜索图谱节点");
    await p.getByLabel("搜索图谱", { exact: true }).fill(question);
    await q(".kgRow").first().click();
    await q(".kgLink").filter({ hasText: "对照" }).waitFor();
    await q(".kgPair")
      .filter({ hasText: "对照" })
      .getByTitle("移除手动关联")
      .click();
    assert.doesNotMatch(await q(".kgRail").innerText(), /对照/);
    await q(".kgRail").getByTitle("删除研究问题").click();
    await dialog();
    await focus("原型约束");
    await btn("节点详情");
    await btn("对比实验结果");
    await q(".prPlot").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS project graph, PDF evidence page, question, typed link to run, pagination, zoom, application fullscreen, compact search and relationship persistence",
    );
  } catch (e) {
    await shot("graph-error");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
