const start = require("./launch.cjs");
const { PDFDocument } = require("pdf-lib");
const http = require("node:http");
const received = [],
  hits = [];
const local = http.createServer(async (req, res) => {
  if (req.method === "POST") {
    let payload = "";
    for await (const part of req) payload += part;
    const data = JSON.parse(payload);
    const q = data.messages.at(-1).content;
    received.push(q);
    const isCode = data.messages[0].content.includes("HTML");
    res.setHeader("Content-Type", "application/json");
    setTimeout(
      () =>
        res.end(
          JSON.stringify({
            choices: [
              { message: { content: isCode ? "<p>NEW_FROM_MODEL</p>" : "ok" } },
            ],
          }),
        ),
      isCode ? 900 : 10,
    );
  } else {
    hits.push(req.url);
    res.setHeader("Content-Type", "text/html");
    res.end(
      '<title>Test article</title><p>ONLY_LOCAL_ARTICLE_310</p><input name="localdraft">',
    );
  }
});
local.listen(0, "127.0.0.1", () =>
  start(async (p, shot, resize) => {
    await resize(1380, 880);
    const localURL = "http://127.0.0.1:" + local.address().port;
    const win = (id) => p.locator('[data-app="' + id + '"]');
    const dock = (id) => p.locator('.dock [aria-label="' + id + '"]').click();
    const label = (id, name) =>
      win(id).getByTitle(name, { exact: true }).first().click();
    const text = (id, name) =>
      win(id).getByText(name, { exact: true }).first().click();
    const checks = {
      Canvas_Undo_Import: ({ before, after }) =>
        after[0] === "edited original 004" && before.length === after.length + 1,
      PDF_Excerpt: ({ pasted, sourceRestored }) =>
        pasted.includes("Proof") &&
        !pasted.includes("SOURCE") &&
        sourceRestored,
      Studio_Preview_Switch: ({ items }) => items.includes("my local edit"),
      Webview_Switch: ({ value, requests }) =>
        value === "draft 3" && requests === 1,
      Assistant_Attachment_Reuse: ({ received }) =>
        received.length === 2 &&
        received[0].includes("ONLY_LOCAL_ARTICLE_310") &&
        !received[1].includes("ONLY_LOCAL_ARTICLE_310"),
      Studio_Model_Concurrent_Edit: ({ editor }) =>
        editor.includes("second user edit"),
    };
    const run = async (title, fn) => {
      try {
        const details = await fn(),
          ok = checks[title](details);
        console.log(ok ? "PASS" : "FAIL", title, JSON.stringify(details));
        if (!ok) process.exitCode = 1;
      } catch (e) {
        process.exitCode = 1;
        console.error("TEST ISSUE", title, e.message);
        await shot("apps-qa-" + title).catch(() => {});
      }
    };
    p.setDefaultTimeout(5500);
    await run("Canvas_Undo_Import", async () => {
      await dock("无限画布");
      const cards = win("board").locator(".card textarea");
      await cards.first().fill("edited original 004");
      await dock("笔记");
      await label("notes", "发送到画布");
      const before = await cards.evaluateAll((cs) =>
        cs.map((c) => c.value.slice(0, 25)),
      );
      await label("board", "撤销");
      const after = await cards.evaluateAll((cs) =>
        cs.map((c) => c.value.slice(0, 25)),
      );
      let secondUndo = null;
      if (before.length === after.length) {
        await label("board", "撤销");
        secondUndo = await cards.evaluateAll((cs) =>
          cs.map((c) => c.value.slice(0, 25)),
        );
      }
      return { before, after, secondUndo };
    });
    await run("PDF_Excerpt", async () => {
      await dock("论文阅读");
      const doc = await PDFDocument.create();
      doc.addPage().drawText("PageOne controls");
      doc.addPage().drawText("PageTwo Proof SOURCE");
      const choosing = p.waitForEvent("filechooser");
      await text("paper", "导入 PDF");
      await (
        await choosing
      ).setFiles({
        name: "qa.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(await doc.save()),
      });
      await win("paper").getByText("PageOne controls").waitFor();
      await label("paper", "下一页");
      await win("paper").getByText("PageTwo Proof SOURCE").waitFor();
      await win("paper")
        .locator(".extract")
        .evaluate((el) => {
          const tx = el.firstChild;
          window.getSelection().setBaseAndExtent(tx, 8, tx, 13);
        });
      await text("paper", "到画布");
      const pasted = await win("board")
        .locator(".card textarea")
        .last()
        .inputValue();
      await dock("论文阅读");
      await label("paper", "上一页");
      await win("paper").getByText("PageOne controls").waitFor();
      await dock("无限画布");
      await win("board").getByTitle("打开来源").last().click();
      await win("paper").getByText("PageTwo Proof SOURCE").waitFor();
      return { pasted, sourceRestored: true };
    });
    await run("Studio_Preview_Switch", async () => {
      await dock("编程工坊");
      await text("studio", "创建网页项目");
      await win("studio").locator("input").fill("待办清单");
      await text("studio", "使用模板");
      await text("studio", "运行");
      const f = p.frameLocator("iframe");
      await f.locator("input").fill("my local edit");
      await f.locator("button").click();
      await f.locator("li").waitFor();
      await dock("日程");
      await dock("编程工坊");
      await p.waitForTimeout(400);
      return { items: await f.locator("li").allInnerTexts() };
    });
    await run("Webview_Switch", async () => {
      await dock("浏览器");
      const input = win("browser").locator("input");
      await input.fill(localURL + "/article");
      await input.press("Enter");
      await p.waitForFunction(() => {
        try {
          return (
            document.querySelector("webview")?.getTitle() === "Test article"
          );
        } catch {
          return false;
        }
      });
      const webScript = (expr) =>
        win("browser")
          .locator("webview")
          .evaluate((w, s) => w.executeJavaScript(s), expr);
      await webScript('document.querySelector("input").value="draft 3"');
      await dock("日程");
      await dock("浏览器");
      await p.waitForTimeout(600);
      return {
        value: await webScript('document.querySelector("input").value'),
        requests: hits.filter((x) => x === "/article").length,
      };
    });
    await run("Assistant_Attachment_Reuse", async () => {
      await label("browser", "总结网页");
      const draft = win("ai").locator(".composer textarea");
      await draft.waitFor();
      await text("ai", "离线命令");
      await p
        .locator(".prefs input")
        .first()
        .fill(localURL + "/v1");
      await p.locator(".switch").click();
      await text("settings", "打开助手");
      await label("ai", "发送");
      await win("ai").locator(".assistant").waitFor();
      await p.keyboard.press("Control+k");
      await p.locator(".search input").fill("UNRELATED QUESTION");
      await p.locator(".search input").press("Enter");
      await label("ai", "发送");
      await p.waitForTimeout(500);
      return { received };
    });
    await run("Studio_Model_Concurrent_Edit", async () => {
      await dock("编程工坊");
      const editor = win("studio").locator("textarea");
      await editor.fill("<h1>first</h1>");
      await text("studio", "生成代码");
      await editor.fill("<h1>second user edit</h1>");
      await p.waitForTimeout(1500);
      return {
        editor: await editor.inputValue(),
        versions: await win("studio").locator(".code select option").count(),
      };
    });
  })
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => local.close()),
);
