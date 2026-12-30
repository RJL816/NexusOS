const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const dir = path.resolve(".tests/package-" + Date.now());
fs.mkdirSync(dir, { recursive: true });
async function launch(round) {
  const app = await _electron.launch({
    executablePath: path.resolve("release/win-unpacked/Nexus OS.exe"),
    args: ["--user-data-dir=" + dir, "--force-device-scale-factor=1"],
  });
  try {
    const p = await app.firstWindow();
    const cfg = await app.evaluate(({ BrowserWindow, app, session }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setOpacity(0);
      w.setSkipTaskbar(true);
      w.setSize(1200, 800);
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest(
          { urls: ["https://player.bilibili.com/*"] },
          (d, cb) => cb({ cancel: true }),
        );
      return [
        app.isPackaged,
        app.getVersion(),
        app.getPath("userData").toLowerCase(),
      ];
    });
    assert.deepEqual(cfg, [
      true,
      require("../package.json").version,
      dir.toLowerCase(),
    ]);
    p.setDefaultTimeout(9000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const q = (s) => p.locator(s),
      title = (t) => p.getByTitle(t, { exact: true }).first();
    async function part(n) {
      await title("切换分 P").click();
      await q(".dialog input").fill(String(n));
      await q(".dialog .primary").click();
      await q(".lecPart")
        .getByText("P" + n, { exact: true })
        .waitFor();
    }
    const draft = q(".lecCapture textarea");
    const at = p.getByLabel("标记时间");
    const overview = q('header [aria-label="窗口总览"]');
    await q(".dock").waitFor();
    if (round === 1) {
      await q('.dock [aria-label="学习中心"]').click();
      await q(".learnHub").getByText("B 站课程").first().click();
      await q(".lecField input").fill(
        "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
      );
      await q(".lecJoin .lecBlue").click();
      await draft.fill("第二讲重点");
      await p.keyboard.press("Control+Enter");
      await q(".lecMark").first().waitFor();
      await draft.fill("第二讲草稿");
      await at.fill("01:42");
      await part(3);
      assert.equal(await draft.inputValue(), "");
      assert.equal(await q(".lecMark").count(), 0);
      await draft.fill("第三讲草稿");
      await part(2);
      assert.equal(await draft.inputValue(), "第二讲草稿");
      await overview.click();
      await title("保存当前桌面布局").click();
      await p.keyboard.press("Escape");
      await draft.fill("关机前的第二讲草稿");
      await p.waitForTimeout(160);
    } else {
      await overview.click();
      await title("恢复桌面布局").click();
      await q(".lecPart").getByText("P2", { exact: true }).waitFor();
      assert.equal(await draft.inputValue(), "关机前的第二讲草稿");
      assert.equal(await at.inputValue(), "01:42");
      assert.equal(await q(".lecMark time").innerText(), "01:35");
      assert.equal(
        new URL(
          await q(".lecSurface webview").getAttribute("src"),
        ).searchParams.get("t"),
        "95",
      );
      await part(3);
      assert.equal(await draft.inputValue(), "第三讲草稿");
      assert.equal(await q(".lecMark").count(), 0);
      await part(2);
      await q(".lecCapture .lecBlue").click();
      await q(".lecMark").nth(1).waitFor();
      await title("在笔记中打开").click();
      assert.match(
        await q(".front .write").inputValue(),
        /\[01:42\] 关机前的第二讲草稿/,
      );
      console.log(
        "PASS packaged restart, layout restore, progress, two independent P2/P3 drafts, notes and timestamps",
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await app.close();
  }
}
launch(1)
  .then(() => launch(2))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
