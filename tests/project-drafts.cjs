const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    nav = (n) => q('.projectNav [aria-label="' + n + '"]').click(),
    dock = () => q('.dock [aria-label="科研项目"]').click(),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const ask = p.getByLabel("科研问题", { exact: true }),
    checks = q(".deskSource input"),
    desk = q(".desk"),
    book = p.getByLabel("论文草稿");
  const read = () =>
    book.evaluate((el) => [el.selectionStart, el.selectionEnd, el.scrollTop]);
  try {
    await resize(1410, 920);
    await dock();
    await nav("科研助手");
    await ask.fill("怎样验证各组随机种子？");
    await desk.getByText("全不选", { exact: true }).click();
    await checks.nth(1).check();
    const allowed = await q(".deskSource:has(input:checked) button")
      .first()
      .innerText();
    await ask.fill("比较 Baseline 与完整方法在不同样本量下的波动");
    assert.equal(
      await q(".deskSource:has(input:checked) button").first().innerText(),
      allowed,
    );
    assert.equal(await q(".deskSource input:checked").count(), 1);
    await nav("组会汇报");
    await q(".pwPages button").nth(2).click();
    const slide = await p.getByLabel("汇报页标题").inputValue();
    await nav("论文写作");
    await book.fill("# 草稿\n" + "一段内容与方法描述\n".repeat(300));
    await book.evaluate((el) => {
      el.focus();
      el.setSelectionRange(1550, 1556);
      el.scrollTop = 4600;
    });
    const before = await read();
    await nav("科研助手");
    assert.match(await ask.inputValue(), /样本量/);
    assert.equal(await q(".deskSource input:checked").count(), 1);
    await shot("draft-assistant");
    await q(".front [aria-label=新建研究课题]").click();
    await nav("科研助手");
    assert.equal(await ask.inputValue(), "");
    await q(".front .docPick").selectOption("hyp");
    await ask.waitFor();
    assert.match(await ask.inputValue(), /样本量/);
    await nav("论文写作");
    assert.deepEqual(await read(), before);
    await nav("组会汇报");
    assert.equal(await p.getByLabel("汇报页标题").inputValue(), slide);
    await nav("科研助手");
    await p.reload();
    await dock();
    assert.match(await ask.inputValue(), /样本量/);
    assert.equal(await q(".deskSource input:checked").count(), 0);
    assert.ok(await desk.getByText("发送给模型", { exact: true }).isDisabled());
    await checks.first().check();
    await desk.getByText("清空问题", { exact: true }).click();
    await nav("论文写作");
    assert.deepEqual(await read(), before);
    await nav("科研助手");
    assert.equal(await ask.inputValue(), "");
    assert.deepEqual(errors, []);
    console.log(
      "PASS project-specific draft, deliberate source selection, recovery after reload without automatic consent, manuscript caret, slides",
    );
  } catch (e) {
    await shot("draft-error");
    throw e;
  }
});
