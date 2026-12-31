const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
launch(async (p, shot, resize) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k);
  const file = (id) => q('.deskFile[data-file="' + id + '"]'),
    stack = q('.dock [data-dock-id="favorites"]');
  const entry = (id) => q('.dockStack [data-favorite="' + id + '"]');
  const testDrag = async (id) => {
    const dataTransfer = await p.evaluateHandle(() => new DataTransfer());
    try {
      await file(id).dispatchEvent("dragstart", { dataTransfer });
      await p.waitForFunction(
        () =>
          document.querySelector(".dock").getBoundingClientRect().bottom <=
          innerHeight,
        null,
        { timeout: 2500 },
      );
      await stack.dispatchEvent("dragover", { dataTransfer });
      assert.equal(await stack.getAttribute("data-dropping"), "true");
      await stack.dispatchEvent("drop", { dataTransfer });
      await file(id).dispatchEvent("dragend", { dataTransfer });
      assert.equal(await stack.getAttribute("data-dropping"), null);
    } finally {
      await dataTransfer.dispose();
    }
  };
  await resize(1160, 740);
  assert.equal(await stack.count(), 0);
  await file("lab").click({ button: "right" });
  await q(".menu").getByText("收藏到程序坞").click();
  await stack.waitFor();
  await stack.click();
  await entry("hello").waitFor();
  await entry("lab").waitFor();
  await key("Escape");
  await p.mouse.move(550, 225);
  await key("Control+Alt+d");
  await p.waitForTimeout(520);
  await testDrag("ideas");
  await p.waitForTimeout(530);
  assert.ok(
    await q(".dock").evaluate(
      (el) => el.getBoundingClientRect().top >= innerHeight,
    ),
  );
  await key("Control+F3");
  await key("End");
  await key("ArrowLeft");
  await key("Enter");
  await q(".stackOpen:focus").waitFor();
  await entry("ideas").waitFor();
  await key("End");
  const id = await q(".stackOpen:focus").getAttribute("data-favorite");
  await key("Space");
  await q(".peek").waitFor();
  await key("Escape");
  await q(".stackOpen:focus").waitFor();
  assert.equal(await q(".stackOpen:focus").getAttribute("data-favorite"), id);
  await key("Escape");
  await q('.dock [data-dock-id="favorites"]:focus').waitFor();
  await key("Control+Alt+d");
  await key("Escape");
  await p.waitForTimeout(440);
  await p.reload();
  await stack.click();
  await entry("ideas").waitFor();
  await p.mouse.move(520, 255);
  await shot("dock-favorites");
  await q('.dockStack [aria-label="取消收藏 灵感画布"]').click();
  await entry("ideas").waitFor({ state: "detached" });
  await q(".dockStack .stackHeading button").click();
  await q('.fileRow [data-file="lab"]').waitFor();
  assert.equal(await q('.fileRow [data-file="ideas"]').count(), 0);
  await key("Control+w");
  await file("lab").click({ button: "right" });
  await q(".menu").getByText("移到回收站").click();
  await stack.click();
  await entry("hello").waitFor();
  assert.equal(await entry("lab").count(), 0);
  await entry("hello").click();
  await q('.win.front[data-app="notes"]').waitFor();
  await stack.click({ button: "right" });
  await q(".dockActions").getByText("隐藏收藏").click();
  await stack.waitFor({ state: "detached" });
  await q(".dockSizer").click({ button: "right" });
  await q(".dockActions").getByText("显示收藏").click();
  await stack.click();
  await entry("hello").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Favorites, file drop with auto-hide, Quick Look and return, star sync, Trash filtering and persistence passed",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
