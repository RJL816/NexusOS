const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    nav = (n) => q('.projectNav [aria-label="' + n + '"]').click(),
    btn = (b, label) =>
      b.getByRole("button", { name: label, exact: true }).click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1400, 910);
    await q('.dock [aria-label="科研项目"]').click();
    await nav("项目概览");
    await nav("研究笔记");
    await p.keyboard.press("Alt+ArrowLeft");
    await q(".ph").waitFor();
    await btn(q(".projectHistory"), "前进");
    await q(".study textarea").first().waitFor();
    await btn(q(".projectHistory"), "后退");
    const text = q(".phPlan input[name=step]"),
      row = q(".phPlan li").first(),
      agenda = q(".todo").filter({ hasText: "核对随机种子" });
    await text.fill("核对随机种子");
    await nav("实验本");
    await nav("项目概览");
    assert.equal(await text.inputValue(), "核对随机种子");
    await text.press("Enter");
    await text.fill("检查各方法的准确率和原始日志是否一致");
    await text.press("Enter");
    await btn(row, "加入今日");
    await btn(row, "已安排今天");
    await agenda.waitFor();
    assert.equal(await agenda.count(), 1);
    await btn(agenda, "切换任务");
    await btn(agenda, "编辑任务");
    await q(".dialog input").fill("核对随机种子 42");
    await q(".dialog .primary").click();
    await btn(agenda, "查看项目任务");
    const step = q(".phPlan li").filter({ hasText: "42" });
    await step.waitFor();
    assert.equal(
      await step.locator("button.phDone").getAttribute("aria-pressed"),
      "true",
    );
    await btn(step, "标记未完成");
    await btn(step, "删除任务");
    await btn(q(".phUndo"), "撤销");
    await btn(step, "已安排今天");
    await agenda.waitFor();
    assert.equal(
      await agenda.locator(".check").getAttribute("aria-pressed"),
      "false",
    );
    await btn(agenda, "查看项目任务");
    await btn(step, "更改待办日期");
    await step.locator("input").fill("2030-02-13");
    await btn(step, "确定");
    await p.reload();
    await q('.dock [aria-label="科研项目"]').click();
    await step.getByText("2030-02-13").waitFor();
    await shot("routine-project");
    await resize(880, 685);
    await shot("routine-narrow");
    assert.equal(
      await q(".projectBody").evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
      true,
    );
    await btn(step, "2030-02-13");
    await agenda.waitFor();
    await btn(agenda, "从日程移除，保留项目任务");
    await q(".schedule").getByText("撤销", { exact: true }).click();
    await agenda.waitFor();
    await btn(agenda, "查看项目任务");
    await btn(step, "标记完成");
    assert.deepEqual(errors, []);
    console.log(
      "PASS project history, schedule, mirrors, edits, undo, reschedule, persistence and compact layout",
    );
  } catch (e) {
    await shot("routine-error");
    throw e;
  }
});
