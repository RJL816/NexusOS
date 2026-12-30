const start = require("./launch.cjs");
const assert = require("node:assert/strict");
start(async (p, shot, resize) => {
  p.setDefaultTimeout(5000);
  await resize(1340, 825);
  const win = (id) => p.locator('[data-app="' + id + '"]');
  const dock = (id) => p.locator('.dock [aria-label="' + id + '"]').click();
  const text = (id, name) =>
    win(id).getByText(name, { exact: true }).first().click();
  const label = (id, name) =>
    win(id).getByTitle(name, { exact: true }).first().click();
  async function capture(name) {
    await p.mouse.move(4, 4);
    await shot("ux-apps-" + name);
    console.log(
      name,
      await p.locator(".win.front").evaluate((w) =>
        Array.from(w.querySelectorAll(".bar,.scroll,textarea,.side,select"))
          .filter(
            (el) =>
              el.scrollWidth > el.clientWidth + 8 ||
              el.scrollHeight > el.clientHeight + 8,
          )
          .map((el) => [
            el.className,
            el.scrollWidth,
            el.clientWidth,
            el.scrollHeight,
            el.clientHeight,
          ]),
      ),
    );
  }
  async function flow(name, fn) {
    try {
      await fn();
    } catch (e) {
      process.exitCode = 1;
      console.log(name, e.message);
      await capture(name + "-error");
    }
  }
  await flow("experiment", async () => {
    await dock("科研项目");
    await capture("study");
    await p.keyboard.press("Control+Alt+ArrowLeft");
    await capture("studySide");
    await resize(1000, 685);
    await capture("studySmall");
    await resize(1340, 825);
    await text("research", "发送到画布");
    await capture("board");
    await label("board", "适应画布");
    await capture("boardFit");
    const result = win("board").locator(".studySnapshot");
    assert.match(await result.innerText(), /79\.5/);
    assert.match(await result.innerText(), /\+6\.5/);
    await label("board", "查看摘录");
    assert.match(
      await win("board").locator(".studyCard textarea").inputValue(),
      /79\.5/,
    );
    await label("board", "查看实时对比");
    console.log("PASS study card and report snapshot");
  });
  await flow("assistant", async () => {
    await label("board", "询问 AI");
    await capture("AIstart");
    const input = win("ai").locator(".composer textarea");
    await input.fill("哪项方法相比基线提升最大？请列出具体数值。");
    await input.press("Enter");
    await capture("AIdone");
    const answer = await win("ai").locator(".msg.assistant").last().innerText();
    assert.match(answer, /完整方法/);
    assert.match(answer, /\+6\.5/);
    console.log("PASS selected card offline comparison");
  });
  await flow("report", async () => {
    await dock("科研项目");
    await text("research", "生成实验报告");
    await capture("reportEdit");
    await text("notes", "阅读");
    await capture("reportRead");
  });
  await flow("studio", async () => {
    await dock("编程工坊");
    await text("studio", "创建网页项目");
    await capture("studioStart");
    await win("studio")
      .locator("input")
      .fill("生成一个柱状图，比较持续学习消融实验中各个模型的精度");
    await text("studio", "使用模板");
    await text("studio", "运行");
    await capture("studio");
    await p.keyboard.press("Control+Alt+ArrowRight");
    await resize(1024, 685);
    await capture("studioSmall");
    const frame = p.frameLocator("iframe");
    assert.equal(await frame.locator("details").count(), 4);
    assert.match(await frame.locator("details").first().innerText(), /79\.5/);
    await frame.locator("summary").last().click();
    assert.ok(await frame.locator("details p").last().isVisible());
    await text("studio", "代码");
    assert.ok(await win("studio").locator(".code textarea").isVisible());
    await text("studio", "预览");
    assert.ok(await frame.locator("summary").first().isVisible());
    console.log("PASS chart data, disclosure, compact editor and preview");
  });
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
