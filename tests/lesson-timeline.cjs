const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const online = process.argv.includes("--online");
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    hub = q(".learnHub"),
    web = q(".lecMedia webview"),
    mark = q(".lecCapture textarea"),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }, online) => {
    app.on("web-contents-created", (_, wc) => {
      if (wc.getType() === "webview") wc.setAudioMuted(true);
    });
    if (!online)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest(
          { urls: ["https://*.bilibili.com/*"] },
          (_, cb) => cb({ cancel: true }),
        );
  }, online);
  try {
    await resize(1560, 968);
    await q('.dock [aria-label="学习中心"]').click();
    await hub.getByText("新建课程", { exact: true }).last().click();
    await q(".dialog input").fill("数据结构");
    await q(".dialog .primary").click();
    await hub.getByText("B 站课程", { exact: true }).first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecBlue").click();
    await web.waitFor();
    const guest = () => web.evaluate((el) => el.getWebContentsId()),
      id = await guest();
    if (online) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 32000,
      });
      await web.evaluate((el) =>
        el.executeJavaScript(
          "(()=>{const v=document.querySelector('video');v.muted=true;v.pause();return v.currentTime})()",
        ),
      );
    }
    const verifyTime = async (target) => {
      if (!online) return;
      await p.waitForFunction(
        async (t) => {
          const web = document.querySelector(".lecMedia webview");
          const time = await web?.executeJavaScript(
            "document.querySelector('video')?.currentTime",
          );
          return Number.isFinite(time) && Math.abs(time - t) < 1.5;
        },
        target,
        { timeout: 16000 },
      );
    };
    const marks = [
      ["01:10", "完整二叉树的叶节点有什么特点？"],
      ["02:30", "广度优先遍历使用队列。"],
      ["04:12", "前序遍历顺序"],
      ["06:45", "迭代实现深度优先搜索"],
      ["08:10", "递归的边界条件"],
    ];
    for (const [at, body] of marks) {
      await p.getByLabel("标记时间").fill(at);
      await mark.fill(body);
      await key("Control+Enter");
      await p.waitForFunction(
        () => document.querySelector(".lecCapture textarea").value === "",
      );
    }
    await key("Alt+5");
    await q(".classDivider").first().waitFor();
    const memo = q(".courseNotes textarea.write");
    await memo.click();
    await key("Control+End");
    await p.keyboard.insertText("先验证两个边界例子");
    const original = await memo.inputValue();
    await q(".lecLinks").getByText("01:10", { exact: true }).click();
    await p.waitForTimeout(240);
    await verifyTime(70);
    assert.equal(await q(".classDivider").count(), 2);
    await key("Control+k");
    await q(".search input").fill("广度优先");
    await q(".locationHit").filter({ hasText: "课程时间点" }).first().click();
    await p.waitForTimeout(230);
    await verifyTime(150);
    assert.equal(await q(".classDivider").count(), 2);
    assert.equal(await guest(), id);
    assert.equal(await memo.inputValue(), original);
    await memo.click();
    await key("Alt+4");
    await hub.getByLabel("按课程复习").selectOption("@episode");
    const timeline = q(".lessonRecap");
    await timeline.waitFor();
    const filter = timeline.getByLabel("筛选时间点");
    await filter.fill("二叉树");
    assert.equal(await timeline.locator(".recapMoment").count(), 1);
    await timeline.getByTitle("定位视频 01:10").click();
    await timeline.waitFor();
    await filter.fill("");
    await verifyTime(70);
    await shot(online ? "class-recap-live" : "class-recap");
    await filter.fill("二叉树");
    await timeline.getByText("制卡", { exact: true }).click();
    await q(".dialog input").fill("在最后两层。");
    await q(".dialog .primary").click();
    await q(".reviewPrompt")
      .getByText(/完整二叉树/)
      .waitFor();
    await hub.getByText("显示答案").click();
    await hub.getByTitle("按 2 记住了").click();
    await hub.getByText("今日复习完成").waitFor();
    await timeline.locator(".recapSummary").click();
    await timeline.getByText("自测", { exact: true }).click();
    await q(".reviewPrompt")
      .getByText(/完整二叉树/)
      .waitFor();
    await key("Escape");
    await p.getByTitle("返回练习，保留 Python 变量").click();
    await q(".nbCell").first().waitFor();
    assert.equal(await guest(), id);
    assert.equal(await memo.inputValue(), original);
    assert.equal(await q(".classDivider").count(), 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS 5 markers, Ctrl+K seek, note links, intact triple layout, single-episode recap, card creation, self-test, guest and notes preserved",
    );
  } catch (e) {
    await shot("timeline-error");
    throw e;
  }
});
