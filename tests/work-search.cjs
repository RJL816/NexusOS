const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    nav = (n) => q('.projectNav [aria-label="' + n + '"]').click(),
    key = (k) => p.keyboard.press(k),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function find(term, title, photo) {
    await key("Control+k");
    const field = q(".search input");
    await field.fill(term);
    const result = q(".search .result").filter({ hasText: title }).first();
    await result.waitFor();
    if (photo) await shot(photo);
    await result.click();
    await q(".search input").waitFor({ state: "hidden" });
    if (!term.startsWith(">")) await p.waitForTimeout(170);
  }
  const selected = () =>
    p.evaluate(() => {
      const el = document.activeElement;
      return el.value?.slice(el.selectionStart, el.selectionEnd);
    });
  try {
    await resize(1420, 915);
    await q('.dock [aria-label="科研项目"]').click();
    await nav("论文写作");
    await p
      .getByLabel("论文草稿")
      .fill(
        "# 约束强度与分类质量\n\n" +
          "对比方法与实验过程。\n".repeat(88) +
          "结论来自独立的消融验证。",
      );
    await nav("项目概览");
    const field = q(".phPlan input[name=step]");
    await field.fill("检查消融验证的重复试验");
    await field.press("Enter");
    await nav("研究笔记");
    await p.getByLabel("结论与下一步").fill("完成消融验证后，排查超参数。");
    await nav("组会汇报");
    await q(".pwPages button").nth(1).click();
    await p.getByLabel("汇报页正文").fill("根据消融验证的结果整理关键结论");
    await nav("科研周报");
    await q('[aria-label="上一周"]').click();
    await p.getByLabel("遇到的问题").fill("复查上周的消融验证");
    await find("消融验证", "论文写作", "search-in-research");
    assert.equal(await selected(), "消融验证");
    await find("消融验证", "组会汇报");
    assert.equal(await selected(), "消融验证");
    await find("消融验证", "遇到的问题");
    assert.equal(await selected(), "消融验证");
    await find("消融验证", "实验结论");
    assert.equal(await selected(), "消融验证");
    await find("消融验证", "项目任务");
    await q(".phPlan li").first().waitFor();
    await find(">latex", "LaTeX");
    await p.getByLabel("LaTeX 源码").fill("uniqueTest LabelTex");
    await find("labeltex", "LaTeX");
    assert.equal(await selected(), "LabelTex");
    await find("原型约束", "实验记录");
    await q(".study tr.workHit").first().waitFor();
    await find(">深色模式", "切换到深色模式");
    await nav("项目概览");
    await p.mouse.move(2, 530);
    await shot("routine-dark");
    await find("消融验证", "论文写作", "search-dark");
    assert.deepEqual(errors, []);
    console.log(
      "PASS Spotlight selects manuscript, slide, past report, conclusion, project step, LaTeX, raw run and commands",
    );
  } catch (e) {
    await shot("work-search-error");
    throw e;
  }
});
