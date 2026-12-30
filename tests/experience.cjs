const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  p.setDefaultTimeout(5500);
  const q = (s) => p.locator(s),
    press = (k) => p.keyboard.press(k),
    esc = () => press("Escape"),
    doc = q('.deskFile[title="使用指南"]'),
    folder = q('.deskFile[title="我的文件"]'),
    focus = (t) => q(".focusPanel").getByText(t, { exact: true }).click(),
    search = async (query) => {
      await press("Control+k");
      await q(".search input").fill(query);
    };
  const drag = async (a, b, coords = {}) => {
    const dataTransfer = await p.evaluateHandle(() => new DataTransfer());
    try {
      await a.dispatchEvent("dragstart", { dataTransfer });
      await b.dispatchEvent("dragover", { dataTransfer, ...coords });
      await b.dispatchEvent("drop", { dataTransfer, ...coords });
      if (await a.count()) await a.dispatchEvent("dragend", { dataTransfer });
    } finally {
      await dataTransfer.dispose();
    }
  };
  await resize(1280, 800);
  await doc.click();
  await press("Space");
  await q(".peekBody")
    .getByText(/欢迎使用/)
    .first()
    .waitFor();
  await esc();
  await doc.dblclick();
  await q(".front[data-app=notes]").waitFor();
  const win = q(".front[data-app=notes]");
  await win.evaluate((el) =>
    Promise.all(el.getAnimations().map((a) => a.finished)),
  );
  for (const dir of ["w", "n", "e", "s", "nw", "ne", "sw", "se"]) {
    const start = await win.boundingBox(),
      handle = await win.locator("[data-edge=" + dir + "]").boundingBox();
    const x = handle.x + handle.width / 2,
      y = handle.y + handle.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(
      x + (dir.includes("w") ? 8 : dir.includes("e") ? -8 : 0),
      y + (dir.includes("n") ? 8 : dir.includes("s") ? -8 : 0),
      { steps: 3 },
    );
    await p.mouse.up();
    await p.waitForTimeout(90);
    const end = await win.boundingBox();
    assert.ok(
      Math.abs(start.width - end.width - (/[we]/.test(dir) ? 8 : 0)) < 2,
      dir + " resize width " + JSON.stringify([start, end]),
    );
    assert.ok(
      Math.abs(start.height - end.height - (/[ns]/.test(dir) ? 8 : 0)) < 2,
      dir + " resize height " + JSON.stringify([start, end]),
    );
  }
  console.log("PASS all eight resize handles");
  await press("Control+w");
  await folder.click({ button: "right" });
  await p.getByText("更换文件夹颜色", { exact: true }).click();
  await q(".hues [title=绿色]").click();
  const hue = () =>
    folder
      .locator(".folderArt")
      .evaluate((el) => el.style.getPropertyValue("--h"));
  assert.equal(await hue(), "156");
  console.log("PASS desktop preview, open and folder color");
  const rect = await q(".desktopFiles").boundingBox();
  const before = await doc.getAttribute("data-slot");
  await drag(doc, q(".desktopFiles"), {
    clientX: rect.x + rect.width - 156,
    clientY: rect.y + 44,
  });
  const after = await doc.getAttribute("data-slot");
  assert.notEqual(before, after);
  await q(".dial").click();
  await focus("5 分钟");
  await focus("开始专注");
  await focus("暂停");
  const left = await q(".liveTimer").innerText();
  await p.waitForTimeout(350);
  await p.reload();
  await q(".liveTimer").waitFor();
  assert.equal(await q(".liveTimer").innerText(), left);
  assert.equal(await hue(), "156");
  assert.equal(await doc.getAttribute("data-slot"), after);
  await q(".liveTimer").click();
  await focus("继续");
  await focus("结束");
  await q(".liveTimer").waitFor({ state: "hidden" });
  await esc();
  console.log("PASS desktop placement and paused timer persistence");
  await search("(12+3)*4");
  assert.equal(await q(".result.sel b").innerText(), "= 60");
  await esc();
  await search("待办 校对初稿");
  await press("Enter");
  await q("header .status").click();
  await q(".agenda").getByText("校对初稿").waitFor();
  await q(".agenda input").fill("整理文献");
  await press("Enter");
  await q(".agenda").getByText("整理文献").waitFor();
  await esc();
  await search("使用指南");
  await press("Control+Space");
  await q(".peek").waitFor();
  await esc();
  assert.equal(await q(".search input").inputValue(), "使用指南");
  await esc();
  console.log("PASS arithmetic, quick commands, agenda and search preview");
  await drag(doc, folder);
  await doc.waitFor({ state: "detached" });
  await folder.click();
  await press("Space");
  await q(".peekBody").getByText("使用指南").waitFor();
  console.log("PASS drop to folder with preview");
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
