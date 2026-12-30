// Exercise per-course resume via real UI. --online additionally verifies
// that opening the public video starts at the last paused timestamp.
const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    title = (t) => p.getByTitle(t, { exact: true }).first();
  const dock = () => q('.dock [aria-label="学习中心"]').click(),
    hub = q(".learnHub");
  const A = "计算机组成",
    B = "Python 方法";
  const note = q(".courseNotes textarea.write"),
    divider = q(".classDivider").nth(1),
    trigger = q(".lecTitle .classLayoutTrigger");
  const video = q(".lecMedia webview");
  const guest = (body) =>
    video.evaluate(
      (el, body) =>
        el.executeJavaScript(
          "(()=>{const v=document.querySelector('video');" + body + "})()",
        ),
      body,
    );
  const wait = () => p.waitForTimeout(350);
  const reload = async () => {
    await wait();
    await p.reload();
    await q(".dock").waitFor();
    await dock();
  };
  const menu = async (sel) => {
    await trigger.click();
    await q(".classPopover " + sel).click();
    await q(".classPopover").waitFor({ state: "hidden" });
    await wait();
  };
  const frame = (id) => q('.win[data-app="' + id + '"]').boundingBox();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }, online) => {
    app.on("web-contents-created", (_, g) => {
      if (g.getType() === "webview") g.setAudioMuted(true);
    });
    if (!online)
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
          cb({ cancel: true }),
        );
  }, online);
  async function course(name, part, time, count) {
    await hub.getByText("B 站课程", { exact: true }).first().click();
    await q(".shelfModes").getByText("指定集数").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=" + part + "&t=" + time,
    );
    await q('.lecCatalog input[type="number"]').fill(String(count));
    await q(".lecFields input").fill(name);
    await q(".shelfSubmit").click();
    await timeIs(part, time);
  }
  async function timeIs(part, time) {
    await q(".lecNav .lecPart")
      .getByText("P" + part, { exact: true })
      .waitFor();
    const src = new URL(await video.getAttribute("src"));
    assert.equal(Number(src.searchParams.get("p")), part);
    assert.equal(Number(src.searchParams.get("t")), time);
  }
  async function resume(name, label) {
    await hub
      .locator(".learnFolders button")
      .getByText(name, { exact: true })
      .click();
    const banner = hub.locator(".studyResume");
    await banner.getByText(new RegExp(label)).waitFor();
    if (name === A && online) {
      await p.mouse.move(2, 2);
      await shot("19-memory-hub");
    }
    await banner.getByText("继续学习", { exact: true }).click();
    await wait();
  }
  const ready = () =>
    q('.lecPlayer[data-player-state="ready"]').waitFor({ timeout: 35000 });
  try {
    await resize(1510, 960);
    await dock();
    await course(A, 2, 95, 10);
    await trigger.click();
    await divider.waitFor();
    await menu('[data-preset="right"]');
    await q(".classDivider[data-axis=x]").press("ArrowLeft");
    await wait();
    await note.fill("第一课，指令流水线");
    await wait();
    const right = await frame("lecture");
    assert.ok(right.x > 400);
    let t = 95;
    if (online) {
      await ready();
      await guest("v.pause();v.currentTime=123.2;return true");
      // A buffering guest may expose the target time before seeking is
      // finished. Wait for the real player's clock to reach the host.
      await title("更多视频操作").click();
      await q(".lecMenu time")
        .filter({ hasText: "02:03" })
        .waitFor({ timeout: 35000 });
      await key("Escape");
      t = Math.floor(await guest("return v.currentTime"));
      assert.ok(Math.abs(t - 123) <= 1);
    }
    await reload();
    await course(B, 3, 52, 11);
    await trigger.click();
    await divider.waitFor();
    await trigger.click();
    await q('.classAuto[aria-pressed="true"]').waitFor();
    await key("Escape");
    console.log(
      "PASS fresh course uses automatic layout, independent of manual first course",
    );
    await key("Alt+2");
    await q(".spaceGrip").press("Home");
    await q(".spaceGrip").press("ArrowLeft");
    await wait();
    await note.fill("第二课，函数参数");
    await wait();
    const left = await frame("lecture");
    assert.ok(left.width < 740);
    await reload();
    await resume(A, "三窗课堂");
    await divider.waitFor();
    await timeIs(2, t);
    if (online) {
      await ready();
      await p.waitForFunction(
        async (t) => {
          const el = document.querySelector(".lecMedia webview");
          const at = await el.executeJavaScript(
            'document.querySelector("video").currentTime',
          );
          return Math.abs(at - t) < 2;
        },
        t,
        { timeout: 25000 },
      );
    }
    assert.deepEqual(await frame("lecture"), right);
    assert.equal(await note.inputValue(), "第一课，指令流水线");
    console.log(
      "PASS restored P2 at " +
        t +
        "s, custom right-hand video and note after another course",
    );
    await menu(".classFree");
    await divider.waitFor({ state: "detached" });
    const edge = await q(".win[data-app=notes] [data-edge=e]").boundingBox();
    await p.mouse.move(edge.x + edge.width / 2, edge.y + 90);
    await p.mouse.down();
    await p.mouse.move(edge.x + edge.width / 2 - 48, edge.y + 90, {
      steps: 10,
    });
    await p.mouse.up();
    await wait();
    const adjusted = await frame("notes");
    assert.ok(adjusted.width < right.x - 40);
    await reload();
    await resume(B, "边看边记");
    await q(".spaceGrip").waitFor();
    await timeIs(3, 52);
    assert.deepEqual(await frame("lecture"), left);
    assert.equal(await note.inputValue(), "第二课，函数参数");
    console.log("PASS independent paired ratio, P3 at 52s and second note");
    await reload();
    await hub.getByText("B 站课程", { exact: true }).first().click();
    if (online) {
      await p.mouse.move(2, 2);
      await shot("19-memory-shelf");
    }
    await q(".shelfSet").filter({ hasText: A }).locator(".lecRecent").click();
    await q('.win[data-class-pane="notebook"] [data-edge=e]').waitFor();
    await wait();
    assert.deepEqual(await frame("notes"), adjusted);
    await timeIs(2, t);
    await title("下一集").click();
    await q(".lecPart").getByText("P3", { exact: true }).waitFor();
    assert.equal(await note.inputValue(), "第一课，指令流水线");
    await reload();
    const quick = hub
      .locator(".courseRow")
      .filter({ hasText: A })
      .locator(".resumeCourse");
    assert.match(await quick.getAttribute("title"), /自由摆放/);
    await quick.click();
    await wait();
    await q(".lecPart").getByText("P3", { exact: true }).waitFor();
    assert.ok(!(await note.inputValue()).includes("指令流水线"));
    assert.deepEqual(await frame("notes"), adjusted);
    console.log(
      "PASS free geometry from shelf and new episode-specific files on reopen",
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    await shot("mem-failure");
    console.error(errors);
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
