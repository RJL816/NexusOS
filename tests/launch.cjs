const { _electron } = require("playwright-core"),
  path = require("path"),
  fs = require("fs");
module.exports = async function start(test) {
  // Multiple suites can launch in the same millisecond. Never reuse another
  // process's profile or Electron's single-instance lock.
  const root = path.resolve(".tests");
  fs.mkdirSync(root, { recursive: true });
  const profile = path.join(root, "session-" + Date.now() + process.pid);
  fs.mkdirSync(profile);
  const production = process.argv.includes("--packaged");
  const app = await _electron.launch({
    ...(production
      ? { executablePath: path.resolve("release/win-unpacked/Nexus OS.exe") }
      : {}),
    args: [
      production ? "--user-data-dir=" + profile : ".",
      ...(process.argv.includes("--native-dpi")
        ? []
        : [
            "--force-device-scale-factor=" +
              (process.argv.includes("--hidpi") ? "1.5" : "1"),
          ]),
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
    ],
    env: { ...process.env, NEXUS_TEST_DIR: profile },
    timeout: 22000,
  });
  try {
    let p = await app.firstWindow();
    const environment = await app.evaluate(({ app }) => [
      app.isPackaged,
      app.getPath("userData").toLowerCase(),
    ]);
    require("node:assert/strict").deepEqual(environment, [
      production,
      profile.toLowerCase(),
    ]);
    if (production) console.log("Testing isolated production application");
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setOpacity(0);
      w.setSkipTaskbar(true);
      w.showInactive();
    });
    p.on("pageerror", (e) => console.log("ERROR", e.message));
    p.on("console", (m) => {
      if (["warning", "error"].includes(m.type()))
        console.log(m.text().slice(0, 200));
    });
    p.setDefaultTimeout(15000);
    const resize = async (w, h) => {
      await app.evaluate(
        ({ BrowserWindow }, [w, h]) =>
          BrowserWindow.getAllWindows()[0].setSize(w, h),
        [w, h],
      );
      await p.waitForTimeout(330);
    };
    const shot = async (name) => {
      await p.waitForTimeout(350);
      // CDP screenshots in Electron can scale a guest independently of the
      // containing view, cutting off the right and bottom of the video.
      // Capture the actual composited window for all embedded pages instead.
      if (await p.locator("webview").count()) {
        const host = await app.browserWindow(p);
        try {
          const png = await host.evaluate(async (window) => {
            const frame = await window.webContents.capturePage();
            if (frame.isEmpty()) throw Error("No composited frame available");
            return frame.toPNG().toString("base64");
          });
          fs.writeFileSync(
            ".tests/" + name + ".png",
            Buffer.from(png, "base64"),
          );
        } finally {
          await host.dispose();
        }
        return;
      }
      await p.screenshot({
        scale: "css",
        path: ".tests/" + name + ".png",
        timeout: 4000,
      });
    };
    try {
      await p.waitForSelector(".dock");
    } catch (error) {
      const status = await p
        .evaluate(() => ({
          ready: document.readyState,
          splash: !!document.querySelector("#startup"),
          shell: !!document.querySelector(".desktop"),
          dock: !!document.querySelector(".dock"),
        }))
        .catch(() => null);
      console.error("Workspace startup failed", status);
      throw error;
    }
    await test(p, shot, resize, app);
  } finally {
    await app.close();
  }
};

// Runs in Electron's main process. On Windows an explicit scale override is
// applied a second time to Display.bounds, but not to BrowserWindow bounds.
// Undo only that extra conversion. Native DPI and 100% need no adjustment.
module.exports.displayMetrics = ({ app, BrowserWindow, screen }) => {
  const win = BrowserWindow.getAllWindows()[0];
  const bounds = win.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const forced = Number(
    app.commandLine.getSwitchValue("force-device-scale-factor"),
  );
  return {
    display:
      process.platform === "win32" && forced > 1
        ? screen.dipToScreenRect(win, display.bounds)
        : display.bounds,
    scale: display.scaleFactor,
    bounds,
    content: win.getContentBounds(),
    full: win.isFullScreen(),
    events: win.testEvents,
  };
};
