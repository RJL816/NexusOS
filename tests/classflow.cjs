const assert = require("node:assert/strict");
const path = require("node:path"),
  fs = require("node:fs");
require("./launch.cjs")(async (page, shot, resize, app) => {
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack || e.message));
  page.setDefaultTimeout(9000);
  const hub = page.locator(".learnHub");
  const text = (label) => hub.getByText(label, { exact: true }).last();
  const menu = (title) => hub.getByTitle(title, { exact: true }).first();
  const key = (name) => page.keyboard.press(name);
  const notes = page.locator('[data-app="notes"]');
  const confirm = () => page.locator(".dialog .primary").click();
  const course = (name) =>
    hub.locator(".learnFolders").getByTitle(name, { exact: true });
  const make = async (name) => {
    await menu("添加课程").click();
    await page.locator(".dialog input").fill(name);
    await confirm();
    await course(name).waitFor();
  };
  const note = (name) => hub.locator(".learnFile").filter({ hasText: name });
  const card = async (answer, question) => {
    const write = notes.locator(".write");
    await write.focus();
    await write.evaluate((el, answer) => {
      const start = el.value.indexOf(answer);
      if (start === -1) throw Error("missing answer");
      el.setSelectionRange(start, start + answer.length - 1);
    }, answer);
    await key("Shift+ArrowRight");
    await notes.getByTitle("生成复习卡").click();
    assert.equal(await notes.getByLabel("答案").inputValue(), answer);
    await notes.getByLabel("问题").fill(question);
    await notes.getByText("保存复习卡", { exact: true }).click();
  };
  const drop = async (target, docs) => {
    await target.evaluate((el, docs) => {
      const dataTransfer = new DataTransfer();
      for (const [name, body] of docs)
        dataTransfer.items.add(new File([body], name, { type: "text/plain" }));
      for (const type of ["dragover", "drop"])
        el.dispatchEvent(
          new DragEvent(type, {
            bubbles: true,
            cancelable: true,
            dataTransfer,
          }),
        );
    }, docs);
  };
  try {
    await resize(1360, 850);
    await page.locator('.dock [aria-label="学习中心"]').click();
    await make("算法导论");
    await make("线性代数");
    await drop(course("算法导论"), [
      [
        "01-算法讲义.md",
        "# 时间复杂度\n二分查找每轮都会减半。\n\n~~~python\nprint(6*7)\n~~~",
      ],
      ["02-练习数据.csv", "n,steps\n8,3\n16,4"],
      ["03-示例代码.py", "print(1)"],
    ]);
    await note("01-算法讲义").waitFor();
    await drop(hub.locator("section"), [["04-课后题.md", "有序数组"]]);
    await note("04-课后题").waitFor();
    assert.equal(await hub.locator(".learnFile").count(), 4);
    assert.equal(
      await page.locator(".deskFile").filter({ hasText: "04-课后题" }).count(),
      0,
    );
    await text("B 站课程").click();
    assert.equal(
      await page.locator(".lecHome select option:checked").innerText(),
      "算法导论",
    );
    await key("Control+w");
    await menu("按名称排序").click();
    assert.match(
      await hub.locator(".learnFile").first().innerText(),
      /01-算法讲义/,
    );
    await menu("快速查看 (空格)").click();
    await page
      .locator(".peekBody")
      .getByText(/每轮都会减半/)
      .waitFor();
    await key("Escape");
    await hub
      .locator(".learnFile:focus")
      .filter({ hasText: "01-算法讲义" })
      .waitFor();
    await key("Space");
    await page.locator(".peek").waitFor();
    await key("ArrowRight");
    await page.locator(".peek .bar").getByText("02-练习数据.csv").waitFor();
    await key("Space");
    await hub
      .locator(".learnFile:focus")
      .filter({ hasText: "02-练习数据" })
      .waitFor();
    console.log(
      "PASS course quick look button, space, cycle, close, restore focus",
    );
    await hub
      .locator(".studyFilters")
      .getByText("数据", { exact: true })
      .click();
    assert.equal(await hub.locator(".learnFile").count(), 1);
    await text("全部").click();
    await key("Control+f");
    await hub.locator(".learnSearch input:focus").waitFor();
    await page.keyboard.insertText("减半");
    await note("04-课后题").waitFor({ state: "hidden" });
    assert.equal(await hub.locator(".learnFile").count(), 1);
    await key("Enter");
    await notes.locator(".write").waitFor();
    await card("二分查找每轮都会减半。", "为什么是对数时间？");
    await key("Control+w");
    await menu("清空搜索").click();
    assert.match(
      await hub.locator(".studyResume h2").innerText(),
      /01-算法讲义/,
    );
    await text("继续学习").click();
    await notes.getByTitle("学习工具", { exact: true }).click();
    await notes.getByText("转为 Python 笔记本", { exact: true }).click();
    await page.locator(".nbPython .ok").waitFor();
    await page.getByTitle("全部运行", { exact: true }).click();
    await confirm();
    await page.locator(".nbOut pre").getByText("42").waitFor();
    await page.getByTitle("返回学习中心", { exact: true }).click();
    await menu("标记已学完").click();
    await hub.getByTitle("标记未完成").waitFor();
    await shot("classflow-course");
    console.log(
      "PASS multi-file course and sidebar drop, media destination, sort, filter, full-text search, resume, code from note and course progress",
    );
    await course("线性代数").click();
    await text("课堂笔记").click();
    await notes.locator(".write").fill("行列式不为零时可逆。");
    await card("行列式不为零时可逆。", "方阵可逆条件是什么？");
    await key("Control+w");
    await menu("仅复习这门课程").click();
    await text("方阵可逆条件是什么？").waitFor();
    assert.equal(await text("为什么是对数时间？").count(), 0);
    await hub.getByLabel("按课程复习").selectOption({ label: "算法导论" });
    await text("为什么是对数时间？").waitFor();
    await menu("编辑复习卡").click();
    await hub.getByLabel("问题").fill("二分查找为什么是对数时间？");
    await hub.getByLabel("答案").fill("二分查找每轮将范围缩小一半。");
    await key("Control+Enter");
    await text("二分查找为什么是对数时间？").waitFor();
    await key("Space");
    await text("二分查找每轮将范围缩小一半。").waitFor();
    await shot("classflow-review");
    await key("2");
    await text("今日复习完成").waitFor();
    await menu("撤销上次评分").click();
    await text("二分查找为什么是对数时间？").waitFor();
    await text("显示答案").click();
    await key("1");
    await text("显示答案").waitFor();
    await text("全部卡片").click();
    await hub.getByPlaceholder("搜索卡片").fill("范围缩小");
    await note("二分查找").click();
    await notes.locator(".write").waitFor();
    assert.match(await notes.locator(".write").inputValue(), /算法|二分查找/);
    await key("Control+w");
    await course("算法导论").click();
    await note("04-课后题").dragTo(course("线性代数"));
    await text("撤销移动").click();
    await course("算法导论").click();
    await note("04-课后题").waitFor();
    await key("Control+Alt+ArrowLeft");
    await resize(855, 610);
    await shot("classflow-small");
    assert.ok(
      await hub
        .locator(".learnScroll")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await menu("课程列表").click();
    await course("线性代数").click();
    assert.equal(await note("04-课后题").count(), 0);
    await page.reload();
    await page.locator('.dock [aria-label="学习中心"]').click();
    await hub.locator(".learnNav").filter({ hasText: "复习卡" }).click();
    await hub.getByLabel("按课程复习").selectOption({ label: "算法导论" });
    await text("二分查找为什么是对数时间？").waitFor();
    await course("线性代数").click();
    const profile = await app.evaluate(({ app }) => app.getPath("userData"));
    assert.equal(path.dirname(profile), path.resolve(".tests"));
    const folder = path.join(profile, "讲义集"),
      chapter = path.join(folder, "第三章");
    fs.mkdirSync(chapter, { recursive: true });
    for (let j = 0; j < 85; j++)
      fs.writeFileSync(path.join(chapter, "习题" + j + ".md"), "命题 " + j);
    fs.writeFileSync(
      path.join(chapter, "矩阵.ipynb"),
      JSON.stringify({
        nbformat: 4,
        cells: [{ cell_type: "code", source: "print(4)" }],
      }),
    );
    const chooser = page.waitForEvent("filechooser");
    await menu("整份文件夹导入课程").click();
    await (await chooser).setFiles(folder);
    await hub.locator(".learnLoad").waitFor();
    assert.equal(await hub.locator(".learnFile").count(), 60);
    await hub.getByPlaceholder("搜索资料").fill("命题 84");
    await hub.locator(".learnFile").nth(1).waitFor({ state: "hidden" });
    await note("习题84.md").waitFor();
    assert.match(await note("习题84.md").innerText(), /第三章/);
    await hub.getByPlaceholder("搜索资料").fill("矩阵");
    await note("矩阵").click();
    await page.getByTitle("返回学习中心", { exact: true }).click();
    assert.equal(
      await hub.locator(".learnHeader strong").innerText(),
      "线性代数",
    );
    console.log(
      "PASS 86-file folder, initial render capped at 60, search all, nested notebook returns to owning course",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS independent course reviews, editing, keyboard, undo, return to source, internal drag and undo, narrow layouts, reload",
    );
  } catch (e) {
    await shot("classflow-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
