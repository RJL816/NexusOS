const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = () => q('.dock [aria-label="科研项目"]').click(),
    nav = (t) => q('.projectNav [aria-label="' + t + '"]').click(),
    btn = (name) =>
      q(".projectWriting").getByRole("button", { name, exact: true });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function download(name, file) {
    const dest = path.join(
      await app.evaluate(({ app }) => app.getPath("userData")),
      file,
    );
    await app.evaluate(({ session, app }, dest) => {
      app.fileReady = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(dest);
          item.once("done", (_, state) => resolve(state));
        }),
      );
    }, dest);
    await btn(name).click();
    assert.equal(
      await app.evaluate(({ app }) =>
        Promise.race([
          app.fileReady,
          new Promise((resolve) => setTimeout(() => resolve("timeout"), 10000)),
        ]),
      ),
      "completed",
    );
    return fs.readFileSync(dest, "utf8");
  }
  try {
    await resize(1420, 910);
    await dock();
    await nav("论文写作");
    const editor = p.getByLabel("论文草稿");
    const text = await editor.inputValue();
    assert.match(text, /79\.5/);
    await editor.fill(
      text.replace(
        "[概括问题、方法、主要发现和适用条件]",
        "观察任务顺序对知识保留的影响。",
      ),
    );
    await editor.press("Control+End");
    await p.getByLabel("插入项目资料").selectOption("0");
    assert.equal((await editor.inputValue()).match(/79\.5/g).length, 2);
    await btn("预览").click();
    await q(".pwPreview table").first().waitFor();
    await shot("manuscript");
    assert.match(await download("导出 Markdown", "article.md"), /任务顺序/);
    await nav("组会汇报");
    await q(".pwScreen").waitFor();
    await q(".pwPages button").filter({ hasText: "Accuracy" }).first().click();
    await q(".pwGraph").waitFor();
    await shot("meeting");
    await q("[title=新增一页]").click();
    await p.getByLabel("汇报页标题").fill("现象与讨论");
    await p.getByLabel("汇报页正文").fill("检查样本量 </script><img src=x> ");
    const html = await download("离线 HTML", "slides.html");
    assert.match(html, /&lt;img/);
    assert.match(html, /79\.5/);
    assert(!html.includes("<img src=x>"));
    await btn("放映").click();
    await q(".pwStage").waitFor();
    await p.waitForTimeout(600);
    await p.keyboard.press("ArrowLeft");
    await q(".pwStage .pwGraph").waitFor();
    await shot("meeting-present");
    await p.keyboard.press("Escape");
    await q(".pwStage").waitFor({ state: "detached" });
    await p.waitForTimeout(600);
    await p.reload();
    await dock();
    await nav("组会汇报");
    await q(".pwPages button")
      .filter({ hasText: "现象与讨论" })
      .first()
      .waitFor();
    await resize(860, 610);
    await shot("meeting-compact");
    await nav("论文写作");
    assert.match(await editor.inputValue(), /任务顺序/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS draft editing, table insertion, preview, Markdown, slide editing, safe HTML export, stage navigation, Esc and persistence",
    );
  } catch (e) {
    await shot("writing-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
