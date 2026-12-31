// Capture-phase window shortcuts must not change apps behind a native modal.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = (name) => q('.dock [aria-label="' + name + '"]').click(),
    nav = (name) => q('.front .projectNav [aria-label="' + name + '"]').click(),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);

  try {
    await resize(1260, 780);
    await dock("笔记");
    await dock("科研项目");
    await nav("论文写作");
    const body = p.getByLabel("论文草稿");
    await body.fill("# 组会后的方案\n明天复跑两个种子");
    await q(".front .verTrigger").click();
    const modal = q("dialog.versions[open]"),
      label = modal.getByLabel("版本名称");
    await label.fill("下一轮实验前");
    const front = () => q(".win.front").getAttribute("data-app");
    for (const combination of [
      "Control+Tab",
      "Control+Shift+Tab",
      "Control+k",
      "Control+w",
    ]) {
      await key(combination);
      assert.equal(
        await front(),
        "research",
        combination + " switched apps behind the version dialog",
      );
      assert.equal(await q(".switcher, .search").count(), 0);
      assert.equal(await label.inputValue(), "下一轮实验前");
      assert.equal(
        await label.evaluate((el) => document.activeElement === el),
        true,
      );
    }
    await key("Escape");
    await modal.waitFor({ state: "hidden" });
    assert.equal(await front(), "research");
    await key("Control+Tab");
    assert.equal(await front(), "notes");
    await key("Control+Tab");
    assert.equal(await front(), "research");
    assert.equal(await body.inputValue(), "# 组会后的方案\n明天复跑两个种子");
    console.log(
      "PASS modal shortcut isolation, normal window switching after dismissal and intact manuscript",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("day-switch-modal-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
