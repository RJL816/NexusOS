const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
launch(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s);
  p.setDefaultTimeout(5300);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  const front = q(".win.front"),
    green = front.locator(".lights button:last-child");
  const dock = (id) => q('.dock [data-dock-id="' + id + '"]').click();
  const wait = (n) => p.waitForTimeout(n);
  const frame = (selector) =>
    q(selector).evaluate((el) => [
      el.offsetLeft,
      el.offsetTop,
      el.offsetWidth,
      el.offsetHeight,
    ]);
  const point = async (loc, dx = 0, dy = 0) => {
    const b = await loc.boundingBox();
    assert.ok(b);
    return [b.x + b.width / 2 + dx, b.y + b.height / 2 + dy];
  };
  const drag = async (locator, dx, dy, cancel = false) => {
    const [x, y] = await point(locator);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 7 });
    await wait(70);
    if (cancel) await key("Escape");
    await p.mouse.up();
    await wait(120);
    assert.ok(!(await p.locator("body.moving").count()));
  };
  await resize(1460, 930);
  await dock("files");
  const side = front.locator(".side"),
    handle = front.locator(".sidebarGrip");
  const width = () => side.evaluate((el) => el.offsetWidth);
  await handle.waitFor();
  await wait(230);
  const before = await width();
  await drag(handle, 47, 0);
  const wider = await width();
  assert.ok(
    Math.abs(wider - before - 47) < 2,
    JSON.stringify({ wider, before }),
  );
  await drag(handle, -35, 0, true);
  assert.equal(await width(), wider);
  await key("Control+Shift+s");
  await handle.waitFor({ state: "hidden" });
  await key("Control+Shift+s");
  await handle.waitFor();
  assert.equal(await width(), wider);
  await key("Control+w");
  await dock("files");
  await handle.waitFor();
  assert.equal(await width(), wider);
  await handle.focus();
  await key("Shift+ArrowLeft");
  assert.equal(await width(), wider - 24);
  await handle.dblclick();
  await wait(130);
  assert.equal(await width(), before);
  const saved = await frame(".win.front");
  await drag(front.locator(".title"), -80, 44, true);
  assert.deepEqual(await frame(".win.front"), saved);
  await drag(front.locator("[data-edge=se]"), -122, -45, true);
  assert.deepEqual(await frame(".win.front"), saved);
  await dock("notes");
  await wait(210);
  const appFrame = await frame(".win.front");
  await green.focus();
  await key("ArrowDown");
  await q(".arrangePanel").waitFor();
  await q(".arrangePanel [data-place=pair]").hover();
  await q(".guidePane").first().waitFor();
  assert.equal(await q(".guidePane").count(), 2);
  await shot("interior-pair-preview");
  await q(".arrangePanel [data-place=pair]").click();
  await q(".spaceGrip").waitFor();
  const left = await frame(".win.front"),
    right = await frame(".win[data-app=files]");
  assert.equal(left[0], 2);
  assert.equal(right[0] - left[0] - left[2], 4);
  assert.equal(left[1], right[1]);
  assert.equal(left[3], right[3]);
  await shot("interior-pair");
  await green.click({ button: "right" });
  await q(".arrangePanel [data-place=undo]").click();
  assert.deepEqual(await frame(".win.front"), appFrame);
  assert.deepEqual(await frame(".win[data-app=files]"), saved);
  for (const corner of ["nw", "ne", "se", "sw"]) {
    await green.click({ button: "right" });
    const dest = q(".arrangePanel [data-place=" + corner + "]");
    await dest.hover();
    const anticipated = await frame(".guidePane");
    await dest.click();
    assert.deepEqual(await frame(".win.front"), anticipated);
  }
  await green.click({ button: "right" });
  await q(".arrangePanel [data-place=full]").click();
  await green.click({ button: "right" });
  await q(".arrangePanel [data-place=center]").click();
  await green.focus();
  await key("ArrowDown");
  await p.waitForFunction(() =>
    document.activeElement.matches(".arrangePicks button"),
  );
  await key("ArrowRight");
  assert.equal(await q(":focus").getAttribute("data-place"), "right");
  await key("Escape");
  assert.equal(await q(".placementGuide,.arrangePanel").count(), 0);
  assert.equal(await q(":focus").getAttribute("aria-label"), "进入全屏");
  await dock("board");
  await key("Control+o");
  const pick = q(".docMenu");
  await pick.waitFor();
  await resize(845, 580);
  assert.ok(
    await pick.evaluate(
      (el) =>
        Math.abs(
          el.getBoundingClientRect().top -
            document
              .querySelector(".win.front [data-document-picker]")
              .getBoundingClientRect().bottom -
            6,
        ) < 2,
    ),
  );
  await pick.locator("input").fill("没有这张画布");
  assert.ok(await pick.locator(".noPick").isVisible());
  await key("Escape");
  assert.equal(await pick.locator("input").inputValue(), "");
  await key("Escape");
  await p.waitForFunction(() => document.activeElement.matches(".docPick"));
  await key("Control+o");
  await q(".pickNew button").click();
  await pick.waitFor({ state: "hidden" });
  await key("Control+o");
  assert.equal(await q(".pickOption").count(), 2);
  await key("End");
  const expected = await q(
    ".pickOption[aria-selected=true] .flex[title] > div",
  ).textContent();
  await key("Enter");
  assert.equal(
    await front.locator("[data-document-picker] option:checked").textContent(),
    expected,
  );
  assert.deepEqual(errors, []);
  console.log(
    "Verified window move and resize cancellation, sidebar memory, pair preview, restore, corners and document menus",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
