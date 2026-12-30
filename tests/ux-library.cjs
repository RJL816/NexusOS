const start = require("./launch.cjs");
const assert = require("node:assert/strict");
start(async (p, shot, resize) => {
  p.setDefaultTimeout(4000);
  const app = (id) => p.locator('[data-app="' + id + '"]');
  const dock = (nm) => p.locator('.dock [aria-label="' + nm + '"]').click();
  const click = (id, text) =>
    app(id).getByText(text, { exact: true }).first().click();
  const snap = (n) => shot("ux-lib-" + n);
  const close = () => p.keyboard.press("Control+w");
  await resize(1280, 800);
  await dock("日程");
  await snap("schedule");
  await app("tasks").getByTitle("下个月").click();
  await app("tasks").getByPlaceholder("添加一项任务").fill("下个月的项目评审");
  await snap("nextmonth");
  await click("tasks", "添加");
  const current = new Date();
  const next = new Date(current.getFullYear(), current.getMonth() + 1, 1, 12);
  next.setDate(
    Math.min(
      current.getDate(),
      new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate(),
    ),
  );
  assert.ok(
    (await app("tasks").locator(".dayDetail").innerText()).includes(
      next.toLocaleDateString("zh-CN", { dateStyle: "full" }),
    ),
  );
  await snap("new-task");
  console.log(
    "Added destination",
    await app("tasks").locator("h2").innerText(),
    await app("tasks").locator(".todo").allInnerTexts(),
  );
  const created = app("tasks")
    .locator(".todo")
    .filter({ hasText: "下个月的项目评审" });
  await created.getByTitle("删除").click();
  await click("tasks", "撤销");
  await created.waitFor();
  await click("tasks", "回到今天");
  assert.equal(await created.count(), 0);
  await close();
  await dock("设置");
  await click("settings", "波光");
  await p.locator(".wall5.selected").waitFor();
  await click("settings", "金色海岸");
  await snap("prefs");
  await click("settings", "AI 模型");
  await snap("model");
  await close();
  await dock("文件");
  await snap("files");
  for (const name of ["研究资料", "我的文件"]) {
    await click("files", name);
    await app("files")
      .locator(".bar")
      .getByText("文件夹", { exact: true })
      .click();
    await p.locator(".dialog input").fill("实验记录");
    await p.locator(".dialog .primary").click();
    await click("files", "桌面");
  }
  await app("files")
    .locator(".fileRow")
    .filter({ hasText: "使用指南" })
    .getByTitle("移动")
    .click();
  await snap("move");
  console.log(
    "Move candidates",
    await app("files").locator(".bar").last().innerText(),
  );
  await app("files").getByPlaceholder("搜索文件夹或路径").fill("我的文件");
  await app("files")
    .locator(".folderChoices")
    .getByText("实验记录", { exact: true })
    .click();
  assert.ok(
    (await p.locator(".dialog").innerText()).includes(
      "桌面 / 我的文件 / 实验记录",
    ),
  );
  await p.locator(".dialog .primary").click();
  await app("files").locator(".undoStrip").waitFor();
  await app("files")
    .locator(".fileRow")
    .filter({ hasText: "使用指南" })
    .waitFor();
  await click("files", "撤销");
  await app("files")
    .locator(".fileRow")
    .filter({ hasText: "我的文件" })
    .waitFor();
  await click("files", "全部文件");
  await snap("all");
  await close();
  await dock("笔记");
  await snap("notes");
  await click("notes", "新建笔记");
  await app("notes")
    .locator(".docTitle")
    .fill("2027 年第一季度研究计划和阶段性汇报材料");
  await app("notes")
    .locator(".write")
    .fill(
      "# 研究计划\n\n新增基线数据，复核对比算法的校准结果。\n\n- 准备 3 组对照\n- 整理 2 月份记录\n- 发布月度总结\n\n## 近期发现\n\n这是一段研究笔记的正文。".repeat(
        3,
      ),
    );
  await click("notes", "分栏");
  await snap("split");
  await p.keyboard.press("Control+Alt+ArrowLeft");
  await snap("half");
  assert.ok((await app("notes").locator(".write").boundingBox()).width > 265);
  console.log(
    "Half width",
    await app("notes")
      .locator(".write,.read,.side,.bar")
      .evaluateAll((els) =>
        els.map((el) => [el.className, el.clientWidth, el.scrollWidth]),
      ),
  );
  await resize(900, 620);
  await snap("compact");
  assert.ok((await app("notes").locator(".write").boundingBox()).width > 350);
  assert.equal(await app("notes").locator(".read").count(), 0);
  console.log(
    "Compact width",
    await app("notes")
      .locator(".write,.read,.side,.bar")
      .evaluateAll((els) =>
        els.map((el) => [el.className, el.clientWidth, el.scrollWidth]),
      ),
  );
  await app("notes").getByTitle("笔记列表").click();
  await app("notes").getByPlaceholder("搜索笔记").waitFor();
  await snap("drawer");
  await app("notes")
    .locator(".noteBackdrop")
    .click({ position: { x: 380, y: 134 } });
  await resize(1280, 800);
  await app("notes").locator(".read").waitFor();
  console.log(
    "PASS schedule destination and undo, wallpaper, Finder move and undo, Notes drawer and responsive split",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
