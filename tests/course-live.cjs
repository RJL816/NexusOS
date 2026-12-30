// Public course only. Use a fresh isolated Electron profile, mute all guest media.
const assert = require("node:assert/strict");
const id = "BV1o4411M71o";
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    title = (t) => p.getByTitle(t, { exact: true }).first();
  const web = q(".lecMedia webview");
  const video = async (body) =>
    web.evaluate(
      (v, body) =>
        v.executeJavaScript(
          "(()=>{const v=document.querySelector('video');if(!v)return null;" +
            body +
            "})()",
        ),
      body,
    );
  const wait = async () => {
    await q('.lecPlayer[data-player-state="ready"]').waitFor({
      state: "attached",
      timeout: 32000,
    });
    await p.waitForFunction(
      async () => {
        try {
          return await document
            .querySelector(".lecMedia webview")
            ?.executeJavaScript(
              "document.querySelector('video')?.readyState>=2",
            );
        } catch {
          return false;
        }
      },
      null,
      { timeout: 25000 },
    );
  };
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app }) =>
    app.on("web-contents-created", (_, contents) => {
      if (contents.getType() === "webview") contents.setAudioMuted(true);
    }),
  );
  try {
    await resize(1440, 900);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程").first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/" + id + "/?p=2&t=95",
    );
    await q(".lecFields input").fill("Python 基础入门 · 黑马程序员");
    await q(".shelfSubmit").click();
    await q(".dirEpisode[aria-current=true]").waitFor({ timeout: 21000 });
    assert.match(await q(".dirInfo").innerText(), /370 集/);
    await wait();
    await video("v.muted=true;v.pause();v.currentTime=95;return true");
    assert.equal(await q(".lecTime,.lecBar,.lecProgress").count(), 0);
    await title("更多视频操作").click();
    await q(".lecMenu time").getByText(/01:35/).waitFor();
    await shot("player-more");
    await p.keyboard.press("Escape");
    await q(".lecMenu").waitFor({ state: "hidden" });
    await q(".toast").waitFor({ state: "hidden" });
    const area = await web.boundingBox();
    await p.mouse.move(area.x + area.width * 0.6, area.y + area.height - 40);
    await shot("directory-live");
    await title("隐藏随堂笔记").click();
    await web.evaluate((el) => {
      el.focus();
      for (const type of ["keyDown", "keyUp"])
        el.sendInputEvent({ type, keyCode: "F", modifiers: ["control"] });
    });
    await q(".dirSearch input:focus").waitFor({ timeout: 5000 });
    await p.keyboard.press("Escape");
    console.log("PASS Ctrl+F opens hidden directory from the focused video");
    await p.mouse.move(3, 3);
    await title("切换到 B 站原站播放").click();
    await wait();
    const pos = await video(
      "v.pause();return [Math.floor(v.currentTime),v.duration]",
    );
    assert.ok(
      pos[0] >= 94 && pos[0] < 120 && pos[1] === 506,
      JSON.stringify(pos),
    );
    console.log("PASS original player resume", pos);
    await title("切换到专注播放器").click();
    await wait();
    await q('.dirBottom input[type="checkbox"]').check();
    await video(
      "v.muted=true;v.currentTime=v.duration-.8;return v.play().then(()=>true)",
    );
    await q(".lecPart")
      .getByText("P3", { exact: true })
      .waitFor({ timeout: 18000 });
    await wait();
    const next = await video(
      "const playing=!v.paused;v.pause();return [playing,v.currentTime,v.duration]",
    );
    assert.ok(next[2] > 0 && next[2] !== 506);
    console.log(
      "PASS advanced at end to next lesson, playing/time/duration",
      next,
    );
    assert.match(await q(".dirInfo").innerText(), /已学 1 集/);
    await title("返回视频列表").click();
    await q(".shelfSet")
      .getByText(/继续第 3 集/)
      .waitFor();
    await shot("directory-home");
    assert.deepEqual(errors, []);
  } catch (e) {
    await shot("directory-live-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
