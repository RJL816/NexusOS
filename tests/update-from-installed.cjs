// Pass the previous unpacked release directory. The old client's actual updater
// uses a temporary profile and cache. Do not confirm the install dialog.
const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { _electron } = require("playwright-core");
const version = require("../package.json").version;
const root = path.resolve(".tests");
fs.mkdirSync(root, { recursive: true });
const profile = fs.mkdtempSync(path.join(root, "upgrade-"));
async function start(dir) {
  const app = await _electron.launch({
    executablePath: path.resolve(dir, "Nexus OS.exe"),
    args: [
      "--user-data-dir=" + profile,
      "--disable-background-timer-throttling",
    ],
    env: { ...process.env, NEXUS_TEST_DIR: profile, LOCALAPPDATA: profile },
  });
  const page = await app.firstWindow();
  const actual = await app.evaluate(({ app }) => app.getPath("userData"));
  if (actual.toLowerCase() !== profile.toLowerCase()) {
    await app.close();
    throw Error("Expected a disposable upgrade profile");
  }
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows()[0];
    w.setOpacity(0);
    w.setSkipTaskbar(true);
  });
  await page.locator(".dock").waitFor();
  return { app, page };
}
(async () => {
  const { app, page } = await start(process.argv[2] || ".tests/v190-client");
  const state = () => page.evaluate(() => window.desktop("update:state"));
  let checkDock = false;
  try {
    const prev = (await state()).currentVersion;
    assert.notEqual(prev, version);
    if (process.argv.includes("--cached")) {
      assert.match(prev, /^\d+\.\d+\.\d+$/);
      const file = path.resolve("release", "NexusOS-Setup-" + prev + ".exe");
      const cache = path.join(profile, "nexus-os-updater");
      fs.mkdirSync(cache, { recursive: true });
      fs.copyFileSync(file, path.join(cache, "installer.exe"));
      fs.copyFileSync(file + ".blockmap", path.join(cache, "current.blockmap"));
      console.log("Using previous installer cache", prev);
    }
    await page
      .locator('.dock [aria-label="实验对比"],.dock [aria-label="科研项目"]')
      .click();
    await page.getByRole("button", { name: "研究笔记", exact: true }).click();
    await page.locator(".study textarea").first().fill("验证升级保留旧版项目");
    await page.locator('.dock [aria-label="设置"]').click();
    const magnify = page.locator(
      '.front .dockPreferences [aria-label="放大图标"]',
    );
    if (await magnify.count()) {
      await magnify.click();
      assert.equal(await magnify.getAttribute("aria-pressed"), "false");
      checkDock = true;
    }
    await page
      .locator(".front .side")
      .getByText("关于", { exact: true })
      .click();
    const action = page.locator(".osUpdates .primary");
    await action.click();
    async function until(expected, timeout) {
      const end = Date.now() + timeout;
      let last;
      while (Date.now() < end) {
        const s = await state();
        const info = s.status + " " + (s.percent ?? "");
        if (last !== info) {
          console.log(info, s.version || "", s.message || "");
          last = info;
        }
        if (s.status === expected) return s;
        if (s.status === "error") throw Error(s.message);
        await page.waitForTimeout(1000);
      }
      throw Error("Timed out waiting for " + expected);
    }
    assert.equal((await until("available", 90000)).version, version);
    await action.click();
    await until("downloaded", 1200000);
    const file = "NexusOS-Setup-" + version + ".exe";
    assert(
      fs
        .readFileSync(path.join(profile, "nexus-os-updater", "pending", file))
        .equals(fs.readFileSync(path.join("release", file))),
    );
    await page.screenshot({ path: ".tests/update-downloaded.png" });
    await action.click();
    await page.locator(".dialog").getByText("取消", { exact: true }).click();
    assert.equal((await state()).status, "downloaded");
    console.log(
      "PASS download, byte equality, cancel before install",
      prev,
      version,
    );
  } finally {
    await app.close();
  }
  const next = await start("release/win-unpacked");
  try {
    assert.equal(
      await next.app.evaluate(({ app }) => app.getVersion()),
      version,
    );
    await next.page.locator('.dock [aria-label="科研项目"]').click();
    await next.page.locator('.projectNav [aria-label="研究笔记"]').click();
    assert.equal(
      await next.page.locator(".study textarea").first().inputValue(),
      "验证升级保留旧版项目",
    );
    if (checkDock) {
      await next.page.locator('.dock [aria-label="设置"]').click();
      await next.page
        .locator(
          '.front .dockPreferences [aria-label="放大图标"][aria-pressed="false"]',
        )
        .waitFor();
    }
    console.log("PASS new version reads prior profile and preferences", {
      checkDock,
    });
  } finally {
    await next.app.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
