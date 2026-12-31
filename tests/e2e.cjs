const start = require("./launch.cjs"),
  assert = require("node:assert/strict"),
  http = require("node:http"),
  fs = require("node:fs"),
  path = require("node:path");
const server = http.createServer((req, res) => {
  if (req.method === "POST") {
    let s = "";
    req.on("data", (b) => (s += b));
    req.on("end", () => {
      const q = JSON.parse(s);
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          choices: [
            {
              message: { content: "本地接口验证 " + q.messages.at(-1).content },
            },
          ],
        }),
      );
    });
  } else {
    res.setHeader("Content-Type", "text/html");
    res.end("<title>Browser QA</title><h1>Source page 62488</h1>");
  }
});
server.listen(0, "127.0.0.1", () =>
  start(async (p, shot, resize, app) => {
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const url = "http://127.0.0.1:" + server.address().port;
    const loc = (s) => p.locator(s),
      click = (s) => loc(s).click({ timeout: 15000 }),
      dock = (n) => click('.dock [aria-label="' + n + '"]'),
      appwin = (n) => loc('[data-app="' + n + '"]'),
      within = (id, t) =>
        appwin(id).getByText(t, { exact: true }).first().click(),
      action = (id, n) =>
        appwin(id)
          .locator('[aria-label="' + n + '"]')
          .first()
          .click();
    const file = async (fn, name, data) => {
      const f = p.waitForEvent("filechooser");
      await fn();
      await (
        await f
      ).setFiles({
        name,
        mimeType: name.endsWith(".pdf") ? "application/pdf" : "text/plain",
        buffer: Buffer.from(data),
      });
    };
    const search = async (q) => {
      await p.keyboard.press("Control+k");
      await loc(".search input").fill(q);
      await p.keyboard.press("Enter");
    };
    try {
      await resize(1280, 790);
      const run = async (fn) => {
        try {
          await fn();
          if (await loc(".front").count())
            await p.keyboard.press("Control+Shift+d");
        } catch (e) {
          console.error("FAILED", e.message);
          errors.push(e.message);
          await p.keyboard.press("Escape");
          await p.keyboard.press("Control+Shift+d");
        }
      };
      await run(async () => {
        await dock("文件");
        await action("files", "进入全屏");
        await action("files", "退出全屏");
        await action("files", "最小化");
        await dock("文件");
        await file(
          () => within("files", "导入文件"),
          "proof.md",
          "Indexed Nexus 31415",
        );
        await loc(".fileRow")
          .filter({ hasText: "proof.md" })
          .getByTitle("移到回收站")
          .click();
        await dock("回收站");
        await action("files", "恢复");
        await search("Nexus 31415");
        assert.equal(await loc(".write").inputValue(), "Indexed Nexus 31415");
        await loc(".write").fill("Verified new text");
        await action("notes", "发送到画布");
        assert.match(
          await loc(".card textarea").last().inputValue(),
          /Verified/,
        );
        await within("board", "便签");
        await loc(".card textarea").last().fill("node 54");
        await action("board", "适应画布");
        await action("board", "放大");
        console.log("PASS file import, trash, search, Markdown, canvas");
      });
      await run(async () => {
        await dock("日程");
        await appwin("tasks").locator("input").fill("task QA");
        await within("tasks", "添加");
        await appwin("tasks").getByText("task QA").waitFor();
        await dock("科研项目");
        await appwin("research").locator(".study table").first().waitFor();
        assert.match(await appwin("research").innerText(), /79.5 ± 0.2828/);
        await action("research", "新建研究课题");
        await file(
          () => within("research", "导入 CSV"),
          "runs.csv",
          "method,accuracy\nA,10\nA,14\nB,15",
        );
        await within("research", "导入");
        await appwin("research").getByText("12 ± 2.8284").waitFor();
        await appwin("research").getByText("+3", { exact: true }).waitFor();
        await within("research", "生成实验报告");
        assert.match(
          await appwin("notes").locator("textarea").inputValue(),
          /12 ± 2.8284/,
        );
        console.log("PASS schedule, CSV aggregation, sample SD and report");
      });
      await run(async () => {
        await dock("编程工坊");
        await within("studio", "创建网页项目");
        await appwin("studio").locator("input").fill("待办清单");
        await within("studio", "使用模板");
        await within("studio", "运行");
        const frame = p.frameLocator("iframe");
        await frame.locator("input").fill("test entry");
        await frame.locator("button").press("Enter");
        await frame
          .locator("li")
          .filter({ hasText: "test entry" })
          .first()
          .waitFor();
        console.log("PASS generated app interaction, sandbox");
      });
      await run(async () => {
        await dock("Nexus AI");
        await loc(".composer textarea").fill("新建任务 模型测试");
        await action("ai", "发送");
        await loc(".msg.assistant").getByText("已添加到今日待办。").waitFor();
        await within("ai", "离线命令");
        await loc(".prefs input")
          .first()
          .fill(url + "/v1");
        await click(".switch");
        await within("settings", "打开助手");
        await loc(".composer textarea").fill("你好");
        await action("ai", "发送");
        await loc(".msg.assistant").getByText("本地接口验证 你好").waitFor();
        console.log("PASS assistant offline and compatible model (local stub)");
      });
      await run(async () => {
        await dock("浏览器");
        await appwin("browser").locator("input").fill(url);
        await appwin("browser").locator("input").press("Enter");
        await p.waitForFunction(() => {
          try {
            return (
              document.querySelector("webview")?.getTitle?.() === "Browser QA"
            );
          } catch {
            return false;
          }
        });
        await action("browser", "收藏网页");
        await action("browser", "摘录为笔记");
        await appwin("notes").locator("textarea").waitFor();
        assert.match(
          await appwin("notes").locator("textarea").inputValue(),
          /62488/,
        );
        console.log("PASS web navigation, bookmark, clipping");
      });
      await run(async () => {
        const pdf = await app.evaluate(async ({ BrowserWindow }) => {
          const w = new BrowserWindow({ show: false });
          await w.loadURL("data:text/html,<h1>QA-document-147</h1>");
          const b = await w.webContents.printToPDF({});
          w.close();
          return b.toString("base64");
        });
        await dock("论文阅读");
        await file(
          () => within("paper", "导入 PDF"),
          "sample.pdf",
          Buffer.from(pdf, "base64"),
        );
        await appwin("paper")
          .getByText(/QA-document-147/)
          .first()
          .waitFor({ timeout: 8000 });
        await within("paper", "到画布");
        console.log("PASS PDF text extraction to canvas");
      });
      await run(async () => {
        await dock("工具箱");
        await within("tools", "文本与 JSON");
        await appwin("tools").locator("textarea").first().fill('{"a":2}');
        await within("tools", "美化 JSON");
        assert.match(
          await appwin("tools").locator("textarea").last().inputValue(),
          /"a": 2/,
        );
        await dock("设置");
        await within("settings", "桌面与外观");
        await click('[aria-label="深色窗口"]');
        await p.waitForTimeout(300);
        await p.reload();
        await loc(".desktop.dark").waitFor();
        await search("proof.md");
        await appwin("notes").locator("textarea").waitFor();
        assert.equal(
          await appwin("notes").locator("textarea").inputValue(),
          "Verified new text",
        );
        await dock("文件");
        await click('[aria-label="窗口总览"]');
        await click('[aria-label="切换到笔记"]');
        await loc(".overview").waitFor({ state: "hidden" });
        await p.keyboard.press("Control+Alt+ArrowLeft");
        assert.ok((await appwin("notes").boundingBox()).width < 660);
        console.log("PASS tools, theme and database persistence");
      });
      assert.deepEqual(errors, []);
    } catch (e) {
      console.log(
        (
          await loc(".front")
            .innerText()
            .catch(() => "-")
        ).slice(0, 330),
      );
      await shot("fail").catch(() => {});
      throw e;
    }
  })
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => server.close()),
);
