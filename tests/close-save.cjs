const { _electron } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path"),
  fs = require("node:fs");
const profile = fs.mkdtempSync(path.resolve(".tests/close-"));
const production = process.argv.includes("--packaged");
async function launch() {
  const app = await _electron.launch({
    ...(production
      ? { executablePath: path.resolve("release/win-unpacked/Nexus OS.exe") }
      : {}),
    args: [
      production ? "--user-data-dir=" + profile : ".",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
    ],
    env: { ...process.env, NEXUS_TEST_DIR: profile },
    timeout: 30000,
  });
  const page = await app.firstWindow();
  const actual = await app.evaluate(
    ({ app, BrowserWindow, dialog, ipcMain }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setOpacity(0);
      w.setSkipTaskbar(true);
      w.showInactive();
      app.guardLog = [];
      dialog.showMessageBox = async (_win, o) => {
        app.guardLog.push(o.message);
        return { response: 0 };
      };
      ipcMain.on("workspace-saved", (_, id, ok) => {
        app.guardLog.push({ id, ok });
      });
      return [app.isPackaged, app.getPath("userData")];
    },
  );
  assert.equal(actual[0], production);
  assert.equal(actual[1].toLowerCase(), profile.toLowerCase());
  page.setDefaultTimeout(14000);
  await page.locator(".dock").waitFor();
  return { app, page };
}
async function fastClose(app, p, selector, text) {
  const closed = app.waitForEvent("close", { timeout: 20000 });
  // Dispatch input and request the native close within the same renderer task.
  await p
    .locator(selector)
    .evaluate((el, text) => {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      ).set.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      void window.desktop("close");
    }, text)
    .catch((e) => {
      if (!/closed|destroyed/.test(e.message)) throw e;
    });
  await closed;
}
async function run() {
  const text =
    "# 导出前最后一行\n" +
    "方法甲、方法乙结果复核。\n".repeat(240) +
    "关闭前最新内容 314159";
  let a = await launch();
  try {
    const p = a.page;
    await p.locator(".dock [aria-label=科研项目]").click();
    await p.locator(".projectNav [aria-label=论文写作]").click();
    await p.getByLabel("论文草稿").fill("第一稿");
    await fastClose(a.app, p, "[aria-label=论文草稿]", text);
    a = await launch();
    const p2 = a.page;
    await p2.locator(".dock [aria-label=科研项目]").click();
    assert.equal(await p2.getByLabel("论文草稿").inputValue(), text);
    await p2.evaluate(() => {
      const put = IDBObjectStore.prototype.put;
      window.restoreDB = () => (IDBObjectStore.prototype.put = put);
      IDBObjectStore.prototype.put = function (...args) {
        const req = put.apply(this, args);
        this.transaction.abort();
        return req;
      };
    });
    await p2.getByLabel("论文草稿").fill("模拟磁盘写入出错，暂存稿仍然可编辑");
    await p2.locator(".toast[role=alert]").waitFor();
    await p2.evaluate(() => window.desktop("close"));
    await p2.waitForFunction(() => !document.body.inert);
    await p2.waitForTimeout(250);
    const log = await a.app.evaluate(({ app }) => app.guardLog);
    assert.ok(
      log.some((s) => typeof s === "string" && s.includes("保存")),
      JSON.stringify(log),
    );
    assert.ok(log.some((r) => r.ok === false));
    assert.equal(await p2.evaluate(() => document.body.inert), false);
    await p2.evaluate(() => window.restoreDB());
    await p2.keyboard.press("Control+n");
    const note = p2.locator(".front textarea.write");
    await note.fill("未完成");
    await p2.locator(".toast[role=alert]").waitFor({ state: "hidden" });
    await fastClose(
      a.app,
      p2,
      ".front textarea.write",
      "快速关闭后的笔记 271828",
    );
    a = await launch();
    const p3 = a.page;
    await p3.locator(".resumeEntry").first().click();
    assert.equal(
      await p3.locator(".front textarea.write").inputValue(),
      "快速关闭后的笔记 271828",
    );
    await p3.locator(".dock [aria-label=科研项目]").click();
    assert.match(
      await p3.getByLabel("论文草稿").inputValue(),
      /暂存稿仍然可编辑/,
    );
    console.log(
      "PASS real close + two relaunches, final keystroke, aborted transactions keep app open, successful retry, note and manuscript",
    );
  } finally {
    await a.app.close().catch(() => {});
  }
}
run().catch((e) => {
  console.error(
    e.message.slice(0, 800),
    e.stack?.split("\n").slice(-3).join("\n"),
  );
  process.exitCode = 1;
});
