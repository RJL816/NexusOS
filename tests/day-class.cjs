// Real editing, code execution, detours and interrupted drafts in an isolated lesson.
// Add --online to follow the public player clock. Its webview always starts muted.
const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
const dark = process.argv.includes("--dark");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (selector) => p.locator(selector),
    key = (key) => p.keyboard.press(key),
    title = (t) => p.getByTitle(t, { exact: true }).first(),
    text = (t) => p.keyboard.insertText(t),
    save = () => key("Control+Enter"),
    capture = () => key("Control+Shift+b"),
    dock = () => q('.dock [aria-label="学习中心"]').click(),
    web = q(".lecMedia webview"),
    stamp = q(".lecCapture input"),
    memo = q(".lecCapture textarea"),
    notebook = q(".nbDesk:visible"),
    code = notebook.locator(".nbCell.python .cm-content"),
    tag = (name) =>
      "day-class-" + name + (online ? "-live" : "") + (dark ? "-dark" : ""),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }, online) => {
    app.on("web-contents-created", (_, w) => {
      if (w.getType() === "webview") w.setAudioMuted(true);
    });
    if (!online)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest(
          { urls: ["https://*.bilibili.com/*"] },
          (_, cb) => cb({ cancel: true }),
        );
  }, online);
  const guest = () => web.evaluate((el) => el.getWebContentsId());
  const clock = async (point) => {
    if (!online) return;
    await p.waitForFunction(
      (t) =>
        document
          .querySelector(".lecMedia webview")
          ?.executeJavaScript(
            "(()=>{const v=document.querySelector('video');return v && !v.seeking && v.readyState>1 && Math.abs(v.currentTime-" +
              t +
              ")<1.5})()",
          ),
      point,
      { timeout: 20000 },
    );
  };
  const fit = async (selector) =>
    assert.deepEqual(
      await q(selector).evaluateAll((nodes) =>
        nodes
          .filter(
            (el) =>
              el.getClientRects().length && el.scrollWidth > el.clientWidth + 1,
          )
          .map((el) => [el.className, el.scrollWidth, el.clientWidth]),
      ),
      [],
    );
  const arrange = async (label) => {
    const btn = notebook.getByTitle(label, { exact: true });
    if (!(await btn.isVisible()))
      await notebook.getByTitle("单元操作", { exact: true }).click();
    await btn.click();
  };
  try {
    await resize(1440, 900);
    if (dark) {
      await q('.dock [aria-label="设置"]').click();
      await q(".win.front")
        .getByRole("button", { name: "桌面与外观", exact: true })
        .click();
      await q('[aria-label="深色窗口"]').click();
      await q(".desktop.dark").waitFor();
      await key("Control+w");
    }
    await dock();
    await q(".learnHub").getByText("新建课程", { exact: true }).last().click();
    await q(".dialog input").fill("计算机系统原理");
    await q(".dialog .primary").click();
    await q(".learnHub").getByText("B 站课程").first().click();
    if (dark) {
      await q(".shelfModes").getByText("指定集数").click();
      await q('.lecCatalog input[type="number"]').fill("12");
    }
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecFields input").fill("第二讲 · 指令执行与时钟周期");
    await q(dark ? ".shelfSubmit" : ".lecJoin .lecBlue").click();
    await web.waitFor();
    const original = await guest();
    if (online) {
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 35000,
      });
      await web.evaluate((el) =>
        el.executeJavaScript(
          "(()=>{const v=document.querySelector('video');v.muted=true;v.pause();v.currentTime=95;return true})()",
        ),
      );
      await clock(95);
    }
    await key("Alt+5");
    await q(".classDivider").first().waitFor();
    await notebook.locator(".nbPython .ok").waitFor();
    await code.first().click();
    await text("cycles = [3, 4, 5]\nprint(sum(cycles))");
    await save();
    await q(".dialog .primary").click();
    await notebook
      .locator(".nbOut pre")
      .getByText("12", { exact: true })
      .waitFor();
    await notebook.getByTitle("插入代码单元", { exact: true }).click();
    await code.nth(1).click();
    await text("print(sum(cycles) // len(cycles))");
    // Selecting a previously executed cell must override the last edited ID.
    await code.first().click();
    const source = await q(".nbCell.current").getAttribute("data-cell-id");
    assert(source);
    const box = await web.boundingBox();
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await title("取消关联第 2 单元").waitFor();
    await stamp.fill("01:10");
    await memo.fill("执行这三条指令共需几个时钟周期？");
    await shot(tag("capture"));
    await fit(".lecTitle,.lecQuickCapture,.lecCapture>div");
    assert.deepEqual(await web.boundingBox(), box);
    await key("Escape");
    await q(".nbCell.current .cm-content:focus").waitFor();
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    assert.match(await memo.inputValue(), /时钟周期/);
    await save();
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(await guest(), original);
    await arrange("下移单元");
    await code.first().click();
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await title("取消关联第 2 单元").click();
    await stamp.fill("02:30");
    await memo.fill("平均每条指令的执行时间");
    await save();
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(await q(".lecLinks .lessonCodeJump").count(), 1);
    await title("定位练习 · 第 3 单元").click();
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(
      await q(".nbCell.current").getAttribute("data-cell-id"),
      source,
    );
    assert.equal(await q(".classDivider").count(), 2);
    await q(".lecLinks").getByText("01:10", { exact: true }).click();
    await clock(70);
    await title("回到刚才 · 01:35").waitFor();
    await q(".lecLinks").getByText("02:30", { exact: true }).click();
    await clock(150);
    await title("回到刚才 · 01:35").click();
    await clock(95);
    await q(".lecResumePoint").waitFor({ state: "hidden" });
    assert.equal(await guest(), original);
    console.log(
      "PASS reversible seeks, non-resizing capture, opt-out, exact cell after move",
    );
    await code.first().click();
    await key("Alt+4");
    const recap = q(".lessonRecap");
    await recap.waitFor();
    assert.equal(await q(".classDivider").count(), 0);
    await recap.getByTitle("定位视频 01:10").click();
    await clock(70);
    await shot(tag("review"));
    await recap.getByTitle("定位练习 · 第 3 单元").click();
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(
      await q(".nbCell.current").getAttribute("data-cell-id"),
      source,
    );
    assert.equal(await q(".classDivider").count(), 2);
    assert.equal(await notebook.locator(".nbOut").count(), 1);
    await code.first().click();
    await save();
    await notebook
      .locator(".nbOut pre")
      .getByText("4", { exact: true })
      .waitFor();
    await key("Alt+4");
    await recap.locator(".recapMoment").first().getByText("制卡").click();
    await q(".dialog input").fill("12 个时钟周期");
    await q(".dialog .primary").click();
    await q(".reviewPrompt").waitFor();
    await q(".studySource .lessonCodeJump").click();
    await q(".nbCell.current .cm-content:focus").waitFor();
    assert.equal(
      await q(".nbCell.current").getAttribute("data-cell-id"),
      source,
    );
    assert.equal(await guest(), original);
    console.log(
      "PASS review and flashcard link to exact cell, live variables retained, no implicit execution",
    );
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await memo.fill("课间回来后，补充这段代码的结果分析");
    await key("Escape");
    await q(".nbCell.current .cm-content:focus").waitFor();
    await title("返回学习中心").click();
    await q(".lessonDraft").click();
    await q(".lecCapture textarea:focus").waitFor();
    assert.match(await memo.inputValue(), /课间回来/);
    await q(".classDivider").first().waitFor();
    assert.equal(await guest(), original);
    await key("Escape");
    await p.reload();
    await dock();
    await q(".lessonDraft").waitFor();
    await q(".lessonBack").getByText("01:35").waitFor();
    await shot(tag("continue"));
    await q(".lessonDraft").click();
    await q(".lecCapture textarea:focus").waitFor();
    assert.match(await memo.inputValue(), /课间回来/);
    await title("取消关联第 3 单元").waitFor();
    await save();
    await q(".classDivider").first().waitFor();
    assert.equal(await q(".lecLinks .lessonCodeJump").count(), 2);
    await resize(860, 620);
    await code.nth(1).click();
    await capture();
    await q(".lecCapture textarea:focus").waitFor();
    await fit(".lecTitle,.lecQuickCapture,.lecCapture>div");
    await shot(tag("compact"));
    await key("Escape");
    await q(".nbCell.current .cm-content:focus").waitFor();
    await arrange("删除单元");
    assert.equal(await q(".lecLinks .lessonCodeJump").count(), 0);
    await arrange("撤销删除");
    assert.equal(await q(".lecLinks .lessonCodeJump").count(), 2);
    const pairBounds = await web.boundingBox();
    await title("查看本节全部 3 个时间点").click();
    await q(".lessonRecap").waitFor();
    assert.equal(await q(".classDivider").count(), 2);
    assert.deepEqual(await web.boundingBox(), pairBounds);
    assert.equal(
      await q(".learnHub").getByLabel("按课程复习").inputValue(),
      "@episode",
    );
    const summary = q(".lessonRecap .recapSummary");
    assert.equal(await summary.getAttribute("aria-expanded"), "true");
    await summary.click();
    assert.equal(await summary.getAttribute("aria-expanded"), "false");
    await title("查看本节全部 3 个时间点").click();
    assert.equal(await summary.getAttribute("aria-expanded"), "true");
    assert.equal(await q(".lessonRecap .lessonCodeJump").count(), 2);
    await fit(".lecTitle,.lessonRecap,.recapMoment,.studySource,.lessonBreaks");
    await shot(tag("narrow-review"));
    await title("返回练习，保留 Python 变量").click();
    await notebook.waitFor();
    assert.equal(await q(".classDivider").count(), 2);
    assert.deepEqual(await web.boundingBox(), pairBounds);
    const projectName = "实验 · 同一组指令在不同调度策略下的执行时间";
    await notebook.locator(".linkBook").click();
    const sheet = q(".shareSheet");
    const projectInput = sheet.getByLabel("新建名称");
    await sheet.getByText("新建课题").waitFor();
    if (!(await projectInput.isVisible()))
      await sheet.getByText("新建课题").click();
    await projectInput.fill(projectName);
    const peers = sheet.locator(".sharePeers input");
    assert.equal(await peers.count(), 2);
    await peers.first().check();
    await peers.last().check();
    await sheet.getByText("关联", { exact: true }).click();
    await title("切换课题 · " + projectName).waitFor();
    for (const [width, height] of [
      [860, 620],
      [1100, 760],
      [1440, 900],
    ]) {
      await resize(width, height);
      await shot(tag("project-" + width));
      await fit(
        ".nbTop,.nbTools,.nbDesk>footer,.lecTitle,.lecLinks,.noteContext",
      );
    }
    assert.deepEqual(errors, []);
    console.log(
      "PASS relaunch draft, original code and return point, compact capture, deletion and undo",
    );
  } catch (err) {
    await shot(tag("failure"));
    throw err;
  }
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
