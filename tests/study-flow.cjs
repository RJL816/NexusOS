// Real input, disposable workspace, no account or external traffic.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s),
    hub = q(".learnHub");
  const hit = (s) => hub.getByText(s, { exact: true }).first().click();
  const menu = (s) => p.getByTitle(s, { exact: true }).first().click();
  const dock = () => q('.dock [aria-label="学习中心"]').click();
  const find = hub.getByPlaceholder("搜索资料");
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
    await resize(1440, 900);
    await dock();
    await p.mouse.move(3, 3);
    await shot("study16-home");
    const pick = p.waitForEvent("filechooser");
    await q(".studyImport").click();
    await (
      await pick
    ).setFiles(
      ["一", "二", "三"].map((n) => ({
        name: "讲义" + n + ".md",
        mimeType: "text/plain",
        buffer: Buffer.from("# 第" + n + "章\n\n课程案例"),
      })),
    );
    const rows = hub.locator(".learnFile");
    await rows.nth(2).waitFor();
    await key("Control+f");
    await find.fill("课程案例");
    await key("ArrowDown");
    await hub.locator(".learnFile:focus").waitFor();
    await key("ArrowDown");
    const selected = await hub
      .locator(".learnFile:focus")
      .getAttribute("title");
    assert.equal(selected, await rows.nth(1).getAttribute("title"));
    await key("Space");
    await q(".peek").waitFor();
    await key("Escape");
    await hub.locator(".learnFile:focus").waitFor();
    await key("Escape");
    await q(".learnSearch input:focus").waitFor();
    await find.fill("不匹配");
    await hit("清空搜索与筛选");
    assert.equal(await find.inputValue(), "");
    await rows.nth(2).waitFor();
    console.log(
      "PASS first import, content search, keyboard selection and quick look, focus and reset",
    );
    await hit("新建课程");
    const name = "计算机组成原理与汇编语言程序设计";
    await q(".dialog input").fill(name);
    await q(".dialog .primary").click();
    await hit("B 站课程");
    await q(".shelfModes").getByText("指定集数").click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q('.lecCatalog input[type="number"]').fill("370");
    await q(".lecFields input").fill("计算机组成基础");
    await q(".shelfSubmit").click();
    await q(".lecNav .lecPart").getByText("P2", { exact: true }).waitFor();
    await q(".dirBottom button").first().click();
    await key("Control+w");
    await hub.getByText("继续下一集", { exact: true }).waitFor();
    await hub.locator(".studyResume h2").getByText("第 3 讲").waitFor();
    await rows.nth(59).waitFor();
    const opened = hub.locator(".learnFile[draggable=true]");
    assert.equal(await opened.count(), 1);
    await hit("继续下一集");
    await q(".lecNav .lecPart").getByText("P3", { exact: true }).waitFor();
    await key("Control+w");
    await find.fill("P370");
    await rows.filter({ hasText: "第 370 讲" }).waitFor();
    assert.equal(await rows.count(), 1);
    await key("Enter");
    await q(".lecNav .lecPart").getByText("P370", { exact: true }).waitFor();
    await key("Control+w");
    await menu("清空搜索");
    assert.equal(await opened.count(), 3);
    assert.match(await q(".studyResume").innerText(), /1 \/ 370/);
    await hit("视频");
    await rows.nth(59).waitFor();
    assert.equal(await rows.count(), 60);
    assert.match(await rows.first().innerText(), /第 1 讲/);
    assert.match(await rows.nth(3).innerText(), /第 4 讲/);
    await q(".toast").waitFor({ state: "hidden" });
    await p.mouse.move(3, 3);
    await shot("study16-course");
    console.log(
      "PASS 370-lesson continuation, direct P370 lookup, no phantom files, 60-row rendering",
    );
    await key("Control+Alt+ArrowLeft");
    await resize(855, 610);
    await menu("课程列表");
    await q(".studyBack").waitFor();
    await key("Escape");
    await find.waitFor();
    await shot("study16-small");
    await find.fill("第 75 讲");
    await rows.filter({ hasText: "第 75 讲" }).waitFor();
    assert.equal(
      await hub
        .locator("section")
        .evaluate((e) =>
          [
            e,
            ...e.querySelectorAll(
              ".learnScroll,.learnRowHead,.learnHeader,.learnRow",
            ),
          ].every((r) => r.scrollWidth <= r.clientWidth + 1),
        ),
      true,
    );
    await p.reload();
    await dock();
    await hub.locator(".learnFolders").getByTitle(name).click();
    await find.fill("P370");
    await rows.filter({ hasText: "第 370 讲" }).waitFor();
    assert.equal(await rows.count(), 1);
    await menu("清空搜索");
    await hit("课堂笔记");
    const note = q(".front .write");
    await note.fill("地址总线决定寻址范围");
    await note.focus();
    await key("Control+a");
    await menu("生成复习卡");
    await q(".front")
      .getByLabel("问题", { exact: true })
      .fill("什么决定寻址范围？");
    await q(".front").getByText("保存复习卡", { exact: true }).click();
    await key("Control+w");
    await hub.locator(".learnNav").filter({ hasText: "复习卡" }).click();
    await q(".studyFlash h2").waitFor();
    await key("Space");
    await q(".learnAnswer").getByText("地址总线决定寻址范围").waitFor();
    await key("2");
    await q(".studyFlash").getByText("今日复习完成").waitFor();
    await menu("撤销上次评分");
    await key("Space");
    await q(".learnAnswer").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS compact side panel, persisted catalog, one-key review straight from sidebar, grading and undo",
    );
  } catch (e) {
    await shot("study16-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
