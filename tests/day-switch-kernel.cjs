// A lesson and a research experiment intentionally use the same Python name.
// Their variables, execution permissions, running cells and outputs must not mix.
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

  const morning = "上午课堂特征练习 315",
    afternoon = "午后科研对照实验 314",
    front = q('.win.front[data-app="notebook"]'),
    editor = front.locator(".nbCell.python .cm-content:visible").first(),
    prompt = q(".dialog").filter({ hasText: "允许此笔记本运行 Python" }),
    activeBook = (name) =>
      front.locator(".nbName:visible").filter({ hasText: name }).waitFor(),
    output = (value) =>
      front
        .locator(".nbOut pre:visible")
        .getByText(value, { exact: true })
        .first()
        .waitFor({ timeout: 10000 });
  async function run(code) {
    await editor.click();
    await key("Control+a");
    await p.keyboard.insertText(code);
    await key("Control+Enter");
  }
  async function approved() {
    await prompt.waitFor({ timeout: 3500 });
    await prompt.locator(".primary").click();
  }
  async function switchTo(name) {
    await key("Control+k");
    await q(".search input").fill(name);
    await q(".search .result").filter({ hasText: name }).first().click();
    await activeBook(name);
  }
  async function expectRetained(value) {
    await Promise.race([output(value), prompt.waitFor({ timeout: 10000 })]);
    assert.equal(
      await prompt.isVisible(),
      false,
      "Switching back to the same open notebook should not silently close its kernel",
    );
    await output(value);
  }
  try {
    await resize(1440, 900);
    await key("Control+Shift+n");
    await front.locator(".nbName:visible").click();
    await q(".dialog input").fill(morning);
    await q(".dialog .primary").click();
    await activeBook(morning);
    await run("carry_lesson_var = 214\nprint(carry_lesson_var)");
    await approved();
    await output("214");
    await dock("科研项目");
    await nav("实验本");
    await button(q(".front"), "新建实验本");
    await q(".dialog input").fill(afternoon);
    await q(".dialog .primary").click();
    await activeBook(afternoon);
    await run(
      "print('isolated' if 'carry_lesson_var' not in globals() else 'leak')\ncarry_lesson_var = 73",
    );
    await button(prompt, "取消");
    assert.equal(await front.locator(".nbOut:visible").count(), 0);
    await key("Control+Enter");
    await approved();
    await output("isolated");
    await switchTo(morning);
    await run("print(carry_lesson_var + 5)");
    await expectRetained("219");
    console.log(
      "PASS trust is requested independently for each notebook, variables are isolated and survive switching back",
    );
    await run(
      "import time\ntime.sleep(2.5)\ncarry_lesson_var += 19\nprint(carry_lesson_var)",
    );
    await front.locator(".nbCell.running:visible").first().waitFor();
    await switchTo(afternoon);
    await run("print(carry_lesson_var + 6)");
    await expectRetained("79");
    await editor.click();
    await key("Control+End");
    await p.keyboard.insertText("\n# 正在记录实验条件");
    await p.waitForTimeout(3000);
    assert.equal(
      await editor.evaluate((el) => document.activeElement === el),
      true,
    );
    assert.match(await editor.textContent(), /正在记录实验条件/);
    await shot("day-switch-kernel");
    await switchTo(morning);
    await output("233");
    await run("print(carry_lesson_var + 1)");
    await expectRetained("234");
    console.log(
      "PASS a long cell finishes while another project remains editable, with focus and both results intact",
    );
    await front.locator(".lights [aria-label=关闭]").click();
    await front.waitFor({ state: "hidden" });
    await key("Control+Shift+t");
    await activeBook(morning);
    await output("234");
    await run(
      "print('cleared' if 'carry_lesson_var' not in globals() else 'leak')",
    );
    await approved();
    await output("cleared");
    console.log(
      "PASS red-button close preserves saved output but drops Python state and requires fresh permission",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("day-switch-kernel-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
