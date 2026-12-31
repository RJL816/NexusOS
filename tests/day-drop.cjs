const assert = require("node:assert/strict"),
  http = require("node:http");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(
      "<title>课程延伸阅读</title><h1>讲义补充</h1><p>只摘录这里的研究问题。</p><footer>页面其余内容</footer>",
    );
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url =
    "http://127.0.0.1:" + server.address().port + "/class?chapter=3#proof";
  const q = (s) => p.locator(s),
    dock = (name) => q('.dock button[aria-label="' + name + '"]'),
    press = (k) => p.keyboard.press(k);
  const sheet = q(".shareSheet"),
    front = q(".win.front"),
    doc = q(".deskFile[title=使用指南]");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function drag(from, to) {
    const dataTransfer = await p.evaluateHandle(() => new DataTransfer());
    try {
      await from.dispatchEvent("dragstart", { dataTransfer });
      await to.dispatchEvent("dragover", { dataTransfer });
      assert.equal(await to.getAttribute("data-dropping"), "true");
      await to.dispatchEvent("drop", { dataTransfer });
      await from.dispatchEvent("dragend", { dataTransfer });
      await sheet.waitFor();
      assert.equal(await to.getAttribute("data-dropping"), null);
    } finally {
      await dataTransfer.dispose();
    }
  }
  const save = async () => {
    await sheet.locator(".shareFoot input").check();
    await sheet.locator("button[type=submit]").click();
    await sheet.waitFor({ state: "hidden" });
  };
  try {
    await resize(1180, 780);
    await drag(doc, dock("日程"));
    assert.match(await sheet.getByLabel("待办内容").inputValue(), /使用指南/);
    await press("Escape");
    await sheet.waitFor({ state: "detached" });
    await dock("文件").click();
    const f = q(".front .fileBrowser .fileRow")
      .filter({ hasText: "使用指南" })
      .locator("[data-file]");
    await f.click({ button: "right" });
    await q(".menu").getByText("分享与关联").click();
    assert.equal(
      await sheet.locator(".sharePreview b").innerText(),
      "使用指南",
    );
    await press("Shift+Tab");
    assert.ok(
      await sheet.evaluate((el) => el.contains(document.activeElement)),
    );
    await press("Escape");
    await drag(f, dock("科研项目"));
    assert.equal(
      await sheet.locator(".shareHeading strong").innerText(),
      "关联科研项目",
    );
    await press("Escape");
    await drag(f, dock("无限画布"));
    await sheet.locator("textarea").fill("第一份随手记");
    await save();
    const card = front.locator(".card").last();
    assert.match(await card.locator("textarea").inputValue(), /第一份随手记/);
    await card.getByTitle("打开来源").click();
    await front.locator(".courseNotes").waitFor();
    assert.equal(await doc.count(), 1);
    console.log(
      "PASS desktop and Finder drag into Dock, cancel safely, Finder context action, keyboard focus and board source without moving the note",
    );
    await dock("浏览器").click();
    const input = front.getByPlaceholder("搜索网页或输入网址");
    await input.fill(url);
    await input.press("Enter");
    const loaded = () =>
      p.waitForFunction(() => {
        try {
          return (
            document.querySelector(".front webview")?.getTitle() ===
            "课程延伸阅读"
          );
        } catch {
          return false;
        }
      });
    await loaded();
    const web = front.locator("webview"),
      id = await web.evaluate((el) => el.getWebContentsId());
    await web.evaluate((el) =>
      el.executeJavaScript(
        "(()=>{const r=document.createRange();r.selectNodeContents(document.querySelector('p'));getSelection().removeAllRanges();getSelection().addRange(r);return true})()",
      ),
    );
    await app.evaluate(({ webContents }, id) => {
      const guest = webContents.fromId(id);
      for (const type of ["keyDown", "keyUp"])
        guest.sendInputEvent({
          type,
          keyCode: "L",
          modifiers: ["control", "shift"],
        });
    }, id);
    await sheet.locator("[data-action=notes]").click();
    const content = await sheet.locator("textarea").inputValue();
    assert.equal(content, url + "\n\n只摘录这里的研究问题。");
    if (!(await sheet.getByLabel("新建名称").isVisible()))
      await sheet.getByText("新建笔记").click();
    await sheet.getByLabel("新建名称").fill("课程阅读与问题");
    await shot("day-web");
    await save();
    const note = front.locator("textarea.write");
    assert.ok((await note.inputValue()).includes(content));
    assert.ok(!(await note.inputValue()).includes("页面其余内容"));
    await front.locator(".noteSource button").first().click();
    await loaded();
    assert.equal(await input.inputValue(), url);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Ctrl+Shift+L from a real embedded browser clips only selected text and restores the precise URL including the chapter anchor",
    );
  } catch (e) {
    await shot("day-drop-failure");
    throw e;
  } finally {
    server.closeAllConnections();
    server.close();
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
