// Real Bilibili controls, disposable profile, no sign-in.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const original = process.argv.includes("--original");
const fill = process.argv.includes("--fill");
const fit = process.argv.includes("--fit");
const variant = original ? "site" : "embed";
const share = "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95";
const prefix =
  "player-fullscreen-" + variant + (fit ? "-fit" : fill ? "-fill" : "");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s);
  const web = q(".lecSurface webview");
  const run = (fn) =>
    web.evaluate(
      (el, source) => el.executeJavaScript(source),
      "(" + fn.toString() + ")()",
    );
  const report = {};
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  async function measure(name) {
    const main = await app.evaluate(({ BrowserWindow, screen }) => {
      const win = BrowserWindow.getAllWindows()[0];
      const display = screen.getDisplayMatching(win.getBounds());
      return {
        display: display.bounds,
        scale: display.scaleFactor,
        bounds: win.getBounds(),
        content: win.getContentBounds(),
        full: win.isFullScreen(),
        events: win.testEvents,
      };
    });
    const host = await p.evaluate(() => {
      const el = document.querySelector(".lecSurface webview");
      const rect = el.getBoundingClientRect();
      const hits = [
        [5, 5],
        [5, innerHeight - 6],
        [innerWidth - 6, 5],
        [innerWidth - 6, innerHeight - 6],
        [innerWidth / 2, innerHeight / 2],
      ].map(([x, y]) => document.elementFromPoint(x, y)?.tagName);
      return {
        viewport: [innerWidth, innerHeight],
        full: document.fullscreenElement?.tagName || null,
        webview: [rect.x, rect.y, rect.width, rect.height],
        hits,
        events: window.testEvents,
      };
    });
    const guest = await run(() => {
      const v = document.querySelector("video"),
        r = v.getBoundingClientRect();
      return {
        viewport: [innerWidth, innerHeight],
        full: document.fullscreenElement?.className || null,
        video: [r.x, r.y, r.width, r.height],
        fit: getComputedStyle(v).objectFit,
        duration: v.duration,
        enabled: document.fullscreenEnabled,
        time: v.currentTime,
        events: window.testEvents,
      };
    });
    report[name] = { main, host, guest };
    console.log(name, JSON.stringify(report[name]));
    fs.writeFileSync(
      ".tests/" + prefix + ".json",
      JSON.stringify(report, null, 2),
    );
    return report[name];
  }
  try {
    await resize(1280, 800);
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.testEvents = [];
      const listen = (obj, tag) => {
        for (const event of [
          "enter-html-full-screen",
          "leave-html-full-screen",
          "enter-full-screen",
          "leave-full-screen",
        ])
          obj.on(event, () => win.testEvents.push(tag + " " + event));
      };
      listen(win, "window");
      listen(win.webContents, "host");
      win.webContents.on("did-attach-webview", (_, guest) => {
        guest.setAudioMuted(true);
        listen(guest, "guest");
      });
    });
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".lecField input").fill(share);
    await q(".lecBlue").click();
    if (original) await q(".siteToggle").click();
    await q('.lecPlayer[data-player-state="ready"]').waitFor({
      timeout: 30000,
    });
    if (fill || fit) {
      await p.getByTitle("更多视频操作").click();
      const pref = p.getByTitle("全屏时铺满画面，可能裁切边缘");
      assert.equal(await pref.getAttribute("aria-pressed"), "true");
      await pref.click();
      await q(".lecMenu").waitFor({ state: "hidden" });
      if (fill) {
        await p.getByTitle("更多视频操作").click();
        assert.equal(await pref.getAttribute("aria-pressed"), "false");
        await pref.click();
        await q(".lecMenu").waitFor({ state: "hidden" });
      }
    }
    await web.evaluate((el) => {
      window.testEvents = [];
      for (const name of ["enter-html-full-screen", "leave-html-full-screen"])
        el.addEventListener(name, () => window.testEvents.push(name));
      document.addEventListener("fullscreenchange", () =>
        window.testEvents.push("fullscreenchange"),
      );
    });
    await run(async () => {
      window.testEvents = [];
      for (const name of [
        "fullscreenchange",
        "fullscreenerror",
        "webkitfullscreenchange",
        "webkitfullscreenerror",
      ])
        document.addEventListener(name, () => window.testEvents.push(name));
      document.addEventListener(
        "click",
        (e) =>
          window.testEvents.push(
            "click " +
              e.isTrusted +
              " " +
              e.target.parentElement?.getAttribute("class"),
          ),
        true,
      );
      const v = document.querySelector("video");
      v.muted = true;
      await v.play();
      for (let attempt = 0; attempt < 120; attempt++) {
        if (document.querySelector(".bpx-player-ctrl-full")?.offsetHeight)
          break;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      v.scrollIntoView({ block: "center", inline: "center" });
      return true;
    });
    const rect = await run(() =>
      document.querySelector("video").getBoundingClientRect().toJSON(),
    );
    const guestId = await web.evaluate((el) => el.getWebContentsId());
    const send = (events) =>
      app.evaluate(
        ({ webContents }, { guestId, events }) => {
          const guest = webContents.fromId(guestId);
          for (const input of events) guest.sendInputEvent(input);
        },
        { guestId, events },
      );
    await send([
      {
        type: "mouseMove",
        x: Math.round(rect.x + rect.width / 2),
        y: Math.round(rect.y + rect.height / 2),
      },
      {
        type: "mouseMove",
        x: Math.round(rect.right) - 29,
        y: Math.round(rect.bottom) - 24,
      },
    ]);
    await p.waitForTimeout(400);
    const button = await run(() => {
      const el = document.querySelector(
        '.bpx-player-ctrl-full,[aria-label="全屏"],[title="全屏"]',
      );
      if (!el) return null;
      const { x, y, width, height } = el.getBoundingClientRect();
      return {
        name: el.getAttribute("class"),
        title: el.getAttribute("aria-label") || el.title,
        x,
        y,
        width,
        height,
      };
    });
    const before = await measure("before");
    assert.ok(
      button?.width && button?.height,
      "Bilibili fullscreen button not found",
    );
    console.log("click", button);
    await send(
      ["mouseMove", "mouseDown", "mouseUp"].map((type) => ({
        type,
        button: "left",
        clickCount: 1,
        x: Math.round(button.x + button.width / 2),
        y: Math.round(button.y + button.height / 2),
      })),
    );
    await p.waitForTimeout(1300);
    const during = await measure("during");
    await shot(prefix);
    await send([
      { type: "keyDown", keyCode: "Escape" },
      { type: "keyUp", keyCode: "Escape" },
    ]);
    await p.waitForTimeout(1200);
    const after = await measure("after");
    await run(() => {
      document.querySelector("video")?.pause();
    });
    const { width, height } = during.main.display;
    assert.ok(
      during.guest.events.some((e) => e.startsWith("click true ")),
      "Trusted guest click not received",
    );
    assert.deepEqual(during.main.bounds, during.main.display);
    assert.deepEqual(during.host.viewport, [width, height]);
    assert.deepEqual(during.host.webview, [0, 0, width, height]);
    assert.deepEqual(during.guest.viewport, [width, height]);
    assert.deepEqual(during.guest.video, [0, 0, width, height]);
    assert.equal(during.guest.fit, fit ? "contain" : "cover");
    assert.equal(after.guest.fit, before.guest.fit);
    assert.ok(during.host.hits.every((t) => t === "WEBVIEW"));
    assert.deepEqual(after.main.bounds, before.main.bounds);
    assert.deepEqual(after.host.webview, before.host.webview);
    assert.deepEqual(after.guest.viewport, before.guest.viewport);
    assert.equal(after.guest.full, null);
    assert.equal(after.main.full, before.main.full);
    assert.equal(await web.evaluate((el) => el.getWebContentsId()), guestId);
    assert.deepEqual(errors, []);
    console.log(
      "PASS",
      variant,
      "native fullscreen covers display and Escape restores original window",
    );
  } catch (err) {
    await shot(prefix + "-failure");
    throw err;
  }
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
