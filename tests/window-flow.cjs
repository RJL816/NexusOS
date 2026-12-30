const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s);
  const dock = (s) => q('.dock [aria-label="' + s + '"]');
  const front = () => q(".win.front").getAttribute("data-app");
  const overview = () => q('header [aria-label="窗口总览"]').click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1180, 760);
    await dock("文件").click();
    await dock("日程").click();
    await overview();
    await p.getByTitle("新建桌面").click();
    await key("Escape");
    await dock("设置").click();
    await q(".front").focus();
    await key("Control+ArrowLeft");
    assert.equal(await front(), "tasks");
    // A newer window belongs to the other desktop.
    await p.keyboard.down("Control");
    await key("Tab");
    await q(".switcher").waitFor();
    await shot("flow-switcher");
    await p.keyboard.up("Control");
    assert.equal(
      await front(),
      "files",
      "switch to the other local window first",
    );
    await q(".front").focus();
    await key("Control+ArrowRight");
    await q(".front").focus();
    await key("Control+Shift+ArrowLeft");
    assert.equal(
      await front(),
      "settings",
      "the moved window must be in front",
    );
    await key("Control+Alt+ArrowLeft");
    await key("Control+Tab");
    assert.equal(await front(), "files");
    await key("Control+Alt+ArrowRight");
    await q(".spaceGrip").focus();
    for (let j = 0; j < 12; j++) await key("ArrowRight");
    const divider = () =>
      q(".spaceGrip").getAttribute("aria-valuenow").then(Number);
    const max = await divider();
    await key("ArrowLeft");
    assert.ok(
      (await divider()) < max,
      "divider should move immediately from the clamped edge",
    );
    await key("Home");
    assert.equal(await divider(), 50);
    await overview();
    await key("ArrowRight");
    assert.ok(await q(".overviewHit:focus").count());
    await key("ArrowLeft");
    assert.ok(await q(".overviewHit:focus").count());
    await shot("flow-overview");
    await key("Escape");
    await q(".front").focus();
    await key("Control+ArrowRight");
    await dock("文件").click({ button: "right" });
    const menu = await q(".menu").boundingBox();
    assert.ok(menu.y + menu.height < (await q(".dock").boundingBox()).y);
    await q(".menu").getByText("移到当前桌面", { exact: true }).click();
    assert.equal(await front(), "files");
    assert.equal(await q(".win:visible").count(), 1);
    await p.keyboard.down("Control");
    await key("Tab");
    await key("ArrowRight");
    const target = await q(".switcher .sel").getAttribute("aria-label");
    await key("Escape");
    await p.keyboard.up("Control");
    assert.equal(await front(), "files");
    assert.equal(target, "日程");
    // Ctrl+Enter must never reach a notebook or a focused editor below.
    await p.evaluate(() => {
      window.editorEnter = false;
      document.querySelector(".front").addEventListener("keydown", (event) => {
        if (event.key === "Enter") window.editorEnter = true;
      });
    });
    await q(".front").focus();
    await p.keyboard.down("Control");
    await key("Tab");
    await key("Enter");
    await p.keyboard.up("Control");
    assert.equal(await p.evaluate(() => window.editorEnter), false);
    assert.equal(await front(), "settings");
    await resize(840, 560);
    await overview();
    for (let idx = 0; idx < 6; idx++) await p.getByTitle("新建桌面").click();
    const rail = q(".spaceList");
    await rail.hover();
    await p.mouse.wheel(0, -760);
    await p.waitForFunction(
      () => document.querySelector(".spaceList")?.scrollLeft === 0,
    );
    await q(".spaceMini").first().click();
    for (const name of [
      "笔记",
      "学习中心",
      "日程",
      "设置",
      "实验对比",
      "工具箱",
      "无限画布",
      "编程工坊",
      "浏览器",
      "Nexus AI",
      "论文阅读",
    ])
      await dock(name).click();
    await p.keyboard.down("Control");
    await key("Tab");
    await q(".switcher").waitFor();
    await shot("flow-switcher-small");
    assert.ok(
      await q(".switcher button").evaluateAll((nodes) =>
        nodes.every((n) => {
          const r = n.getBoundingClientRect();
          return (
            r.x >= 0 &&
            r.right <= innerWidth &&
            r.bottom <= innerHeight &&
            n.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            )
          );
        }),
      ),
    );
    await key("Escape");
    await p.keyboard.up("Control");
    assert.deepEqual(errors, []);
    console.log(
      "PASS local-first switcher, desktop movement, divider limits, Dock relocation, keyboard cancellation, narrow screen",
    );
  } catch (e) {
    await shot("flow-window-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
