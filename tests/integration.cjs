const assert = require("node:assert/strict");
const fs = require("node:fs"),
  path = require("node:path"),
  JSZip = require("jszip"),
  { PDFDocument } = require("pdf-lib");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const click = (l) => l.evaluate((el) => el.click()),
    dock = (name) => click(p.locator('.dock [aria-label="' + name + '"]')),
    win = (id) => p.locator('[data-app="' + id + '"]');
  const button = (id, name) =>
    click(win(id).getByText(name, { exact: true }).first());
  const file = async (fn, f) => {
    const choosing = p.waitForEvent("filechooser");
    await fn();
    await (await choosing).setFiles(f);
  };
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  await app.evaluate(({ session, app }, profile) => {
    app.nexusBackup = new Promise((resolve) =>
      session.defaultSession.once("will-download", (_, item) => {
        item.setSavePath(profile + "/workspace.zip");
        item.once("done", (_, state) => resolve(state));
      }),
    );
  }, profile);
  await resize(1270, 810);
  await dock("工具箱");
  await button("tools", "PDF 合并与提取");
  const doc = await PDFDocument.create();
  doc.addPage().drawText("First");
  doc.addPage().drawText("Second");
  await file(() => button("tools", "选择文件"), {
    name: "two.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  });
  await win("tools")
    .getByPlaceholder(/全部页/)
    .fill("2");
  await button("tools", "存到论文库");
  await win("paper").getByText("Second").waitFor();
  assert.match(await win("paper").innerText(), /1 \/ 1/);
  console.log("PASS PDF selection to library");
  await dock("工具箱");
  await button("tools", "Word 转笔记");
  const z = new JSZip();
  z.file(
    "word/document.xml",
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Integrated note</w:t></w:r></w:p></w:body></w:document>',
  );
  await file(() => button("tools", "选择 Word 文档"), {
    name: "convert.docx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: await z.generateAsync({ type: "nodebuffer" }),
  });
  assert.equal(
    await win("notes").locator("textarea").inputValue(),
    "Integrated note",
  );
  console.log("PASS Word XML text to note");
  const write = win("notes").locator(".write");
  await write.focus();
  await p.keyboard.press("Control+a");
  await win("notes").getByTitle("生成复习卡").click();
  await win("notes").getByLabel("问题", { exact: true }).fill("ZIP 课程测试");
  await button("notes", "保存复习卡");
  await dock("学习中心");
  await button("notebook", "打开示例课");
  await win("notebook").locator(".nbCell.python").first().waitFor();
  await p.keyboard.press("Control+w");
  await dock("设置");
  await button("settings", "数据与应用");
  const links = await p.evaluate(() => window.desktop("links"));
  console.log(
    "Original program paths detected:",
    !!links.research,
    !!links.paper,
  );
  await button("settings", "导出备份");
  const backup = path.join(profile, "workspace.zip");
  assert.equal(
    await app.evaluate(({ app }) =>
      Promise.race([
        app.nexusBackup,
        new Promise((r) => setTimeout(() => r("timeout"), 12000)),
      ]),
    ),
    "completed",
  );
  const data = await JSZip.loadAsync(fs.readFileSync(backup));
  assert.equal(!!data.file("workspace.json"), true);
  const saved = JSON.parse(await data.file("workspace.json").async("string"));
  assert.equal(saved.cards[0].question, "ZIP 课程测试");
  assert.equal(saved.items.find((i) => i.type === "notebook").cells.length, 6);
  const paper = saved.items.find((i) => i.type === "paper");
  assert.ok(data.file("data/" + paper.id));
  await dock("日程");
  await win("tasks").locator("input").fill("temporary marker");
  await win("tasks").locator("input").press("Enter");
  await win("tasks").getByText("temporary marker").waitFor();
  await dock("设置");
  await file(() => button("settings", "恢复备份"), backup);
  await click(p.locator(".dialog .primary"));
  await p.waitForTimeout(1200);
  await p.waitForFunction(
    () => !document.querySelector(".win") && document.querySelector(".dock"),
  );
  await dock("日程");
  assert.ok(!(await win("tasks").innerText()).includes("temporary marker"));
  await dock("论文阅读");
  await win("paper").getByText("Second").waitFor();
  console.log("PASS ZIP export, restore, PDF reopen");
  await dock("学习中心");
  await win("notebook").getByText("继续学习").waitFor();
  await win("notebook")
    .locator(".learnNav")
    .filter({ hasText: "复习卡" })
    .click();
  await win("notebook").getByText("ZIP 课程测试", { exact: true }).waitFor();
  await p.keyboard.press("Control+w");
  console.log("PASS ZIP notebook and study cards");
  await dock("笔记");
  await click(p.locator('header [aria-label="窗口总览"]'));
  await p.waitForTimeout(900);
  await shot("overview");
  await click(p.locator('[aria-label="切换到日程"]'));
  await p.keyboard.press("Control+Alt+ArrowLeft");
  assert.ok((await win("tasks").boundingBox()).width < 650);
  await p.keyboard.press("Control+Shift+d");
  await dock("编程工坊");
  await button("studio", "创建网页项目");
  await win("studio").locator("input").fill("待办清单");
  await button("studio", "使用模板");
  await button("studio", "运行");
  const frame = p.frameLocator("iframe");
  await frame.locator("input").fill("interactive test");
  await p.waitForTimeout(650);
  await frame.locator("button").click();
  await shot("guest");
  await frame
    .locator("li")
    .filter({ hasText: "interactive test" })
    .first()
    .waitFor({ timeout: 4500 });
  console.log("PASS overview, split screen and preview pointer interaction");
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
