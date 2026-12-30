const assert = require("node:assert/strict");
const online = process.argv.includes("--online");
const bv = "BV1o4411M71o";
const python =
  "黑马程序员全套Python教程_Python基础入门视频教程，零基础小白自学Python入门教程";
const share =
  "【" +
  python +
  "】 https://www.bilibili.com/video/" +
  bv +
  "/?p=2&t=10&share_source=test";
const course = "Python 视频课";
const batch = [
  "【一看就懂！Github基础教程】 https://www.bilibili.com/video/BV1hS4y1S7wL/?t=21",
  "简单明了的Git入门 https://www.bilibili.com/video/BV1Cr4y1J7iQ/",
  "BV1hS4y1S7wL",
].join("\n");

// --online only looks up public metadata in the main process. The webview is
// deliberately offline in both modes. Real playback has its own lecture test.
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s);
  const title = (t) => p.getByTitle(t, { exact: true }).first();
  const dock = () => q('.dock [aria-label="学习中心"]').click();
  const openLibrary = () =>
    q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
  const back = () => title("返回视频列表").click();
  const submit = () => q(".shelfSubmit").click();
  const field = q(".lecField input");
  const name = q(".lecFields input");
  const active = q('.dirEpisode[aria-current="true"]');
  const search = p.getByLabel("搜索目录", { exact: true });
  const episodes = q(".dirEpisode");
  const info = q(".dirInfo");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack || e.message));
  async function ready() {
    await q(".lecDirectory,.lecWarn").first().waitFor({ timeout: 22000 });
    if (await q(".lecWarn").count())
      throw Error(await q(".lecWarn").first().innerText());
    await active.waitFor();
  }
  async function episode(key, part, start) {
    await p.waitForFunction(
      ({ key, part }) => {
        const src = document
          .querySelector(".lecSurface webview")
          ?.getAttribute("src");
        if (!src) return false;
        const u = new URL(src);
        return (
          (u.searchParams.get("bvid") === key ||
            u.pathname.includes("/video/" + key)) &&
          Number(u.searchParams.get("p") || 1) === part
        );
      },
      { key, part },
    );
    const u = new URL(await q(".lecSurface webview").getAttribute("src"));
    assert.equal(u.searchParams.has("share_source"), false);
    if (start !== undefined)
      assert.equal(Number(u.searchParams.get("t") || 0), start);
    await active.waitFor();
    assert.equal(await active.count(), 1);
  }
  try {
    await app.evaluate(({ session }) =>
      session
        .fromPartition("persist:nexus-browser")
        .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (d, cb) =>
          cb({ cancel: true }),
        ),
    );
    await resize(1440, 900);
    await dock();
    await title("添加课程").click();
    await q(".dialog input").fill(course);
    await q(".dialog .primary").click();
    await openLibrary();
    assert.ok(await q(".lecFields select").inputValue());
    await field.fill(share);
    await q(".shelfStatus").filter({ hasText: /P2/ }).waitFor();
    if (!online) {
      await q(".shelfModes").getByText("指定集数").click();
      const count = q('.lecCatalog input[type="number"]');
      await count.fill("370");
      await name.fill(python);
    }
    await submit();
    await ready();
    await episode(bv, 2, 10);
    assert.match(await info.innerText(), /Python/);
    assert.match(await info.innerText(), /共\s*370\s*集/);
    assert.equal(await episodes.count(), 60);
    const secondTitle = await active.locator("b").innerText();
    if (online) assert.match(secondTitle, /计算机组成/);
    await title("下一集").click();
    await episode(bv, 3);
    assert.notEqual(await active.locator("b").innerText(), secondTitle);
    await title("上一集").click();
    await episode(bv, 2, 10);
    assert.equal(await active.locator("b").innerText(), secondTitle);
    await title("切换到 B 站原站播放").click();
    await q('.lecSurface webview[src^="https://www.bilibili.com/"]').waitFor();
    await episode(bv, 2, 10);
    await title("切换到专注播放器").click();
    await q(
      '.lecSurface webview[src^="https://player.bilibili.com/"]',
    ).waitFor();
    await episode(bv, 2, 10);
    await q(".dirBottom button").click();
    await q(".dirBottom [aria-pressed=true]").waitFor();
    assert.match(await info.innerText(), /已学\s*1\s*集/);
    const auto = q('.dirBottom input[type="checkbox"]');
    await auto.check();
    assert.equal(await auto.isChecked(), true);
    if (online) {
      await title("刷新课程目录").click();
      await q(".toast")
        .filter({ hasText: /目录已更新/ })
        .waitFor({ timeout: 22000 });
      assert.match(await info.innerText(), /已学\s*1\s*集/);
      assert.equal(await active.locator("b").innerText(), secondTitle);
      await episode(bv, 2, 10);
    }
    await q(".toast").waitFor({ state: "hidden" });
    await p.mouse.move(2, 2);
    await shot(online ? "course-directory" : "course-directory-offline");
    await title("下一页目录").click();
    assert.match(await q(".dirPaging").innerText(), /61\s*–\s*120/);
    await title("定位当前集").click();
    assert.equal(await active.locator("b").innerText(), secondTitle);
    await search.fill("一个无匹配的术语_xyz");
    await q(".dirEpisodes").getByText("没有匹配的单集").waitFor();
    await search.fill(
      online ? "加载学员信息及学员管理系统涵盖知识点总结" : "第370集",
    );
    await episodes.first().waitFor();
    assert.equal(await episodes.count(), 1);
    await episodes.first().click();
    await episode(bv, 370);
    assert.equal(await title("下一集").isDisabled(), true);
    await title("上一集").click();
    await episode(bv, 369);
    await title("下一集").click();
    await episode(bv, 370);
    console.log(
      "PASS",
      online ? "public catalog" : "manual range",
      "370 episodes, P2 time, navigation, progress, paging, locate and search",
    );

    await back();
    const saved = q(".shelfSet").filter({ hasText: "Python" });
    assert.equal(await saved.count(), 1);
    assert.match(await saved.innerText(), /继续第\s*370\s*集/);
    await field.evaluate((el, text) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", text);
      el.dispatchEvent(
        new ClipboardEvent("paste", {
          clipboardData,
          bubbles: true,
          cancelable: true,
        }),
      );
    }, batch);
    await q(".batchLinks").waitFor();
    assert.equal(await q(".batchLinks").inputValue(), batch);
    await name.fill("Git 与版本管理");
    await q(".batchLinks").fill(batch + "\nhttps://example.org/bad");
    await submit();
    await q(".lecWarn")
      .filter({ hasText: /第\s*4\s*行/ })
      .waitFor();
    assert.equal(await q(".shelfSet").count(), 1);
    await q(".batchLinks").fill(batch);
    await submit();
    await ready();
    await episode("BV1hS4y1S7wL", 1, 21);
    assert.equal(await episodes.count(), 2);
    assert.match(await active.innerText(), /Github基础教程/);
    assert.equal(await title("上一集").isDisabled(), true);
    await title("下一集").click();
    await episode("BV1Cr4y1J7iQ", 1);
    assert.match(await active.innerText(), /简单明了的Git入门/);
    await back();
    assert.equal(await q(".shelfSet").count(), 2);
    await p.reload();
    await dock();
    await q(".learnHub .learnFolders")
      .getByTitle(course, { exact: true })
      .click();
    await openLibrary();
    await saved.waitFor();
    assert.equal(await q(".shelfSet").count(), 2);
    assert.match(await saved.innerText(), /已学\s*1\s*集/);
    assert.match(await saved.innerText(), /继续第\s*370\s*集/);
    await saved.locator(".lecRecent").click();
    await episode(bv, 370);
    assert.equal(await auto.isChecked(), true);
    await search.fill("第2集");
    await episodes.first().click();
    await episode(bv, 2, 10);
    assert.equal(
      await q(".dirBottom button").getAttribute("aria-pressed"),
      "true",
    );
    await back();
    const git = q(".shelfSet").filter({ hasText: "Git 与版本管理" });
    await git.getByTitle("移除目录").click();
    await q(".dialog .primary").click();
    await git.waitFor({ state: "hidden" });
    assert.equal(await q(".shelfSet").count(), 1);
    assert.equal(await q(".lecRecent").count(), 3);
    assert.deepEqual(errors, []);
    console.log(
      "PASS batch paste, duplicate removal, invalid input, cross-BV next, reload, resume, remove without losing lessons",
    );
  } catch (e) {
    await shot("course-directory-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
