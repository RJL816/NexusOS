const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    dock = (id) => q('.dock [aria-label="' + id + '"]').click(),
    nav = (name) => q('.projectNav [aria-label="' + name + '"]').click(),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1440, 906);
    await dock("科研项目");
    await nav("论文写作");
    const manuscript = p.getByLabel("论文草稿");
    await manuscript.fill("# 记忆保持率分析\n\n## 主要发现\n\n三次独立实验。");
    await q(".front [aria-label=新建研究课题]").click();
    await nav("科研周报");
    await q(".weekNav").waitFor();
    const doc = q(".front .docPick");
    await doc.selectOption("hyp");
    assert.match(await manuscript.inputValue(), /独立实验/);
    const other = await doc
      .locator("option")
      .evaluateAll((opts) => opts.find((o) => o.value !== "hyp").value);
    await doc.selectOption(other);
    await q(".weekNav").waitFor();
    await doc.selectOption("hyp");
    await manuscript.waitFor();
    await key("Control+w");
    await q(".resumeEntry").first().click();
    await manuscript.waitFor();
    await key("Control+w");
    await key("Control+Shift+t");
    await manuscript.waitFor();
    await dock("笔记");
    await key("Control+Shift+n");
    await q(".nbCell").first().waitFor();
    await key("Control+Shift+d");
    await p.mouse.move(500, 500);
    await shot("trail-before-reload");
    await p.reload();
    await q(".resumeEntry").first().waitFor();
    assert.equal(await q(".resumeEntry").count(), 3);
    assert.match(await q(".resumeEntry").nth(2).innerText(), /论文写作/);
    await shot("trail");
    await q(".resumeEntry").nth(2).click();
    assert.match(await manuscript.inputValue(), /记忆保持率/);
    await dock("设置");
    await p.getByLabel("记住工作位置").click();
    await p.reload();
    await q(".dock").waitFor();
    assert.equal(await q(".resumeTray").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS device-local trail, independent project sections, reopen, persistence and clearing",
    );
  } catch (e) {
    await shot("trail-error");
    throw e;
  }
});
