const assert = require("node:assert/strict");
const launch = require("./launch.cjs");

launch(async (page, shot, resize) => {
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.stack || error.message));
  await resize(1280, 820);
  const notes = page.locator('[data-app="notes"]');
  const book = page.locator('[data-app="notebook"]');
  const edit = notes.locator(".write");
  const title = (t) => notes.getByTitle(t, { exact: true }).click();
  const button = (text) =>
    notes.getByText(text, { exact: true }).first().click();
  const dock = (name) =>
    page.locator('.dock [aria-label="' + name + '"]').click();
  const key = (name) => page.keyboard.press(name);
  const selected = async (text) => {
    await edit.focus();
    await edit.evaluate((el, target) => {
      const offset = el.value.indexOf(target);
      if (offset < 0) throw Error("Missing selection");
      el.setSelectionRange(offset, offset + target.length - 1);
    }, text);
    await key("Shift+ArrowRight");
    await notes.getByTitle("生成复习卡").waitFor();
  };
  await dock("笔记");
  await title("笔记模板");
  await notes.locator(".templateChoice").filter({ hasText: "康奈尔" }).click();
  assert.match(await edit.inputValue(), /课后小结/);
  await title("置顶笔记");
  await title("编辑标签");
  await notes.getByLabel("笔记标签").fill("复习，代数 #复习");
  await button("保存标签");
  await button("#代数");
  assert.equal(await notes.locator(".record").count(), 1);
  await title("清空搜索");
  await button("阅读");
  await notes.locator(".read table").waitFor();
  assert.match(await notes.locator(".read").innerText(), /☐/);
  await shot("notes-course-reading");
  await notes
    .locator(".read h2")
    .first()
    .dblclick({ position: { x: 12, y: 12 } });
  await title("生成复习卡");
  assert.ok((await notes.getByLabel("答案").inputValue()).trim().length > 0);
  await button("取消");
  await button("编辑");
  const content = [
    "# 数学课",
    "## 平均值",
    "平均值等于总和除以数量。",
    "~~~python",
    "# 伪标题",
    "print(sum([1, 5]) / 2)",
    "~~~",
    "复习这一课的例题。\n".repeat(45),
    "## 课后练习",
    "~~~python",
    "print(42)",
    "~~~",
  ].join("\n");
  await edit.fill(content);
  await selected("数学课");
  await key("Control+b");
  assert.match(await edit.inputValue(), /^# \*\*数学课\*\*/);
  await key("Control+z");
  assert.equal(await edit.inputValue(), content);
  await title("笔记大纲");
  assert.equal(await notes.locator(".noteSection").count(), 3);
  await button("课后练习");
  assert.equal(
    await edit.evaluate((el) => el.selectionStart),
    content.indexOf("## 课后练习"),
  );
  assert.ok(await edit.evaluate((el) => el.scrollTop > 0));
  await button("阅读");
  await title("笔记大纲");
  await notes.locator(".noteSection").filter({ hasText: "课后练习" }).click();
  assert.ok(await notes.locator(".read").evaluate((el) => el.scrollTop > 0));
  await button("编辑");
  const answer = "平均值等于总和除以数量。";
  await selected(answer);
  await title("生成复习卡");
  assert.equal(await notes.getByLabel("答案").inputValue(), answer);
  await notes.getByLabel("问题").fill("如何计算平均值？");
  await button("保存复习卡");
  await dock("学习中心");
  await book.locator(".learnNav").filter({ hasText: "复习卡" }).click();
  await book.getByText("如何计算平均值？", { exact: true }).waitFor();
  await book.getByText("显示答案", { exact: true }).click();
  await book.getByText(answer, { exact: true }).waitFor();
  await book.getByText("再练一次", { exact: true }).click();
  await book.getByText("显示答案", { exact: true }).waitFor();
  assert.equal(await book.getByText(answer, { exact: true }).count(), 0);
  await book.getByText("显示答案", { exact: true }).click();
  await book.getByText(answer, { exact: true }).waitFor();
  await book.getByText(/记住了/).click();
  await book.getByText("今日复习完成", { exact: true }).waitFor();
  await page.reload();
  await dock("学习中心");
  await book.locator(".learnNav").filter({ hasText: "复习卡" }).click();
  await book.getByText("今日复习完成", { exact: true }).waitFor();
  await book.getByText("全部卡片", { exact: true }).click();
  await book
    .locator(".learnFile")
    .filter({ hasText: "如何计算平均值？" })
    .click();
  assert.equal(await edit.inputValue(), content);
  await key("Control+w");
  await key("Control+w");
  await dock("笔记");
  await selected(answer);
  await title("解释选中内容");
  const composer = page.locator('[data-app="ai"] .composer');
  await composer.getByText(answer, { exact: false }).waitFor();
  assert.match(await composer.locator("textarea").inputValue(), /自测题/);
  await key("Control+w");
  await selected("print(42)");
  await title("选区作为 Python 代码");
  await book.locator(".nbCell.python").waitFor();
  assert.equal(await book.locator(".nbCell").count(), 1);
  await key("Control+w");
  await edit.click();
  await title("学习工具");
  await button("转为 Python 笔记本");
  await book.locator(".nbCell.python").first().waitFor();
  assert.deepEqual(
    await book
      .locator(".nbCell")
      .evaluateAll((cells) => cells.map((c) => c.classList.contains("python"))),
    [false, true, false, true],
  );
  assert.equal(await book.locator(".nbOut").count(), 0);
  await key("Control+w");
  await button("分栏");
  await shot("notes-course-split");
  await key("Control+Alt+ArrowLeft");
  await resize(900, 620);
  assert.ok((await edit.boundingBox()).width > 350);
  assert.ok(
    await notes
      .locator(".noteBar")
      .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
  );
  await shot("notes-course-compact");
  await title("笔记列表");
  await button("新建笔记");
  await title("笔记列表");
  assert.match(await notes.locator(".record").first().innerText(), /康奈尔/);
  await page.reload();
  await dock("笔记");
  await notes.getByPlaceholder("搜索笔记").fill("#代数");
  await notes.locator(".record").first().click();
  assert.equal(await edit.inputValue(), content);
  await title("取消置顶");
  await resize(1280, 820);
  await button("新建笔记");
  await edit.fill("E=mc^2");
  await selected("E=mc^2");
  await notes.getByTitle(/插入公式/).click();
  assert.equal(await edit.inputValue(), "$E=mc^2$");
  const rows = [
    "~~~md",
    "- [ ] 代码中的清单",
    "~~~",
    "",
    "- [ ] 复核数据",
    "  - [X] 对照原型",
    "- [ ] 写组会记录",
    "",
    "> 1. [ ] 引用的任务",
    "",
    '<button class="noteCheck" data-offset="5">示例</button>',
  ].join("\n");
  const boxes = notes.locator(".read [role=checkbox]");
  await edit.fill(rows);
  await button("阅读");
  assert.equal(await boxes.count(), 4);
  assert.equal(await notes.locator(".read button").count(), 4);
  await boxes.nth(2).click();
  await boxes.nth(2).and(notes.locator(":focus")).waitFor();
  const checked = rows.replace(" ] 写组会记录", "x] 写组会记录");
  assert.equal(await edit.inputValue(), checked);
  await key("Space");
  await boxes.nth(2).and(notes.locator(":focus")).waitFor();
  assert.equal(await edit.inputValue(), rows);
  await boxes.nth(1).click();
  assert.equal(await edit.inputValue(), rows.replace("[X]", "[ ]"));
  await button("编辑");
  await edit.focus();
  await key("Control+z");
  assert.equal(await edit.inputValue(), rows);
  const spaced = [
    "- [　] 全角",
    "- [ ] 正常",
    "- [\u00a0] 不换行",
    "- [\t] 制表符",
    "- [ ] ",
    "",
    "~~~",
    "- [ ] 代码示例",
    "~~~",
  ].join("\n");
  await edit.fill(spaced);
  await button("阅读");
  assert.equal(await boxes.count(), 4);
  let expected = spaced;
  for (const [j, marker] of ["　", " ", "\u00a0", "\t"].entries()) {
    await boxes.nth(j).click();
    expected = expected.replace("[" + marker + "]", "[x]");
    assert.equal(await edit.inputValue(), expected);
  }
  await button("编辑");
  const withMath = "$x^2$\n\n" + rows;
  await edit.fill(withMath);
  await button("分栏");
  await notes.locator(".read .katex").waitFor();
  await boxes.first().click();
  await boxes.first().and(notes.locator(":focus")).waitFor();
  assert.equal(await edit.inputValue(), withMath.replace(" ] 复核", "x] 复核"));
  await boxes.nth(3).click();
  assert.equal(
    await edit.inputValue(),
    withMath.replace(" ] 复核", "x] 复核").replace(" ] 引用", "x] 引用"),
  );
  await shot("notes-task-checked");
  await button("编辑");
  console.log(
    "PASS reading and split checklists, source offsets, focus, native undo, formula and code isolation",
  );
  const formulas = [
    "## 概率论",
    "行内 $E=mc^2$ 与 $\\frac{a_1}{b_2}$",
    "价格 $10.50 和 $20，优惠价 $8。",
    "独立公式",
    "$$",
    "\\sum_{i=1}^{n}x_i = x_1 + \\cdots + x_n",
    "$$",
    "$$\\int_0^1 x^2 dx = \\frac{1}{3}$$",
    "~~~python",
    'print("$keep_me$")',
    "~~~",
    "行内代码 \x60$cost$\x60 和转义 \\$literal\\$",
    "<img src=x onerror=alert(1)>",
    "$\\href{https://invalid.example}{link}$",
  ].join("\n");
  await edit.fill(formulas);
  await button("分栏");
  const checkMath = async (target) => {
    await target.locator(".katex-display").first().waitFor();
    assert.equal(await target.locator(".katex-display").count(), 2);
    const parsed = await target.locator(".katex annotation").allTextContents();
    assert.deepEqual(parsed.slice(0, 4), [
      "E=mc^2",
      "\\frac{a_1}{b_2}",
      formulas.split("\n")[5],
      "\\int_0^1 x^2 dx = \\frac{1}{3}",
    ]);
    assert.ok(
      parsed.every(
        (expression) => !/cost|keep_me|literal|10\.50/.test(expression),
      ),
    );
    assert.equal(await target.locator("a, img, script").count(), 0);
    assert.match(await target.innerText(), /\$10\.50 和 \$20/);
    assert.match(await target.innerText(), /\$literal\$/);
    assert.match(await target.locator("pre").innerText(), /\$keep_me\$/);
  };
  await checkMath(notes.locator(".read"));
  await button("阅读");
  await checkMath(notes.locator(".read"));
  await shot("notes-course-math");
  await title("学习工具");
  await button("作为笔记本讲义");
  await checkMath(book.locator(".nbRead").first());
  await key("Control+w");
  await dock("学习中心");
  await book.getByText("新建课程", { exact: true }).last().click();
  await page.locator(".dialog input").fill("算法课程");
  await page.locator(".dialog .primary").click();
  await book.getByText("课堂笔记", { exact: true }).click();
  await title("笔记模板");
  await notes.locator(".templateChoice").filter({ hasText: "Python" }).click();
  assert.match(await edit.inputValue(), /~~~python/);
  await title("打开目录 算法课程");
  await book
    .locator(".learnFile")
    .filter({ hasText: "Python 实验记录" })
    .waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "PASS templates, tags, pinning, outline, card review and source links after reload, AI draft, notebook conversion, compact editor, course ownership",
  );
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
