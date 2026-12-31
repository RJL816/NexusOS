const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    nav = (n) => q('.projectNav [aria-label="' + n + '"]').click(),
    key = (k) => p.keyboard.press(k),
    versions = q("dialog.versions[open]"),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const open = async () => {
    await q(".front .verTrigger").click();
    await versions.waitFor();
  };
  const save = async (label) => {
    await open();
    await versions.getByLabel("版本名称").fill(label);
    await versions.getByText("保存当前版本", { exact: true }).click();
    await versions.locator("nav").getByText(label).waitFor();
    await key("Escape");
    await versions.waitFor({ state: "hidden" });
  };
  const restore = async () => {
    await versions.getByText("恢复此版本", { exact: true }).click();
    await versions.waitFor({ state: "hidden" });
  };
  try {
    await resize(1460, 960);
    await q('.dock [aria-label="科研项目"]').click();
    await nav("论文写作");
    const main = p.getByLabel("论文草稿");
    const a =
      "# 中期实验记录\n\n## 研究问题\n\n原型约束是否改善平均正确率？\n\n## 实验设置\n\n固定训练时长和数据划分。";
    await main.fill(a);
    await save("第一次组会前");
    const b = a + "\n\n## 讨论\n\n控制样本量后，补充独立重复的结果。";
    await main.fill(b);
    await p.getByTitle("从项目重建草稿").click();
    await q(".dialog .primary").click();
    await open();
    assert.equal(await versions.locator("pre").textContent(), b);
    await versions.getByText("第一次组会前").click();
    await shot("draft-history");
    await versions.getByText("对照当前内容").click();
    assert.ok(await versions.getByText("恢复此版本").isDisabled());
    await versions.getByText("查看历史内容").click();
    await restore();
    assert.equal(await main.inputValue(), a);
    await open();
    await versions.getByText("重建前").click();
    await restore();
    assert.equal(await main.inputValue(), b);
    await nav("组会汇报");
    const slide = p.getByLabel("汇报页标题");
    await slide.fill("按场景划分准确率");
    await save("会议版本");
    await slide.fill("额外结果");
    await open();
    await restore();
    assert.equal(await slide.inputValue(), "按场景划分准确率");
    await nav("LaTeX");
    const tex = p.getByLabel("LaTeX 源码");
    await tex.fill("First TeX");
    await key("Control+s");
    await key("Control+s");
    await open();
    assert.equal(await versions.locator("nav button").count(), 1);
    await key("Escape");
    await tex.fill("Second TeX");
    await p.reload();
    await q('.dock [aria-label="科研项目"]').click();
    await open();
    await restore();
    assert.equal(await tex.inputValue(), "First TeX");
    await resize(865, 620);
    await open();
    await shot("history-compact");
    await versions.getByLabel("删除历史版本").click();
    await versions.getByLabel("删除历史版本").click();
    assert.equal(await versions.locator("nav button").count(), 1);
    await key("Escape");
    await key("Control+n");
    const note = q(".front textarea.write");
    await note.fill("第一版笔记");
    await p.getByTitle("更多笔记操作").click();
    await save("课前");
    await key("Escape");
    await note.fill("第二版笔记");
    if (!(await q(".front .verTrigger").isVisible()))
      await p.getByTitle("更多笔记操作").click();
    await open();
    await restore();
    assert.equal(await note.inputValue(), "第一版笔记");
    assert.deepEqual(errors, []);
    console.log(
      "PASS version history for manuscript, paper notes, TeX, slides, auto-archive before reset/restore and restart",
    );
  } catch (e) {
    await shot("history-error");
    throw e;
  }
});
