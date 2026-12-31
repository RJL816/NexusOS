// Real public lecture in an isolated profile. Check the pixels of the saved
// window screenshot as well as the guest itself: a valid DOM rect alone
// cannot detect clipping introduced by the screenshot backend.
const assert = require("node:assert/strict");
const path = require("node:path");
const { displayMetrics } = require("./launch.cjs");
const colors = [
  [255, 0, 0],
  [0, 255, 0],
  [255, 255, 0],
  [0, 255, 255],
];

require("./launch.cjs")(async (p, shot, resize, app) => {
  const scale = process.argv.includes("--native-dpi")
    ? (await app.evaluate(displayMetrics)).scale
    : process.argv.includes("--hidpi")
      ? 1.5
      : 1;
  const prefix = "bounds-" + Math.round(scale * 100) + "-";
  const q = (s) => p.locator(s),
    web = q(".lecMedia webview");
  const guest = (fn, arg) =>
    web.evaluate(
      (el, src) => el.executeJavaScript(src),
      "(" + fn.toString() + ")(" + JSON.stringify(arg) + ")",
    );
  const errors = [];
  p.on("pageerror", (error) => errors.push(error.message));
  await app.evaluate(({ app }) =>
    app.on("web-contents-created", (_, c) => {
      if (c.getType() === "webview") c.setAudioMuted(true);
    }),
  );
  try {
    await resize(1480, 950);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecJoin .lecBlue").click();
    await q('.lecPlayer[data-player-state="ready"]').waitFor({
      timeout: 35000,
    });
    const id = await web.evaluate((w) => w.getWebContentsId());
    await guest(() => {
      const v = document.querySelector("video");
      v.muted = true;
      v.pause();
    });
    await p.keyboard.press("Alt+2");
    await q(".win.front .courseNotes").waitFor();
    await p.mouse.move(2, 2);
    await q(".toast").waitFor({ state: "hidden" });
    await p.waitForTimeout(550);
    await shot(prefix + "clean");
    const send = (events) =>
      app.evaluate(
        ({ webContents }, { events, id }) => {
          const guest = webContents.fromId(id);
          for (const ev of events) guest.sendInputEvent(ev);
        },
        { id, events },
      );
    const measure = async (label) => {
      const viewport = await p.evaluate(() => [
        innerWidth,
        innerHeight,
        devicePixelRatio,
      ]);
      assert.equal(viewport[2], scale);
      const box = await web.boundingBox();
      const dimensions = await guest((colors) => {
        const v = document.querySelector("video"),
          rect = v.getBoundingClientRect();
        for (const [i, channels] of colors.entries()) {
          const marker = document.createElement("div");
          marker.dataset.nexusTest = "corner";
          marker.style.cssText =
            "position:fixed;pointer-events:none;z-index:2147483647;width:24px;height:24px;background:rgb(" +
            channels.join(",") +
            ");" +
            (i % 2 ? "right" : "left") +
            ":10px;" +
            (i > 1 ? "bottom" : "top") +
            ":10px";
          (document.fullscreenElement || document.body).appendChild(marker);
        }
        return {
          w: innerWidth,
          h: innerHeight,
          rect: [rect.left, rect.top, rect.width, rect.height],
          fit: getComputedStyle(v).objectFit,
          source: [v.videoWidth, v.videoHeight],
        };
      }, colors);
      const { w, h, fit, source, rect } = dimensions;
      assert.equal(fit, label === "full" ? "cover" : "contain");
      assert.ok(source.every((n) => n > 0));
      assert.ok(
        rect.every((n, j) => Math.abs(n - [0, 0, w, h][j]) < 1.5),
        JSON.stringify(dimensions),
      );
      assert.ok(Math.abs(box.width / w - box.height / h) < 0.01);
      await shot(prefix + label);
      const result = await app.evaluate(
        async (
          { nativeImage, webContents },
          { path, id, box, w, h, viewport, colors },
        ) => {
          const guest = await webContents.fromId(id).capturePage();
          const window = nativeImage.createFromPath(path);
          function sample(image, host) {
            const { width, height } = image.getSize();
            const pixels = image.toBitmap();
            return colors.map((_, i) => {
              const u = i % 2 ? 1 - 22 / w : 22 / w,
                v = i > 1 ? 1 - 22 / h : 22 / h;
              const x = Math.round(
                width * (host ? (box.x + u * box.width) / viewport[0] : u),
              );
              const y = Math.round(
                height * (host ? (box.y + v * box.height) / viewport[1] : v),
              );
              const k = 4 * (y * width + x);
              return [pixels[k + 2], pixels[k + 1], pixels[k]];
            });
          }
          return {
            guest: sample(guest, false),
            host: sample(window, true),
            size: window.getSize(),
          };
        },
        {
          path: path.resolve(".tests/" + prefix + label + ".png"),
          id,
          box,
          w,
          h,
          viewport,
          colors,
        },
      );
      await guest(() =>
        document
          .querySelectorAll("[data-nexus-test=corner]")
          .forEach((e) => e.remove()),
      );
      for (const mode of ["guest", "host"])
        for (const [i, color] of colors.entries())
          assert.ok(
            color.every((c, j) => Math.abs(result[mode][i][j] - c) < 45),
            JSON.stringify({ label, mode, i, box, dimensions, result }),
          );
      console.log(
        "PASS",
        label,
        Math.round(box.width) + "x" + Math.round(box.height),
        scale,
        "source",
        source.join("x"),
        fit,
        JSON.stringify(result),
      );
    };
    await measure("paired");
    // Stress the same viewport as it would appear in a narrow column or
    // a short top row without modifying the user's saved workspace layout.
    const size = async (width, height) => {
      await web.evaluate(
        (el, [w, h]) => {
          const surface = el.parentElement;
          surface.style.width = w ? w + "px" : "";
          surface.style.flex = h ? "0 0 " + h + "px" : "";
        },
        [width, height],
      );
      await p.waitForTimeout(550);
    };
    await size(326, 655);
    await measure("tall");
    await size(0, 161);
    await measure("wide");
    await size(0, 0);
    await resize(855, 610);
    await measure("compact");
    await send([{ type: "mouseMove", x: 160, y: 110 }]);
    await p.waitForTimeout(500);
    const button = await guest(() => {
      const r = document
        .querySelector(".bpx-player-ctrl-full")
        ?.getBoundingClientRect();
      if (!r || !r.width || !r.height || r.right > innerWidth + 1) return null;
      return {
        x: Math.round(r.x + r.width / 2),
        y: Math.round(r.y + r.height / 2),
      };
    });
    assert.ok(button, "fullscreen control is inside the narrow player");
    await send(
      ["mouseMove", "mouseDown", "mouseUp"].map((type) => ({
        ...button,
        type,
        button: "left",
        clickCount: 1,
      })),
    );
    await q(".lecMedia webview[data-fullscreen]").waitFor({ timeout: 8000 });
    await p.waitForTimeout(1100);
    await measure("full");
    await send([
      { type: "keyDown", keyCode: "Escape" },
      { type: "keyUp", keyCode: "Escape" },
    ]);
    await q(".lecMedia webview[data-fullscreen]").waitFor({
      state: "detached",
    });
    await p.waitForTimeout(1000);
    await measure("restored");
    if (process.argv.includes("--triple")) {
      await resize(1480, 950);
      const trigger = q(".lecTitle .classLayoutTrigger");
      await trigger.click();
      await q('.win[data-class-pane="notebook"]').waitFor();
      await q(".toast").waitFor({ state: "hidden" });
      for (const preset of ["columns", "top", "bottom", "right", "left"]) {
        await trigger.click();
        await q('.classPopover [data-preset="' + preset + '"]').click();
        await p.mouse.move(1, 1);
        await p.waitForTimeout(500);
        await measure("triple-" + preset);
      }
      await resize(855, 610);
      await trigger.click();
      await q('.classPopover [data-preset="top"]').click();
      await p.mouse.move(1, 1);
      await p.waitForTimeout(500);
      await measure("triple-compact");
    }
    assert.equal(await web.evaluate((w) => w.getWebContentsId()), id);
    assert.deepEqual(errors, []);
  } catch (e) {
    await shot(prefix + "failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
