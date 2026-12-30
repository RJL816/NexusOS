const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    hub = q(".learnHub"),
    key = (k) => p.keyboard.press(k);
  const title = (t) => p.getByTitle(t, { exact: true }).first();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ session }) =>
    session
      .fromPartition("persist:nexus-browser")
      .webRequest.onBeforeRequest(
        {
          urls: ["https://player.bilibili.com/*", "https://api.bilibili.com/*"],
        },
        (_, cb) => cb({ cancel: true }),
      ),
  );
  try {
    await resize(1450, 910);
    await q('.dock [aria-label="设置"]').click();
    await q(".win.front").getByRole("button", { name: "桌面与外观", exact: true }).click();
    await q('[aria-label="深色窗口"]').click();
    await q(".desktop.dark").waitFor();
    await key("Control+w");
    await q('.dock [aria-label="学习中心"]').click();
    for (const part of [2, 3]) {
      await hub.getByText("B 站课程", { exact: true }).first().click();
      await q(".lecField input").fill(
        "https://www.bilibili.com/video/BV1o4411M71o/?p=" + part + "&t=59",
      );
      assert.equal(await q(".lecFields select").inputValue(), "");
      await q(".lecFields input").fill("计算机组成 · 第 " + part + " 讲");
      await q(".lecJoin .lecBlue").click();
      await q(".lecCapture textarea").fill("第 " + part + " 讲要点");
      await key("Control+Enter");
      await title("制作片段复习卡").click();
      await q(".dialog input").fill("回忆第 " + part + " 讲");
      await q(".dialog .primary").click();
      if (part === 2) await key("Control+w");
    }
    await key("Alt+4");
    await q(".reviewPrompt").getByText("回忆第 3 讲").waitFor();
    assert.equal(await p.getByLabel("按课程复习").inputValue(), "@episode");
    await key("Space");
    await title("按 2 记住了").click();
    await hub.getByText("今日复习完成").waitFor();
    await p.getByLabel("按课程复习").selectOption("");
    await q(".reviewPrompt").getByText("回忆第 2 讲").waitFor();
    await key("Alt+2");
    assert.equal(await q(".win.front").getAttribute("data-app"), "notebook");
    await key("Control+w");
    await key("Control+w");
    await q('.dock [aria-label="学习中心"]').click();
    await hub.locator(".classModes").waitFor();
    await q(".toast").waitFor({ state: "hidden" });
    await p.mouse.move(2, 2);
    await shot("17-dark");
    await key("Alt+2");
    await q(".win.front .noteBody .write").waitFor();
    assert.match(await q(".courseNotes .write").inputValue(), /第 3 讲要点/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS dark mode, two standalone lessons, episode-scoped review, all-courses switch, contextual shortcuts",
    );
  } catch (e) {
    await shot("17-scope-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
