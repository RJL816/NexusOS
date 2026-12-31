const assert = require("node:assert/strict");
// With --full-day, keep one process and one project through the evening.
const fullDay = process.argv.includes("--full-day");
const live = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const front = q(".win.front"),
    web = q(".lecMedia webview"),
    share = q(".shareSheet"),
    book = q(".nbDesk"),
    notes = q(".win[data-app=notes]");
  const code = book.locator(".nbCell.python .cm-content").first();
  const project = "调度策略与执行时间",
    name = "第二讲 · 指令执行与时钟周期";
  const openProject = () => q("header .backToProject").click();
  const go = async (mode) => {
    await key("Control+Shift+l");
    await share.locator("[data-action=" + mode + "]").click();
  };
  const submit = async () => {
    await share.locator(".shareFoot input").check();
    await share.locator("button[type=submit]").click();
    await share.waitFor({ state: "hidden" });
  };
  const screen = (name) =>
    shot((fullDay ? "day-long-" : "day-route-") + name + (live ? "-live" : ""));
  const verifyGuest = async (original) =>
    assert.equal(await web.evaluate((el) => el.getWebContentsId()), original);
  await app.evaluate(({ app, session }, live) => {
    app.on("web-contents-created", (_, w) => {
      if (w.getType() === "webview") w.setAudioMuted(true);
    });
    if (!live)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
          cb({ cancel: true }),
        );
  }, live);
  try {
    await resize(1440, 900);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程").first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecFields input").fill(name);
    await q(".lecJoin .lecBlue").click();
    await web.waitFor();
    if (live)
      await q('.lecPlayer[data-player-state="ready"]').waitFor({
        timeout: 40000,
      });
    const original = await web.evaluate((el) => el.getWebContentsId());
    if (live) {
      await app.evaluate(({ webContents }, id) => {
        const guest = webContents.fromId(id);
        for (const type of ["keyDown", "keyUp"])
          guest.sendInputEvent({
            type,
            keyCode: "L",
            modifiers: ["control", "shift"],
          });
      }, original);
      await share.waitFor();
      assert.match(
        await share.locator(".sharePreview b").innerText(),
        /指令执行与时钟周期/,
      );
      await key("Escape");
      await share.waitFor({ state: "hidden" });
    }
    await key("Alt+5");
    await q(".classDivider").first().waitFor();
    await book.locator(".nbPython .ok").waitFor();
    await code.click();
    await key("Control+a");
    await p.keyboard.insertText(
      "cycles = [32, 48, 64]\nprint(sum(cycles) / len(cycles))",
    );
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await book
      .locator(".nbOut pre")
      .filter({ hasText: "48.0" })
      .first()
      .waitFor();
    const cell = await book
      .locator(".nbCell.current")
      .getAttribute("data-cell-id");
    const note = "实验记录 · 核对每条指令所需的平均周期";
    await notes.locator("textarea.write").click();
    await notes.locator("textarea.write").fill(note);
    await key("Control+End");
    await go("research");
    assert.match(
      await share.locator(".sharePreview b").innerText(),
      /随堂笔记/,
    );
    if (!(await share.getByLabel("新建名称").isVisible()))
      await share.getByText("新建课题").click();
    await share.getByLabel("新建名称").fill(project);
    const peers = share.locator(".sharePeers input");
    assert.equal(await peers.count(), 2);
    await peers.first().check();
    await peers.last().check();
    await screen("share");
    await submit();
    const files = front.locator(".prFiles"),
      rows = files.locator(".prLinkedRow"),
      notebooks = rows.filter({ hasText: "练习" });
    await files.waitFor();
    assert.equal(await rows.count(), 3);
    await files.locator(".fileLookup input").fill("练习");
    assert.equal(await rows.count(), 1);
    await files.locator(".fileLookup input").fill("");
    assert.equal(await rows.count(), 3);
    await notebooks.getByTitle("取消关联").click();
    assert.equal(await rows.count(), 2);
    await files.locator(".unlinkHint button").click();
    assert.equal(await rows.count(), 3);
    await screen("resources");
    await notebooks.locator(".attachmentOpen").click();
    await front.locator(".nbDesk").waitFor();
    assert.equal(
      await book.locator(".nbCell.current").getAttribute("data-cell-id"),
      cell,
    );
    await code.click();
    await key("Control+Enter");
    await book.locator(".nbCell.running").waitFor({ state: "detached" });
    await book.getByTitle("将当前单元的结果记入项目").click();
    const metric = book.locator(".metricEntry");
    assert.equal(await metric.locator("strong").innerText(), project);
    await metric.getByLabel("实验方法").fill("课堂基线");
    await metric.getByLabel("实验条件").fill("等权采样");
    await metric.getByText("保存并对比").click();
    await front
      .locator(".study table")
      .getByText("课堂基线", { exact: true })
      .waitFor();
    if (fullDay) {
      await front.locator(".projectMetric input").fill("平均时钟周期");
      await front.locator(".projectMetric select").first().selectOption("min");
    }
    await verifyGuest(original);
    console.log(
      "PASS link the whole lesson from its note, filter, undo unlink, return to a live notebook and record a real result in the chosen project",
    );
    await front.locator('.projectNav [aria-label="项目资料"]').click();
    await notebooks.locator(".attachmentOpen").click();
    await openProject();
    await files.waitFor();
    await notebooks.locator(".attachmentOpen").click();
    await code.click();
    await go("tasks");
    await share.getByLabel("待办内容").fill("复现实验基线");
    await submit();
    const todo = front.locator(".todo").filter({ hasText: "复现实验基线" });
    assert.match(await todo.locator(".sourceTask").innerText(), /单元/);
    await todo.locator(".sourceTask").click();
    await front.locator(".nbDesk").waitFor();
    assert.equal(
      await book.locator(".nbCell.current").getAttribute("data-cell-id"),
      cell,
    );
    await openProject();
    await files.waitFor();
    await rows
      .filter({ hasText: "随堂笔记" })
      .locator(".attachmentOpen")
      .click();
    const body = front.locator("textarea.write");
    assert.equal(await body.inputValue(), note);
    assert.equal(await body.evaluate((el) => el.selectionStart), note.length);
    await verifyGuest(original);
    console.log(
      "PASS schedule a Python cell and jump back from the calendar to that exact cell, the originating project section and lesson note without remounting video",
    );
    if (fullDay) {
      await require("./course-evening.cjs")({
        p,
        shot,
        resize,
        project,
        cell,
        note,
        original,
        verifyGuest,
        errors,
      });
      return;
    }
    await resize(860, 620);
    assert.ok(
      await q("header").evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await screen("compact");
    await p.reload();
    await q(".dock").waitFor();
    await q('.dock [aria-label="科研项目"]').click();
    await front.locator('.projectNav [aria-label="项目资料"]').click();
    await files.waitFor();
    assert.equal(await rows.count(), 3);
    await notebooks.locator(".attachmentOpen").click();
    await book
      .locator(".nbOut pre")
      .filter({ hasText: "48.0" })
      .first()
      .waitFor();
    assert.equal(await q("header .pythonStatus").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS links, recorded output and the project survive reload; no Python is executed at startup",
    );
  } catch (e) {
    await screen("failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
