const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    nav = (name) => q('.projectNav button[aria-label="' + name + '"]').click(),
    dock = () => q('.dock [aria-label="科研项目"]').click(),
    btn = (name) => p.getByRole("button", { name, exact: true }).first();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1480, 950);
    await dock();
    await shot("space-results");
    await nav("项目概览");
    await q(".prLine input").fill("核对另外两个随机种子");
    await p.keyboard.press("Enter");
    await shot("space-home");
    await nav("实验本");
    await btn("新建实验本").click();
    await q(".dialog input").fill("正则化系数扫描");
    await q(".dialog .primary").click();
    await q(".nbCell.python .cm-content").first().click();
    await p.keyboard.press("Control+End");
    await p.keyboard.insertText(
      "\nvalues = [81.5, 81.0, 80.5]\nprint(sum(values) / len(values))",
    );
    await p.keyboard.press("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").filter({ hasText: "81.0" }).waitFor();
    await p.getByTitle("将当前单元的结果记入项目").click();
    await p.getByLabel("实验方法").fill("动态约束");
    assert.equal(await p.getByLabel("实验指标值").inputValue(), "81.0");
    await p.getByLabel("实验条件").fill("seed=42");
    await shot("space-metric");
    await btn("保存并对比").click();
    await q(".study table").getByText("动态约束").waitFor();
    assert.match(await q(".study table").innerText(), /\+8/);
    await nav("实验本");
    await q(".prPage summary").click();
    assert.match(await q(".prPage details").innerText(), /seed=42/);
    await nav("论文写作");
    assert.match(await p.getByLabel("论文草稿").inputValue(), /动态约束/);
    await nav("组会汇报");
    await q(".pwPages button").filter({ hasText: "Accuracy" }).first().click();
    await q(".pwGraph").waitFor();
    assert.match(await q(".pwGraph").innerText(), /动态约束/);
    await p.reload();
    await dock();
    await nav("项目概览");
    assert.match(await q(".prPage").innerText(), /随机种子/);
    await nav("原始数据");
    assert.equal(await q(".runLink").count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      "PASS project task, Python run, capture, analysis, snapshot, article, slides, reload",
    );
  } catch (e) {
    await shot("project-error");
    throw e;
  }
});
