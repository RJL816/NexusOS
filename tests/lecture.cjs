const assert = require("node:assert/strict");
const example =
  "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=10&share_source=test";
const online = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k);
  const title = (t) => p.getByTitle(t, { exact: true }).first();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  const dock = (s) => q('.dock [aria-label="' + s + '"]').click();
  await app.evaluate(({ app }) =>
    app.on("web-contents-created", (_, guest) => {
      if (guest.getType() === "webview") guest.setAudioMuted(true);
    }),
  );
  try {
    await resize(1440, 900);
    await dock("学习中心");
    await p.getByText("新建课程", { exact: true }).last().click();
    await q(".dialog input").fill("Python 视频课");
    await q(".dialog .primary").click();
    await shot("study-v14");
    await q(".learnHub").getByText("B 站课程").first().click();
    await q(".lecField input").fill("https://example.org/video/BV1o4411M71o");
    await q(".lecBlue").click();
    await q(".lecWarn").waitFor();
    await q(".lecField input").fill("【零基础课程】 " + example);
    await q(".shelfStatus").getByText(/P2/).waitFor();
    assert.ok(await q(".lecFields select").inputValue());
    await shot("lecture-entry");
    if (!online) {
      await app.evaluate(({ session }) =>
        session
          .fromPartition("persist:nexus-browser")
          .webRequest.onBeforeRequest(
            { urls: ["https://player.bilibili.com/*"] },
            (d, cb) => cb({ cancel: true }),
          ),
      );
    }
    await q(".lecBlue").click();
    const web = q(".lecSurface webview");
    const url = new URL(await web.getAttribute("src"));
    assert.equal(url.origin, "https://player.bilibili.com");
    assert.equal(url.searchParams.get("t"), "10");
    assert.equal(url.searchParams.get("p"), "2");
    assert.equal(url.searchParams.has("share_source"), false);
    if (online) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 27000,
      });
      const initial = await web.evaluate((el) =>
        el.executeJavaScript(
          '(()=>{const v=document.querySelector("video");return [v.readyState,v.seeking,v.currentTime]})()',
        ),
      );
      console.log("Initial frame, seeking, shared timestamp", initial);
      assert.ok(
        initial[0] >= 2 && !initial[1] && initial[2] >= 9,
        JSON.stringify(initial),
      );
      await web.evaluate((el) =>
        el.executeJavaScript(
          '(()=>{const v=document.querySelector("video");v.muted=true;v.currentTime=37;return v.play().then(()=>true)})()',
        ),
      );
      await p.waitForTimeout(2600);
      const paused = await web.evaluate((el) =>
        el.executeJavaScript(
          '(()=>{const v=document.querySelector("video");v.pause();return [v.currentTime,v.duration,v.paused]})()',
        ),
      );
      console.log("Bilibili playback", paused);
      assert.ok(paused[0] > 37 && paused[1] > 100);
    } else {
      await p.getByLabel("标记时间").fill("00:39");
    }
    await q(".lecCapture textarea").fill("CPU 如何执行指令？");
    await key("Control+Enter");
    await q(".lecMark").first().waitFor();
    const mark = await q(".lecMark time").first().innerText();
    assert.match(mark, /00:(3[7-9]|4\d)/);
    await p.getByLabel("标记时间").fill("01:35");
    await q(".lecCapture textarea").fill("内存与硬盘的区别");
    await q(".lecCapture .lecBlue").click();
    await q(".lecMark").nth(1).locator("time").click();
    await p.waitForFunction(
      () => document.querySelector(".lecCapture input")?.value === "01:35",
    );
    assert.equal(await q(".lecTime,.lecBar,.lecProgress").count(), 0);
    await title("更多视频操作").click();
    await q(".lecMenu time").getByText(/01:35/).waitFor();
    await p.keyboard.press("Escape");
    await q(".lecMenu").waitFor({ state: "hidden" });
    if (online) {
      await p.waitForTimeout(1400);
      assert.equal(
        await web.evaluate((el) =>
          el.executeJavaScript(
            'Math.floor(document.querySelector("video").currentTime)',
          ),
        ),
        95,
      );
    }
    await p.mouse.move(1, 1);
    await shot(online ? "lecture-live" : "lecture-offline");
    await title("制作片段复习卡").click();
    await q(".dialog input").fill("CPU 取出指令、解码，再执行指令。");
    await q(".dialog .primary").click();
    await title("在笔记中打开").click();
    assert.match(await q(".front .write").inputValue(), /内存与硬盘/);
    await q(".lecLinks").getByText(mark, { exact: true }).click();
    await p.waitForFunction(
      (value) => document.querySelector(".lecCapture input")?.value === value,
      mark,
    );
    await q(".front[data-app=notes] .lecLinks")
      .getByText("继续看课", { exact: true })
      .click();
    await q(".front[data-app=lecture] .lecTabs").getByText("随堂笔记").click();
    assert.match(await q(".lecWrite").inputValue(), /CPU/);
    await key("Control+w");
    await key("Control+w");
    await p.reload();
    await dock("学习中心");
    await q(".learnHub")
      .getByText("Python 视频课", { exact: true })
      .first()
      .click();
    await shot("lecture-course");
    await title("仅复习这门课程").click();
    await q(".studyFlash").getByText("CPU 如何执行指令？").waitFor();
    await q(".studyFlash").getByText("显示答案").click();
    await q(".learnAnswer").getByText(/解码/).waitFor();
    await shot("lecture-review");
    await title("回看视频 " + mark).click();
    assert.equal(
      new URL(await web.getAttribute("src")).searchParams.get("t"),
      String(Number(mark.slice(3))),
    );
    await key("Control+w");
    await key("Control+k");
    await q(".search input").fill("BV1o4411M71o");
    await p.getByText("添加到 B 站课程", { exact: true }).first().waitFor();
    await key("Escape");
    await dock("笔记");
    await q(".lecLinks").getByText("01:35", { exact: true }).click();
    assert.equal(
      new URL(await web.getAttribute("src")).searchParams.get("t"),
      "95",
    );
    await title("边看边练 Python").click();
    await q(".nbPython .ok").waitFor();
    await q(".nbCell.python .cm-content").first().click();
    await p.keyboard.insertText(
      'seconds = 60 * 1 + 35\nprint("回到第", seconds, "秒")\nprint(6 * 7)',
    );
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText(/42/).waitFor();
    if (online)
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        state: "attached",
        timeout: 25000,
      });
    await shot(online ? "lecture-practice" : "lecture-code-offline");
    await resize(860, 610);
    await title("显示随堂笔记").click();
    await p.getByLabel("标记时间").fill("01:40");
    await q(".lecCapture textarea").fill("练习已完成，明天复现一遍");
    await title("返回视频列表").click();
    await q(".lecRecent").first().click();
    assert.equal(
      await q(".lecCapture textarea").inputValue(),
      "练习已完成，明天复现一遍",
    );
    assert.equal(await p.getByLabel("标记时间").inputValue(), "01:40");
    await q(".lecCapture .lecBlue").click();
    await q(".lecMark").nth(2).waitFor();
    if (online) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        state: "attached",
        timeout: 25000,
      });
      await p.waitForFunction(
        async () => {
          const web = document.querySelector(".lecSurface webview");
          return web?.executeJavaScript(
            '(()=>{const v=document.querySelector("video");return v?.readyState>=2 && v.videoWidth>0})()',
          );
        },
        null,
        { timeout: 18000 },
      );
      await p.waitForTimeout(700);
    }
    await shot(online ? "lecture-small" : "lecture-small-offline");
    assert.equal(
      await q(".lecWork").evaluate(
        (el) =>
          el.scrollTop === 0 &&
          el.scrollHeight <= el.clientHeight + 1 &&
          el.querySelector(".lecCapture .lecBlue").getBoundingClientRect()
            .bottom <= el.getBoundingClientRect().bottom,
      ),
      true,
    );
    await title("在笔记中打开").click();
    assert.match(await q(".front .write").inputValue(), /复现一遍/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS Bilibili",
      online ? "live" : "offline",
      "course, markers, paired notes, search, reload",
    );
  } catch (e) {
    await shot("lecture-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
