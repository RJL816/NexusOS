const assert = require("node:assert/strict");
const live = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    title = (t) => p.getByTitle(t, { exact: true }).first(),
    key = (k) => p.keyboard.press(k),
    capture = () => key("Control+Shift+b");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }, live) => {
    app.on("web-contents-created", (_, guest) => {
      if (guest.getType() === "webview") guest.setAudioMuted(true);
    });
    if (!live)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
          cb({ cancel: true }),
        );
  }, live);
  try {
    await resize(1380, 840);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".shelfModes").getByText("指定集数").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecCatalog input[type=number]").fill("370");
    await q(".lecFields input").fill("计算机组成原理");
    await q(".shelfSubmit").click();
    const lecture = q('.win[data-app="lecture"]'),
      web = q(".lecSurface webview"),
      stamp = q(".lecCapture input"),
      field = q(".lecCapture textarea");
    async function checkSplitVideo() {
      const body = await q(".lecWork").boundingBox(),
        player = await web.boundingBox();
      assert.ok(
        Math.abs(body.width - player.width) <= 1 &&
          Math.abs(body.x - player.x) <= 1,
        "The player must occupy the full split width",
      );
      assert.equal(await q(".lecWork aside:not(.lecShelfCapture)").count(), 0);
      const shelf = q(".lecShelfCapture");
      if (await shelf.count()) {
        const box = await shelf.boundingBox();
        assert.ok(
          box.y >= player.y + player.height - 1 &&
            box.y + box.height <= body.y + body.height + 1,
          "The quick note shelf must fit entirely below the player",
        );
        assert.ok(await field.isVisible());
      }
    }
    const tab = (t) => q(".lecTabs").getByText(t).first().click();
    const content = q(".lecWrite"),
      notes = q(".front .write"),
      guest = () => web.evaluate((el) => el.getWebContentsId());
    await q('.dirEpisode[aria-current="true"]').waitFor();
    const session = await guest();
    const original = await lecture.boundingBox();
    if (live) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 25000,
      });
      await web.evaluate((el) =>
        el.executeJavaScript(
          '(()=>{const v=document.querySelector("video");v.muted=true;v.pause();v.currentTime=95;return true})()',
        ),
      );
      await p.waitForFunction(() =>
        document
          .querySelector(".lecSurface webview")
          .executeJavaScript(
            '(()=>{const v=document.querySelector("video");return !v.seeking&&v.readyState>=2&&Math.floor(v.currentTime)===95})()',
          ),
      );
      await web.evaluate((el) => {
        el.focus();
        for (const type of ["keyDown", "keyUp"])
          el.sendInputEvent({
            type,
            keyCode: "B",
            modifiers: ["control", "shift"],
          });
      });
    } else await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await field.fill("总线连接 CPU 和内存");
    assert.equal(await stamp.inputValue(), "01:35");
    await key("Escape");
    await q('.dirEpisode[aria-current="true"]').waitFor();
    await q(".dirSearch input").focus();
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    assert.equal(await field.inputValue(), "总线连接 CPU 和内存");
    await key("Control+Enter");
    await q(".dirEpisode").first().waitFor();
    await tab("随堂笔记");
    assert.match(await content.inputValue(), /01:35.*总线/);
    const text =
      (await content.inputValue()) + "存储器、控制器与运算器\n".repeat(55);
    await content.fill(text);
    await content.evaluate((el) => {
      el.setSelectionRange(61, 66);
      el.scrollTop = 92;
    });
    await tab("目录");
    await tab("随堂笔记");
    await q(".lecWrite:focus").waitFor();
    assert.deepEqual(
      await content.evaluate((el) => [
        el.selectionStart,
        el.selectionEnd,
        el.scrollTop,
      ]),
      [61, 66, 92],
    );
    console.log(
      "PASS quick capture from directory, Escape retains draft, save restores directory, note cursor and scroll round-trip",
    );
    await title("在笔记中打开").click();
    await notes.waitFor();
    await notes.focus();
    assert.equal(await guest(), session);
    const left = await lecture.boundingBox(),
      right = await q('.win[data-app="notes"]').boundingBox();
    assert.ok(left.x + left.width <= right.x);
    await checkSplitVideo();
    if (live) {
      const waitMedia = (expression) =>
        p.waitForFunction(
          (expr) =>
            document
              .querySelector(".lecSurface webview")
              .executeJavaScript(
                '(()=>{const v=document.querySelector("video");return ' +
                  expr +
                  "})()",
              ),
          expression,
        );
      await key("Alt+j");
      await waitMedia(
        "!v.seeking && v.readyState>=2 && Math.abs(v.currentTime-85)<1",
      );
      await key("Alt+l");
      await waitMedia(
        "!v.seeking && v.readyState>=2 && Math.abs(v.currentTime-95)<1",
      );
      await key("Alt+p");
      await waitMedia("!v.paused && v.currentTime>95");
      await key("Alt+p");
      await waitMedia("v.paused");
      assert.equal(await q(".front .write:focus").count(), 1);
      console.log(
        "PASS real media pause, resume, seek from notes without losing editor focus",
      );
    }
    await notes.evaluate((el) => el.setSelectionRange(51, 53));
    await shot(live ? "lesson-pair-live" : "lesson-pair-notes");
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await capture();
    await q(".front .write:focus").waitFor();
    await checkSplitVideo();
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await field.fill("布尔逻辑运算练习");
    await key("Control+Enter");
    await q(".front .write:focus").waitFor();
    assert.ok((await notes.inputValue()).startsWith(text.trimEnd()));
    assert.equal(
      (await notes.inputValue()).split("布尔逻辑运算练习").length,
      2,
    );
    assert.deepEqual(
      await notes.evaluate((el) => [el.selectionStart, el.selectionEnd]),
      [51, 53],
    );
    await title("边看边练 Python").click();
    const code = q(".nbCell.python .cm-content").first();
    await q(".nbPython .ok").waitFor();
    await code.click();
    await p.keyboard.insertText("print(6 * 7)");
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await field.fill("练习草稿");
    await key("Escape");
    await q(".front .nbCell.python .cm-content:focus").waitFor();
    assert.equal(await code.textContent(), "print(6 * 7)");
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("42").waitFor();
    await resize(850, 578);
    if (live) {
      await p.waitForFunction(
        () =>
          document
            .querySelector(".lecSurface webview")
            .executeJavaScript(
              '(()=>{ const box=document.querySelector(".bpx-player-ctrl-full")?.getBoundingClientRect();return !!box && box.width>0 && box.height>0 && box.right<=innerWidth+1; })()',
            ),
        null,
        { timeout: 5000 },
      );
      console.log("PASS native fullscreen control retained in narrow split");
    }
    assert.ok(
      await q(".lecTitle").evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await shot(live ? "lesson-lab-live" : "lesson-lab-small");
    await resize(1380, 840);
    await title("返回看课").click();
    await q(".front .lecWrite").waitFor();
    assert.deepEqual(await lecture.boundingBox(), original);
    assert.equal(await guest(), session);
    await tab("时间点");
    assert.equal(await field.inputValue(), "练习草稿");
    assert.equal(await q(".lecMark").count(), 2);
    await title("边看边练 Python").click();
    await q(".front .nbOut pre").getByText("42").waitFor();
    assert.equal(await guest(), session);
    assert.deepEqual(errors, []);
    console.log(
      "PASS non-overlapping paired windows, notes selection after capture, Python output reuse, original player and layout restored",
      live ? "online" : "offline",
    );
  } catch (e) {
    await shot("lesson-lab-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
