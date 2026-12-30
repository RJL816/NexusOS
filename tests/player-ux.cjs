const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    title = (t) => p.getByTitle(t, { exact: true }).first();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ session }) =>
    session
      .fromPartition("persist:nexus-browser")
      .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
        cb({ cancel: true }),
      ),
  );
  try {
    await resize(1260, 800);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
    await q(".shelfModes").getByText("指定集数").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=323&t=95",
    );
    await q(".lecCatalog input[type=number]").fill("370");
    const long = "Python 科学计算与数据分析 · ".repeat(5);
    await q(".lecFields input").fill(long);
    await q(".shelfSubmit").click();
    const current = q('.dirEpisode[aria-current="true"]');
    await current.waitFor();
    await title("重命名视频").click();
    await q(".dialog input").fill(long);
    await q(".dialog .primary").click();
    await p.keyboard.press("Control+Alt+ArrowLeft");
    await resize(860, 570);
    await q(".toast").waitFor({ state: "hidden" });
    await shot("player-ux-small");

    const part = q(".lecNav .lecPart");
    const search = p.getByLabel("搜索目录", { exact: true });
    const key = (k) => p.keyboard.press(k);
    await part.waitFor({ timeout: 2500 });
    assert.equal(await part.innerText(), "P323");
    assert.ok(
      await current.evaluate((row) => {
        const r = row.getBoundingClientRect(),
          box = row.closest(".dirEpisodes").getBoundingClientRect();
        return (
          box.height > 80 && r.top >= box.top - 1 && r.bottom <= box.bottom + 1
        );
      }),
      "current episode clipped in split view",
    );
    assert.ok(
      await q(".lecTitle").evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await title("更多视频操作").click();
    const fill = title("全屏时铺满画面，可能裁切边缘");
    assert.ok(await fill.locator("span").isVisible());
    await shot("player-ux-menu");
    await key("ArrowDown");
    assert.match(
      await p.evaluate(() => document.activeElement.innerText),
      /复制当前位置链接/,
    );
    await key("End");
    assert.match(
      await p.evaluate(() => document.activeElement.innerText),
      /添加视频/,
    );
    await key("Escape");
    await q(".lecMenu").waitFor({ state: "hidden" });
    await key("Control+f");
    await p.waitForFunction(() =>
      document.activeElement.matches(".dirSearch input"),
    );
    await search.fill("P3");
    assert.equal(await q(".dirEpisode").count(), 1);
    assert.match(await q(".dirEpisode b").innerText(), /第 3 讲/);
    await key("Escape");
    assert.equal(await search.inputValue(), "");
    assert.equal(await q(".dirEpisode").count(), 60);
    await search.fill("370");
    await key("Enter");
    await part.getByText("P370", { exact: true }).waitFor();
    await search.fill("第");
    await key("ArrowDown");
    await key("ArrowDown");
    assert.match(
      await p.evaluate(() => document.activeElement.innerText),
      /第 2 讲/,
    );
    await key("Enter");
    await part.getByText("P2", { exact: true }).waitFor();
    await title("隐藏随堂笔记").click();
    await title("下一集").click();
    await part.getByText("P3", { exact: true }).waitFor();
    assert.equal(await q(".lecWork aside").count(), 0);
    await key("Control+f");
    await p.waitForFunction(() =>
      document.activeElement.matches(".dirSearch input"),
    );
    await q(".lecTabs").getByText("时间点").click();
    await q(".lecCapture textarea").fill("断点草稿");
    await key("Control+f");
    await search.fill("第 323 集");
    await key("Enter");
    await part.getByText("P323", { exact: true }).waitFor();
    await search.fill("3");
    await key("Enter");
    await part.getByText("P3", { exact: true }).waitFor();
    await q(".lecTabs").getByText("时间点").click();
    assert.equal(await q(".lecCapture textarea").inputValue(), "断点草稿");
    await q(".lecTabs").getByText("目录").click();
    await resize(1920, 960);
    await shot("player-ux-wide");
    assert.ok(await q(".dirInfo").isVisible());
    console.log(
      "PASS split player, exact search, keyboard navigation, hidden sidebar, draft preservation, resize",
    );
    assert.deepEqual(errors, []);
  } catch (e) {
    await shot("player-ux-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
