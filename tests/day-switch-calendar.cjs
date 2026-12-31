// Every file operation targets only the sample data in launch.cjs's isolated profile.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = (name) => q('.dock [aria-label="' + name + '"]').click(),
    nav = (name) => q('.front .projectNav [aria-label="' + name + '"]').click(),
    button = (view, name) =>
      view.getByRole("button", { name, exact: true }).click(),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);

  const title = "核对随机种子 251",
    row = q(".phPlan li").filter({ hasText: title }),
    agenda = q(".todo").filter({ hasText: title }),
    folder = q(".front .fileRow").filter({ hasText: "研究资料" }).first();
  const moveToTrash = async () => {
    await dock("文件");
    await folder.getByTitle("移到回收站").click();
    await folder.waitFor({ state: "detached" });
  };
  const assertHidden = async () => {
    await dock("日程");
    await q(".front .schedule").waitFor();
    assert.equal(
      await agenda.count(),
      0,
      "A recycled project cannot be edited as a standalone calendar task",
    );
    await key("Control+k");
    await q(".search input").fill(title);
    await q(".search .result")
      .filter({ hasText: "询问 Nexus AI" })
      .first()
      .waitFor();
    assert.equal(
      await q(".search .result b").filter({ hasText: title }).count(),
      0,
    );
    await key("Escape");
  };
  try {
    await resize(1330, 865);
    await dock("科研项目");
    await nav("项目概览");
    await q(".phPlan input[name=step]").fill(title);
    await key("Enter");
    await button(row, "加入今日");
    await button(row, "已安排今天");
    await agenda.waitFor();
    await button(agenda, "切换任务");
    assert.equal(
      await row.locator(".phDone").getAttribute("aria-pressed"),
      "true",
    );
    await moveToTrash();
    await assertHidden();
    await p.reload();
    await assertHidden();
    await dock("回收站");
    await folder.getByTitle("恢复").click();
    await dock("日程");
    await agenda.waitFor();
    assert.equal(await agenda.count(), 1);
    assert.equal(
      await agenda.locator(".check").getAttribute("aria-pressed"),
      "true",
    );
    await button(agenda, "查看项目任务");
    await row.waitFor();
    assert.equal(
      await row.locator(".phDone").getAttribute("aria-pressed"),
      "true",
    );
    await button(row, "标记未完成");
    await button(row, "已安排今天");
    assert.equal(
      await agenda.locator(".check").getAttribute("aria-pressed"),
      "false",
    );
    await shot("day-switch-calendar");
    console.log(
      "PASS folder in trash hides the project task across reload, restoration preserves identity and check state",
    );
    await moveToTrash();
    await assertHidden();
    await dock("回收站");
    await folder.getByTitle("永久删除").click();
    await q(".dialog .primary").click();
    await folder.waitFor({ state: "detached" });
    await dock("日程");
    await agenda.waitFor();
    assert.equal(await agenda.getByTitle("查看项目任务").count(), 0);
    await button(agenda, "切换任务");
    await p.reload();
    await dock("日程");
    await agenda.waitFor();
    assert.equal(
      await agenda.locator(".check").getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await agenda.count(), 1);
    console.log(
      "PASS permanent deletion leaves a single independent, editable calendar task",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("day-switch-calendar-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
