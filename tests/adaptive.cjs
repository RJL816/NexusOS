// Live public lecture with --online. The isolated offline fixture exposes
// several video dimensions without changing the actual layout code.
const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    wait = () => p.waitForTimeout(320);
  const web = q(".lecSurface webview"),
    notes = q(".courseNotes .write"),
    trigger = q(".lecTitle .classLayoutTrigger");
  const id = () => web.evaluate((el) => el.getWebContentsId());
  const photo = (label) => shot("adaptive-" + label + (online ? "-live" : ""));
  const guest = (code) =>
    web.evaluate((el, code) => el.executeJavaScript(code, true), code);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const fixture = require("node:fs").readFileSync(
    require("node:path").join(__dirname, "fixtures", "lecture.html"),
    "utf8",
  );
  await app.evaluate(
    ({ app, session }, { online, fixture }) => {
      app.on("web-contents-created", (_, w) => {
        if (w.getType() === "webview") w.setAudioMuted(true);
      });
      if (!online)
        session
          .fromPartition("persist:nexus-browser")
          .protocol.handle(
            "https",
            (req) =>
              new Response(fixture, {
                headers: { "Content-Type": "text/html" },
              }),
          );
    },
    { online, fixture },
  );
  let guestID;
  async function check(label, triple = true) {
    await wait();
    const ratio = await guest(
      "document.querySelector('video').videoWidth/document.querySelector('video').videoHeight",
    );
    const player = await web.boundingBox();
    const extra = player.height - player.width / ratio;
    assert.ok(
      Math.abs(extra) < 3,
      label +
        " missing or unused height: " +
        JSON.stringify({ player, ratio, extra }),
    );
    assert.equal(await id(), guestID);
    if (triple) {
      const panes = await q(".win[data-class-pane]").evaluateAll((list) =>
        list.map((x) => x.getBoundingClientRect().toJSON()),
      );
      assert.equal(panes.length, 3);
      for (const a of panes)
        for (const b of panes)
          if (a !== b)
            assert.ok(
              a.right <= b.x ||
                b.right <= a.x ||
                a.bottom <= b.y ||
                b.bottom <= a.y,
            );
      assert.equal(await q(".classDivider").count(), 2);
    }
    console.log(
      "PASS",
      label,
      JSON.stringify({ w: player.width, h: player.height, ratio, extra }),
    );
  }
  const menu = async (sel) => {
    await trigger.click();
    await q(".classPopover " + sel).click();
    await wait();
  };
  try {
    await resize(1580, 1000);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecFields input").fill("计算机组成 · 指令执行");
    await q(".lecJoin .lecBlue").click();
    await q(".lecPlayer[data-player-state=ready]").waitFor({ timeout: 35000 });
    guestID = await id();
    if (online)
      await guest("document.querySelector('video').play().then(()=>true)");
    await key("Alt+2");
    await notes.waitFor();
    const mark = q(".lecShelfCapture textarea");
    await mark.fill("指令周期和时钟周期的区别，课后再对照计算。");
    await key("Control+Enter");
    await q(".lecShelfCapture .lecMark").waitFor();
    await check("two-pane capture", false);
    await q(".toast").waitFor({ state: "hidden" });
    await photo("notes");
    await resize(1366, 768);
    await check("two-pane 1366", false);
    await resize(1580, 1000);
    await q(".spaceGrip").press("ArrowLeft");
    await wait();
    assert.equal(await q(".lecShelfCapture").count(), 0);
    await q(".lecMore > button").click();
    await q(".pairFit").click();
    await check("two-pane resume", false);
    await key("Alt+5");
    await q(".classDivider").nth(1).waitFor();
    await check("triple");
    await notes.click();
    await key("Control+End");
    await p.keyboard.insertText(
      "\n\n## 课堂实验\n\n计算平均每条指令的周期数。\n\n~~~python\ncycles = [3, 5, 4]\nprint(sum(cycles) / len(cycles))\n~~~\n",
    );
    await notes.evaluate((e) =>
      e.setSelectionRange(e.value.indexOf("print"), e.value.indexOf("print")),
    );
    await key("Control+Enter");
    await q(".nbCell.current .cm-content:focus").waitFor();
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("4.0", { exact: true }).waitFor();
    await q(".nbRecord").first().click();
    await notes.focus();
    assert.match(await notes.inputValue(), /4\.0/);
    await q(".noteModes").getByText("阅读", { exact: true }).click();
    await q(".noteBody .read").evaluate((el) => (el.scrollTop = 0));
    await q(".toast").waitFor({ state: "hidden" });
    await p.mouse.move(5, 4);
    await wait();
    await photo("study");
    if (online)
      assert.equal(
        await guest("document.querySelector('video').paused"),
        false,
      );
    for (const [w, h] of [
      [1366, 768],
      [860, 610],
      [1580, 1000],
    ]) {
      await resize(w, h);
      await check(w + " adaptive");
      if (w === 860) await photo("compact");
    }
    if (!online) {
      for (const [w, h] of [
        [4, 3],
        [9, 16],
        [21, 9],
        [16, 9],
      ]) {
        await guest("renderSample(" + w + "," + h + ");true");
        await p.waitForTimeout(1650);
        await check(w + ":" + h + " source change");
      }
    }
    await menu(".classSwap");
    await check("swap editors");
    await menu(".classSwap");
    const start = await web.boundingBox();
    await q(".classDivider[data-axis=x]").press("ArrowLeft");
    await wait();
    const smaller = await web.boundingBox();
    assert.ok(smaller.width < start.width - 8);
    assert.equal(smaller.height, start.height);
    await menu(".classAuto");
    await check("restore aspect");
    await trigger.click();
    await q(".classAuto[aria-pressed=true]").waitFor();
    await photo("layout");
    await key("Escape");
    assert.deepEqual(errors, []);
    console.log(
      "PASS timeline, Python, manual adjustment and return to smart layout",
    );
  } catch (e) {
    await photo("failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
