// Go from a live three-pane lesson to a research project and back without
// tearing down the video or the running Python session. Offline by default.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = (name) => q('.dock [aria-label="' + name + '"]').click(),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);

  const online = process.argv.includes("--online"),
    hub = q(".learnHub"),
    web = q(".lecMedia webview"),
    memo = q(".courseNotes textarea.write"),
    editor = q(".nbCell.python .cm-content").first(),
    marker = "上午课后要回看第 2 节的特征归一化",
    panes = q(".win[data-class-pane]:visible"),
    separators = q(".classDivider:visible");
  await app.evaluate(({ app, session }, online) => {
    app.on("web-contents-created", (_, wc) => {
      if (wc.getType() === "webview") wc.setAudioMuted(true);
    });
    if (!online)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
          cb({ cancel: true }),
        );
  }, online);
  const guest = () => web.evaluate((el) => el.getWebContentsId());
  async function geometry() {
    await separators.nth(1).waitFor({ timeout: 5000 });
    assert.equal(await panes.count(), 3);
    await p.waitForFunction(() =>
      [...document.querySelectorAll(".win[data-class-pane]")].every((w) =>
        w.getAnimations().every((a) => a.playState !== "running"),
      ),
    );
    return panes.evaluateAll((windows) =>
      Object.fromEntries(
        windows.map((win) => {
          const { x, y, width, height } = win.getBoundingClientRect();
          return [win.dataset.classPane, [x, y, width, height].map(Math.round)];
        }),
      ),
    );
  }
  async function verify(original, message, session) {
    await memo.waitFor({ timeout: 6000 });
    assert.equal(await memo.inputValue(), message);
    assert.deepEqual(await geometry(), original);
    await q(".nbOut pre").getByText("251", { exact: true }).waitFor();
    if (session !== undefined) assert.equal(await guest(), session);
  }
  async function resumeLesson() {
    const recent = q(".resumeEntry").filter({ hasText: "B 站" });
    await recent.first().waitFor();
    assert.equal(await recent.count(), 1);
    await recent.first().click();
  }
  try {
    await resize(1440, 900);
    await dock("学习中心");
    await hub.getByText("新建课程", { exact: true }).last().click();
    await q(".dialog input").fill("机器学习导论");
    await q(".dialog .primary").click();
    await hub.getByText("B 站课程", { exact: true }).first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecBlue").click();
    await web.waitFor();
    if (online)
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 35000,
      });
    const session = await guest();
    await key("Alt+5");
    await separators.nth(1).waitFor();
    await q(".lecTitle .classLayoutTrigger").click();
    await q('.classPopover [data-preset="right"]').click();
    if (await q(".classPopover").isVisible()) await key("Escape");
    await memo.click();
    await key("Control+End");
    await p.keyboard.insertText("\n" + marker);
    const message = await memo.inputValue();
    await editor.click();
    await p.keyboard.insertText(
      "day_switch_value = 251\nprint(day_switch_value)",
    );
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("251", { exact: true }).waitFor();
    const original = await geometry();
    await dock("科研项目");
    await q(".front .projectNav").waitFor();
    await key("Control+Shift+d");
    assert.equal(await panes.count(), 0);
    await resumeLesson();
    await verify(original, message, session);
    await shot("day-switch-resume-triple" + (online ? "-live" : ""));
    console.log(
      "PASS continue a three-pane classroom from the desktop with the same player, edits and custom split",
    );
    await memo.click();
    await key("Control+w");
    await memo.waitFor({ state: "detached" });
    await key("Control+Shift+t");
    await verify(original, message, session);
    console.log(
      "PASS reopening a closed lesson note restores its place in the original group",
    );
    await editor.click();
    await key("Control+End");
    await p.keyboard.insertText("\nprint(day_switch_value + 1)");
    await key("Control+Enter");
    await q(".nbOut pre").filter({ hasText: "252" }).first().waitFor();
    await p.reload();
    await resumeLesson();
    assert.deepEqual(await geometry(), original);
    assert.equal(await memo.inputValue(), message);
    await q(".nbOut pre").filter({ hasText: "252" }).first().waitFor();
    console.log(
      "PASS saved classroom layout, notes and Python output return after reload",
    );
    assert.deepEqual(errors, []);
  } catch (error) {
    await shot("day-switch-class-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
