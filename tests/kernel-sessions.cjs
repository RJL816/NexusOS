const assert = require("node:assert/strict");
// One lesson, two experiments and a fourth notebook competing for memory.
// Switching documents must not restart or silently evict another interpreter.
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k);
  const editor = q(".front .nbCell.python .cm-content").first(),
    menu = q(".kernelMenu"),
    rows = menu.locator(".kernelRow");
  const prompt = q(".dialog").filter({ hasText: "允许此笔记本运行 Python" });
  const titles = [
    "课堂 · 函数与变量",
    "科研 · 基线模型",
    "科研 · 参数对照",
    "复习 · 复现实验",
  ];
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const run = async (code) => {
    await editor.click();
    await key("Control+a");
    await p.keyboard.insertText(code);
    await key("Control+Enter");
  };
  const value = (number) =>
    q(".front .nbOut pre")
      .filter({ hasText: String(number) })
      .first()
      .waitFor();
  const allow = () => prompt.locator(".primary").click();
  const switcher = () => q("header .pythonStatus").click();
  const row = (index) => rows.filter({ hasText: titles[index] });
  const end = (index) => row(index).locator("button[title^=结束内核]").click();
  try {
    await resize(1280, 820);
    for (let i = 0; i < 4; i++) {
      await key("Control+Shift+n");
      await q(".front .nbName:visible").click();
      await q(".dialog input").fill(titles[i]);
      await q(".dialog .primary").click();
      await run("x = " + (1010 + i) + "\nprint(x)");
      if (i < 3) {
        await allow();
        await value(1010 + i);
      }
    }
    await menu.waitFor();
    assert.equal(await rows.count(), 3);
    assert.equal(await prompt.count(), 0);
    await shot("day-kernels");
    await end(1);
    await q(".dialog").getByRole("button", { name: "取消" }).click();
    await menu.waitFor();
    assert.equal(await rows.count(), 3);
    await end(1);
    await q(".dialog .primary").click();
    await menu.waitFor({ state: "hidden" });
    await run("x=4012\nprint(x)");
    await allow();
    await value(4012);
    await switcher();
    assert.equal(await rows.count(), 3);
    assert.equal(await row(1).count(), 0);
    await row(0).locator("button").first().click();
    await q(".front .nbName").filter({ hasText: titles[0] }).waitFor();
    await run("print(x + 20)");
    await value(1030);
    console.log(
      "PASS three live kernels, explicit fourth-run prompt, cancellation, selective release and return to retained variables",
    );
    await run("import time\ntime.sleep(15)\nprint('should never arrive')");
    await q(".front .nbCell.running").first().waitFor();
    await switcher();
    await end(0);
    await q(".dialog .primary").click();
    await q(".front .nbCell.running").waitFor({ state: "detached" });
    await run("print(7484 if 'x' not in globals() else 1233)");
    await allow();
    await value(7484);
    await key("Control+w");
    await switcher();
    assert.equal(await rows.count(), 2);
    assert.equal(await row(0).count(), 0);
    await key("Escape");
    await p.reload();
    await q(".dock").waitFor();
    assert.equal(await q("header .pythonStatus").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS stopping a busy interpreter releases its trust and variables, closing the notebook frees its entry, reload resets all kernels",
    );
  } catch (e) {
    await shot("day-kernels-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
