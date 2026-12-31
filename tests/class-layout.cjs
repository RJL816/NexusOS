const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s);
  const note = q(".courseNotes textarea.write"),
    divider = q(".classDivider").nth(1),
    shell = q(".lecTitle .classLayoutTrigger");
  const notebook = q(".win[data-app=notebook]");
  const guest = () =>
    q(".lecMedia webview").evaluate((el) => el.getWebContentsId());
  const wait = () => p.waitForTimeout(330);
  const menu = async (sel) => {
    await shell.click();
    await q(".classPopover " + sel).click();
    await q(".classPopover").waitFor({ state: "hidden" });
    await wait();
  };
  const restore = async () => {
    await q('header [aria-label="窗口总览"]').click();
    await p.getByTitle("保存当前桌面布局", { exact: true }).click();
    await key("Escape");
    await wait();
    await p.reload();
    await q(".dock").waitFor();
    await key("Control+ArrowUp");
    await p.getByTitle("恢复桌面布局", { exact: true }).click();
    await note.waitFor();
    await wait();
    assert.equal(await note.inputValue(), "随堂笔记 · 恢复");
    assert.equal(await q(".win[data-class-pane]").count(), 3);
  };
  await app.evaluate(({ session }) =>
    session
      .fromPartition("persist:nexus-browser")
      .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
        cb({ cancel: true }),
      ),
  );
  await resize(1480, 940);
  await q('.dock [aria-label="学习中心"]').click();
  await q(".learnHub").getByText("B 站课程", { exact: true }).first().click();
  await q(".lecField input").fill(
    "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
  );
  await q(".lecJoin .lecBlue").click();
  await shell.click();
  await divider.waitFor();
  await note.fill("随堂笔记 · 恢复");
  const id = await guest();
  const tray = q(".dock"),
    handle = q(".dockSizer");
  const classBottom = async () =>
    q(".win[data-class-pane]").evaluateAll((panes) =>
      Math.max(...panes.map((pane) => pane.getBoundingClientRect().bottom)),
    );
  const checkDesk = async () => {
    await wait();
    assert.equal(
      await guest(),
      id,
      "resizing the Dock must preserve the guest",
    );
    assert.equal(await note.inputValue(), "随堂笔记 · 恢复");
    const bottom = await classBottom(),
      y = (await tray.boundingBox()).y;
    assert.ok(
      bottom <= y && y - bottom < 24,
      "space reserved for Dock: " + JSON.stringify({ bottom, y }),
    );
    return bottom;
  };
  const normal = await checkDesk();
  await handle.press("End");
  const large = await checkDesk();
  await handle.press("Home");
  const small = await checkDesk();
  assert.ok(large < normal && small > normal);
  await handle.press("Enter");
  assert.equal(await checkDesk(), normal);
  await note.focus();
  await p.mouse.move(400, 190);
  await key("Control+Alt+d");
  await p.waitForFunction(
    () =>
      document.querySelector(".dock").getBoundingClientRect().top >=
      innerHeight,
  );
  assert.ok((await classBottom()) >= (await p.evaluate(() => innerHeight - 6)));
  await key("Control+Alt+d");
  assert.equal(await checkDesk(), normal);
  console.log(
    "PASS three-pane classroom fits large, small, auto-sized and auto-hidden Dock",
  );
  await menu(".classFree");
  await divider.waitFor({ state: "detached" });
  const before = await notebook.boundingBox();
  const edge = await notebook.locator("[data-edge=w]").boundingBox();
  await p.mouse.move(edge.x + edge.width / 2, edge.y + 80);
  await p.mouse.down();
  await p.mouse.move(edge.x + edge.width / 2 + 65, edge.y + 80, { steps: 10 });
  await p.mouse.up();
  await wait();
  const sized = await notebook.boundingBox();
  assert.ok(before.width - sized.width > 60, JSON.stringify({ before, sized }));
  const grab = await notebook.locator(":scope > .title").evaluate((el) => {
    const r = el.getBoundingClientRect(),
      y = Math.floor(r.y + r.height / 2);
    for (let x = Math.floor(r.x + 90); x < r.right - 10; x++) {
      const hit = document.elementFromPoint(x, y);
      if (hit && el.contains(hit) && !hit.closest("button,input,a"))
        return { x, y };
    }
  });
  assert.ok(grab);
  await p.mouse.move(grab.x, grab.y);
  await p.mouse.down();
  await p.mouse.move(grab.x - 36, grab.y - 42, { steps: 10 });
  await p.mouse.up();
  await wait();
  const after = await notebook.boundingBox();
  assert.ok(
    sized.x - after.x >= 35 && sized.y - after.y >= 41,
    JSON.stringify({ sized, after }),
  );
  assert.equal(await guest(), id);
  await restore();
  assert.deepEqual(await notebook.boundingBox(), after);
  console.log(
    "PASS detach, resize, move and restore free windows",
    JSON.stringify(after),
  );
  const next = await guest();
  await menu(".classFree");
  await divider.waitFor();
  await menu("[data-preset=right]");
  const bar = q(".classDivider[data-axis=x]");
  await bar.press("ArrowLeft");
  await bar.press("ArrowLeft");
  await wait();
  const saved = await notebook.boundingBox();
  await note.click();
  await key("Alt+4");
  await q(".reviewPage").waitFor();
  await key("Control+w");
  await divider.waitFor();
  await wait();
  assert.deepEqual(await notebook.boundingBox(), saved);
  assert.equal(await guest(), next);
  await restore();
  await divider.waitFor();
  assert.deepEqual(await notebook.boundingBox(), saved);
  console.log(
    "PASS review, rejoin and restore adjusted tiles",
    JSON.stringify(saved),
  );
});
