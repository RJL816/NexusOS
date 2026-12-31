// A single Python notebook belongs to two research projects. Always record
// against the explicitly chosen project, even if it did not create the file.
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

  const name = "共享特征实验 315",
    method = "科研日复测方法 309",
    doc = q('.win[data-app="research"] .docPick'),
    book = q(".front .nbName").filter({ hasText: name }),
    record = q('.win[data-app="notebook"] [title="将当前单元的结果记入项目"]'),
    linked = q(".front .prRow").filter({ hasText: name }),
    unlink = () => button(linked, "取消关联"),
    openLinked = () =>
      linked
        .getByRole("button", { name: new RegExp(name) })
        .first()
        .click();
  const openFromFiles = async () => {
    await dock("文件");
    const files = q(".front .fileBrowser");
    await files.locator(".side").getByText("研究资料", { exact: true }).click();
    await files
      .locator(".fileRow")
      .filter({ hasText: name })
      .locator("[data-file]")
      .click();
    await book.waitFor();
  };
  try {
    await resize(1440, 900);
    await dock("科研项目");
    await nav("实验本");
    const origin = await doc.inputValue();
    await button(q(".front"), "新建实验本");
    await q(".dialog input").fill(name);
    await q(".dialog .primary").click();
    const code = q(".front .nbCell.python .cm-content").first();
    await code.click();
    await key("Control+End");
    await p.keyboard.insertText("\nprint(97.5)");
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".front .nbOut pre").filter({ hasText: "97.5" }).first().waitFor();
    await key("Control+w");
    await q(".front [aria-label=新建研究课题]").click();
    await nav("项目资料");
    const second = await doc.inputValue();
    assert.notEqual(second, origin);
    const targetName = await doc.locator("option:checked").innerText();
    await linked.click();
    await openLinked();
    await book.waitFor();
    await record.click();
    const dialog = q(".front .metricEntry");
    assert.equal(
      await dialog.locator("strong").innerText(),
      targetName,
      "Opening B's attachment must never submit its measured result to A",
    );
    await dialog.getByLabel("实验方法").fill(method);
    assert.equal(await dialog.getByLabel("实验指标值").inputValue(), "97.5");
    await shot("day-switch-project");
    await button(dialog, "保存并对比");
    await q(".front .study table").getByText(method, { exact: true }).waitFor();
    assert.equal(await doc.inputValue(), second);
    await doc.selectOption(origin);
    await nav("结果对比");
    assert.equal(
      await q(".front .study table").getByText(method, { exact: true }).count(),
      0,
    );
    console.log(
      "PASS an experiment shared by two projects records its result only in the selected project",
    );
    await openFromFiles();
    assert.equal(
      await record.count(),
      0,
      "A shared file opened independently must not silently infer an owner",
    );
    await dock("科研项目");
    await doc.selectOption(second);
    await nav("项目资料");
    await openLinked();
    await record.waitFor();
    await dock("科研项目");
    await unlink();
    await record.waitFor({ state: "detached" });
    await openFromFiles();
    await record.waitFor();
    await record.click();
    assert.notEqual(await dialog.locator("strong").innerText(), targetName);
    await dialog.getByTitle("取消记录").click();
    await dock("科研项目");
    await doc.selectOption(origin);
    await nav("项目资料");
    await unlink();
    await record.waitFor({ state: "detached" });
    await p.reload();
    await openFromFiles();
    assert.equal(
      await record.count(),
      0,
      "An unlinked book must not resurrect a stale owner after reload",
    );
    await q(".front .nbOut pre").filter({ hasText: "97.5" }).first().waitFor();
    console.log(
      "PASS ambiguous Finder opens and detached links do not select an old project; unlinked notebook data survives",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("day-switch-project-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
