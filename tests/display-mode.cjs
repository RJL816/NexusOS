// Run in an isolated profile. --online checks real Bilibili, including guest
// focus, full screen from a three-pane session and a second entry after Esc.
const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
const original = process.argv.includes("--original");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s);
  // Electron handles these before Chromium dispatches DOM events.
  const key = (keyCode) =>
    app.evaluate(({ BrowserWindow }, keyCode) => {
      const host = BrowserWindow.getAllWindows()[0].webContents;
      for (const type of ["keyDown", "keyUp"])
        host.sendInputEvent({ type, keyCode });
    }, keyCode);
  const pause = () => p.waitForTimeout(650);
  const dock = q(".dock");
  const green = q(".win.front .lights button:last-child");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const host = async () =>
    app.evaluate(({ BrowserWindow, screen }) => {
      const win = BrowserWindow.getAllWindows()[0];
      return {
        full: win.isFullScreen(),
        bounds: win.getBounds(),
        display: screen.getDisplayMatching(win.getBounds()).bounds,
      };
    });
  const shell = async () => {
    await key("F11");
    await q(".desktop[data-shell-full]").waitFor({ timeout: 4000 });
    await pause();
    const { full, bounds, display } = await host();
    assert.equal(full, true);
    assert.deepEqual(bounds, display);
    assert.ok(
      (await dock.boundingBox()).y >= display.height,
      "Dock should be offscreen",
    );
    return display;
  };
  const leaveShell = async () => {
    await key("F11");
    await q(".desktop[data-shell-full]").waitFor({
      state: "detached",
      timeout: 4000,
    });
    await pause();
    assert.equal((await host()).full, false);
  };
  const checkApplication = async (id) => {
    await q('.desktop[data-app-full="' + id + '"]').waitFor();
    await pause();
    const { full, bounds, display } = await host();
    assert.ok(full);
    assert.deepEqual(bounds, display);
    assert.deepEqual(await q(".win.front").boundingBox(), {
      x: 0,
      y: 0,
      width: display.width,
      height: display.height,
    });
    assert.equal(await dock.isVisible(), false);
    assert.equal(await q(".desktop>header").isVisible(), false);
    assert.equal(await q("webview[data-fullscreen]").count(), 0);
    assert.equal(await green.getAttribute("aria-label"), "退出全屏");
    await p.mouse.move(display.width / 2, display.height - 1);
    await pause();
    assert.equal(await dock.isVisible(), false);
  };
  try {
    await resize(1330, 865);
    const start = await host();
    await q('.dock [aria-label="学习中心"]').click();
    const hub = q(".win.front[data-app=notebook]");
    await pause();
    const initial = await hub.boundingBox();
    await green.click();
    await checkApplication("notebook");
    await shot("green-hub");
    await green.click();
    await pause();
    assert.deepEqual((await host()).bounds, start.bounds);
    assert.deepEqual(await hub.boundingBox(), initial);
    await green.click();
    await checkApplication("notebook");
    await p.keyboard.press("Escape");
    await pause();
    assert.deepEqual((await host()).bounds, start.bounds);
    assert.deepEqual(await hub.boundingBox(), initial);
    console.log(
      "PASS green app fullscreen, hidden bars, green & Escape restore",
    );
    await green.click({ modifiers: ["Alt"] });
    const before = await hub.boundingBox();
    const { width, height } = await shell();
    const area = await hub.boundingBox();
    assert.equal(area.y + area.height, height);
    await shot("full-hub");
    await p.mouse.move(width / 2, height - 1);
    await pause();
    const over = await dock.boundingBox();
    assert.ok(over.y < height - 10);
    await p.mouse.move(width / 2, over.y + 22);
    await pause();
    assert.ok((await dock.boundingBox()).y < height - 10);
    await p.mouse.move(width / 2, height / 2);
    await pause();
    assert.ok((await dock.boundingBox()).y >= height);
    await leaveShell();
    assert.deepEqual((await host()).bounds, start.bounds);
    assert.deepEqual(await hub.boundingBox(), before);
    console.log(
      "PASS shell F11 matches display, maximized window reaches bottom, dock reveals and hides, F11 restores bounds",
    );
    if (!online) {
      const project = q('.dock [aria-label="科研项目"]');
      await project.click();
      await green.click();
      await checkApplication("research");
      await shot("green-research");
      await q('.front .lights [aria-label="最小化"]').click();
      await pause();
      assert.deepEqual((await host()).bounds, start.bounds);
      assert.ok(await dock.isVisible());
      await project.click();
      await green.click();
      await checkApplication("research");
      await key("F11");
      await pause();
      assert.deepEqual((await host()).bounds, start.bounds);
      await green.click();
      await checkApplication("research");
      await q('.front .lights [aria-label="关闭"]').click();
      await pause();
      assert.deepEqual((await host()).bounds, start.bounds);
      assert.ok(await dock.isVisible());
      console.log(
        "PASS research app fullscreen, minimize, F11 exit, close restore native bounds",
      );
      return;
    }
    await green.click({ modifiers: ["Alt"] });
    await app.evaluate(({ app }) => {
      app.on("web-contents-created", (_, g) => {
        if (g.getType() === "webview") g.setAudioMuted(true);
      });
    });
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecJoin .lecBlue").click();
    if (original) await q(".siteToggle").click();
    await q('.lecPlayer[data-player-state="ready"]').waitFor({
      timeout: 35000,
    });
    const web = q(".lecSurface webview");
    const run = (s) =>
      web.evaluate((el, s) => el.executeJavaScript(s, true), s);
    const guestId = await web.evaluate((el) => el.getWebContentsId());
    const guestKey = (keyCode, modifiers = []) =>
      app.evaluate(
        ({ webContents }, { guestId, keyCode, modifiers }) => {
          const guest = webContents.fromId(guestId);
          for (const type of ["keyDown", "keyUp"])
            guest.sendInputEvent({ type, keyCode, modifiers });
        },
        { guestId, keyCode, modifiers },
      );
    const fit = async () =>
      run('getComputedStyle(document.querySelector("video")).objectFit');
    const waitFull = async (mode = "cover") => {
      await q("webview[data-fullscreen]").waitFor({ timeout: 5000 });
      await pause();
      const { display, bounds } = await host();
      assert.deepEqual(bounds, display);
      assert.deepEqual(await web.boundingBox(), {
        x: 0,
        y: 0,
        width: display.width,
        height: display.height,
      });
      assert.equal(await dock.isVisible(), false);
      assert.equal(await fit(), mode);
    };
    const leaveFull = async (key = "Escape") => {
      await guestKey(key);
      await q("webview[data-fullscreen]").waitFor({
        state: "detached",
        timeout: 4000,
      });
      await pause();
      assert.deepEqual((await host()).bounds, start.bounds);
      assert.equal(await web.evaluate((el) => el.getWebContentsId()), guestId);
      assert.equal(await dock.isVisible(), true);
    };
    await run("document.querySelector('video').play().then(()=>true)");
    await key("F11");
    await waitFull();
    await guestKey("V", ["alt"]);
    await pause();
    assert.equal(await fit(), "contain");
    await leaveFull();
    await guestKey("F11");
    await waitFull("contain");
    await guestKey("V", ["alt"]);
    await pause();
    assert.equal(await fit(), "cover");
    await leaveFull("F11");
    console.log(
      "PASS F11, Alt+V reversible aspect preference, guest F11 and Escape",
    );
    await q(".classLayoutTrigger").click();
    await q(".classDivider").nth(1).waitFor();
    await pause();
    const three = await web.boundingBox();
    await q(".win[data-app=lecture] .lights button:last-child").click();
    await checkApplication("lecture");
    await shot("green-lecture");
    await guestKey("Escape");
    await pause();
    assert.deepEqual(await web.boundingBox(), three);
    await q(".lecTitle [title='更多视频操作']").click();
    await q('.lecMenu button[aria-keyshortcuts="F11"]').click();
    await waitFull();
    await p.mouse.move(1, 1);
    await p.waitForTimeout(3700);
    await shot("full-lecture-" + (original ? "original" : "embed"));
    await leaveFull();
    assert.deepEqual(await web.boundingBox(), three);
    assert.equal(await q(".arrangePanel").count(), 0);
    await q(".lecTitle [title='更多视频操作']").click();
    await q('.lecMenu button[aria-keyshortcuts="F11"]').click();
    await waitFull();
    await leaveFull();
    assert.deepEqual(await web.boundingBox(), three);
    await q(".courseNotes .write").click();
    const desk = await shell();
    const bottom = await q("[data-class-pane]").evaluateAll((els) =>
      Math.max(...els.map((el) => el.getBoundingClientRect().bottom)),
    );
    assert.ok(desk.height - bottom <= 4);
    await shot("full-three");
    await q(".win[data-app=lecture] .lights button:last-child").click();
    await checkApplication("lecture");
    await green.click();
    await pause();
    assert.equal((await host()).full, true);
    await q(".lecTitle [title='更多视频操作']").click();
    await q('.lecMenu button[aria-keyshortcuts="F11"]').click();
    await waitFull();
    await guestKey("Escape");
    await q("webview[data-fullscreen]").waitFor({
      state: "detached",
      timeout: 4000,
    });
    await pause();
    assert.equal((await host()).full, true);
    assert.ok((await dock.boundingBox()).y >= desk.height);
    await leaveShell();
    assert.deepEqual(await web.boundingBox(), three);
    assert.deepEqual(errors, []);
    console.log(
      "PASS green and menu from three-pane class, original guest and pane geometry restored; F11 from notes expands whole class",
    );
  } catch (e) {
    await shot("display-mode-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
