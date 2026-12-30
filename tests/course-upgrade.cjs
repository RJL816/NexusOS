const assert = require("node:assert/strict");
const jszip = require("jszip");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    title = (s) => p.getByTitle(s, { exact: true }).first();
  const tab = (label) => q(".lecTabs").getByText(label).first().click();
  await app.evaluate(({ session }) =>
    session
      .fromPartition("persist:nexus-browser")
      .webRequest.onBeforeRequest(
        { urls: ["https://player.bilibili.com/*"] },
        (d, cb) => cb({ cancel: true }),
      ),
  );
  try {
    await resize(1440, 900);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程").first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=59",
    );
    await q(".lecJoin .lecBlue").click();
    await q(".lecCapture textarea").fill("CPU 的作用");
    await p.keyboard.press("Control+Enter");
    await q(".lecMark time").first().waitFor();
    await q(".lecCapture textarea").fill("另一条未完成的记录");
    await tab("目录");
    await q(".emptyDir button").click();
    await q(".dirInfo")
      .getByText(/370 集/)
      .waitFor({ timeout: 20000 });
    await title("下一集").click();
    await q(".lecPart").getByText("P3").waitFor();
    await title("上一集").click();
    await q(".lecPart").getByText("P2").waitFor();
    await tab("时间点");
    assert.equal(
      await q(".lecCapture textarea").inputValue(),
      "另一条未完成的记录",
    );
    assert.match(await q(".lecMark").innerText(), /CPU/);
    await tab("随堂笔记");
    assert.match(await q(".lecWrite").inputValue(), /00:59.*CPU/);
    await title("返回视频列表").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/list/39665558?sid=534501",
    );
    await q(".shelfSubmit").click();
    await q(".dirInfo").getByText(/21 集/).waitFor({ timeout: 20000 });
    await title("返回视频列表").click();
    // Both public lists include the same introductory GitHub videos. Switch
    // explicitly to a new course to verify scoped progress for identical BVs.
    assert.ok(await q(".lecFields select").inputValue())
    await q(".lecFields select").selectOption("")
    await q(".lecField input").fill("BV1hS4y1S7wL");
    await q(".shelfSubmit").click();
    await q(".dirInfo").getByText(/3 集/).waitFor({ timeout: 20000 });
    const before = new URL(await q(".lecSurface webview").getAttribute("src"));
    await title("下一集").click();
    const after = new URL(await q(".lecSurface webview").getAttribute("src"));
    assert.notEqual(
      before.searchParams.get("bvid"),
      after.searchParams.get("bvid"),
    );
    await title("返回视频列表").click()
    await title("返回学习中心").click()
    await q(".studyResume").getByText(/课程进度 · 0 \/ 3/).first().waitFor()
    await q('.dock [aria-label="设置"]').click();
    await q(".front").getByText("数据与应用").click();
    const data = await app.evaluate(({ session, app }) => {
      const file = app.getPath("userData") + "/course-backup.zip";
      app.courseSave = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(file);
          item.once("done", (_, status) => resolve(status));
        }),
      );
      return file;
    });
    await q(".front").getByText("导出备份", { exact: true }).click();
    assert.equal(await app.evaluate(({ app }) => app.courseSave), "completed");
    const archive = await jszip.loadAsync(
      require("node:fs").readFileSync(data),
    );
    const snapshot = JSON.parse(
      await archive.file("workspace.json").async("string"),
    );
    assert.deepEqual(
      snapshot.cfg.lessonSets
        .map((d) => d.entries.length)
        .sort((a, b) => a - b),
      [3, 21, 370],
    );
    assert.equal(
      snapshot.items.filter((i) => i.type === "notes" && i.lectureId).length,
      1,
    );
    assert.equal(snapshot.items.filter((i) => i.type === "lecture").length, 5);
    assert.equal(snapshot.items.filter((i) => i.course).length, 2);
    console.log(
      "PASS upgraded single retains old notes, timestamps and draft. Play-all URL, cross-BV collection, auto folders and ZIP contain 394 entries, only 5 visited videos and 1 note.",
    );
  } catch (e) {
    await shot("course-upgrade-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
