// Explicit live smoke test. Playwright sends mouse events to the host window.
// No video.play(), pause(), time assignment or synthetic DOM events are used.
const assert = require("node:assert/strict");
const packaged = process.argv.includes("--packaged");
require("./launch.cjs")(async (p, _shot, resize, app) => {
  await app.evaluate(({ app }) => {
    app.on("web-contents-created", (_e, wc) => {
      if (wc.getType() === "webview") wc.setAudioMuted(true);
    });
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await resize(1440, 900);
  await p.locator('.dock [aria-label="学习中心"]').click();
  await p.locator(".learnHub").getByText("B 站课程").first().click();
  await p
    .locator(".lecField input")
    .fill("https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95");
  await p.locator(".lecJoin .lecBlue").click();
  const web = p.locator(".lecSurface webview");
  await web.waitFor();
  const guest = async (fn, ...args) =>
    web.evaluate(
      (el, src) => el.executeJavaScript(src),
      "(" + fn.toString() + ")(..." + JSON.stringify(args) + ")",
    );
  const sample = () =>
    guest(() => {
      if (location.origin !== "https://player.bilibili.com") return null;
      const v = document.querySelector("video");
      if (!v) return null;
      const r = v.getBoundingClientRect(),
        x = r.left + r.width / 2,
        y = r.top + r.height / 2;
      return {
        paused: v.paused,
        time: v.currentTime,
        duration: v.duration,
        ready: v.readyState,
        bare: document.elementFromPoint(x, y) === v,
        x: x / innerWidth,
        y: y / innerHeight,
      };
    });
  async function wait(label, accept, timeout = 8500) {
    const deadline = Date.now() + timeout;
    let state;
    do {
      try {
        state = await sample();
      } catch {
        state = null;
      }
      if (state && accept(state)) return state;
      await p.waitForTimeout(120);
    } while (Date.now() < deadline);
    throw Error(
      label + " timed out, last public player state " + JSON.stringify(state),
    );
  }
  async function click({ x, y }, double = false) {
    const r = await web.boundingBox();
    const point = [
      Math.round(r.x + r.width * x),
      Math.round(r.y + r.height * y),
    ];
    if (double) await p.mouse.dblclick(...point, { delay: 50 });
    else await p.mouse.click(...point);
  }
  const playable = (s) => s.ready >= 2 && s.duration > 0 && s.bare;
  const initial = await wait(
    "public video with unobscured center",
    playable,
    35000,
  );
  assert.ok(initial.paused, "the focus player should wait for a click");
  // Observe only trusted clicks delivered to the player process.
  await guest(() => {
    const events = [];
    window.__nexusClickTestEvents = events;
    for (const name of ["play", "pause", "click", "dblclick"]) {
      window.addEventListener(
        name,
        (e) => {
          if (!e.isTrusted) return;
          const v = document.querySelector("video");
          if (e.target === v) events.push(name);
          else if (e.target.closest?.(".bpx-player-progress-area"))
            events.push("timeline:" + name);
          else if (e.target.closest?.(".bpx-player-ctrl-play"))
            events.push("button:" + name);
        },
        true,
      );
    }
    return true;
  });
  const events = () => guest(() => window.__nexusClickTestEvents.splice(0));
  const playingAfter = (s) => (v) =>
    !v.paused && v.time >= s.time + 0.55 && v.bare;
  const paused = (s) => s.paused && playable(s);
  await click(initial);
  const first = await wait(
    "first center click starts playback",
    playingAfter(initial),
  );
  await click(first);
  const held = await wait("second center click pauses", paused);
  await p.waitForTimeout(620);
  const stable = await sample();
  assert.ok(
    stable.paused && Math.abs(stable.time - held.time) < 0.12,
    "paused clock moved",
  );
  await click(stable);
  const resumed = await wait(
    "third center click resumes and clock advances",
    playingAfter(stable),
  );
  await click(resumed);
  await wait("fourth center click pauses", paused);
  await p.waitForTimeout(500);
  const trace = await events();
  assert.equal(trace.filter((t) => t === "click").length, 4);
  assert.deepEqual(
    trace.filter((t) => t === "play" || t === "pause"),
    ["play", "pause", "play", "pause"],
  );
  console.log(
    "PASS trusted center clicks at",
    [initial, first, stable, resumed].map((s) => s.time.toFixed(2)),
    trace,
  );
  // Only click if the native site control is visible and owns the hit target.
  async function control(selector, ratio) {
    const r = await web.boundingBox();
    await p.mouse.move(r.x + r.width * 0.34, r.y + r.height - 28, {
      steps: 10,
    });
    await p.waitForTimeout(400);
    return guest(
      (selector, ratio) => {
        const el = document.querySelector(selector);
        if (!el) return null;
        const r = el.getBoundingClientRect(),
          x = r.left + r.width * ratio,
          y = r.top + r.height * 0.5;
        if (
          !r.width ||
          !r.height ||
          !el.contains(document.elementFromPoint(x, y))
        )
          return null;
        return { x: x / innerWidth, y: y / innerHeight };
      },
      selector,
      ratio,
    );
  }
  const rail = await control(".bpx-player-progress-area", 0.12);
  if (rail) {
    const before = await sample();
    await click(rail);
    await wait(
      "native timeline seek",
      (s) => Math.abs(s.time - before.time) > 4 && s.ready >= 2,
    );
    await p.waitForTimeout(650);
    const log = await events();
    // The official player can resume itself after a seek. The click must land
    // on the timeline only, and must not invoke a second playback toggle.
    assert.ok(
      log.includes("timeline:click") && !log.includes("click"),
      JSON.stringify(log),
    );
    const after = await sample();
    assert.deepEqual(
      log.filter((t) => t === "play" || t === "pause"),
      after.paused ? [] : ["play"],
    );
    if (!after.paused) {
      await click(await wait("video after seek", playable));
      await wait("pause after native seek", paused);
      await p.waitForTimeout(450);
      await events();
    }
    console.log("PASS native timeline seek, no duplicate toggle", log);
  } else console.log("SKIP native timeline not visible");
  const play = await control(".bpx-player-ctrl-play", 0.5);
  if (play) {
    const before = await sample();
    await click(play);
    await wait("native play button", playingAfter(before));
    const stop = await control(".bpx-player-ctrl-play", 0.5);
    assert.ok(stop);
    await click(stop);
    await wait("native pause button", paused);
    await p.waitForTimeout(620);
    const log = await events();
    assert.equal(log.filter((t) => t === "button:click").length, 2);
    assert.deepEqual(
      log.filter((t) => t === "play" || t === "pause"),
      ["play", "pause"],
    );
    console.log("PASS native controls toggle exactly once");
  } else console.log("SKIP native play control not visible");
  const last = await wait("bare video before double click", paused);
  await click(last, true);
  await p.waitForTimeout(940);
  const double = await events();
  assert.ok(double.includes("dblclick"), JSON.stringify(double));
  assert.ok(
    !double.includes("play") && (await sample()).paused,
    "double click started playback",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS double click does not trigger playback",
    packaged ? "packaged" : "development",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
