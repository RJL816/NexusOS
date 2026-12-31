const assert = require("node:assert/strict");
const launch = require("./launch.cjs");
launch(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    btn = (id) => q('.dock [data-dock-id="' + id + '"]'),
    grid = (id) => q("#shelf-" + id);
  const key = (k) => p.keyboard.press(k);
  const pins = () =>
    q(".dock [data-pinned]").evaluateAll((els) =>
      els.map((el) => el.dataset.dockId),
    );
  const focus = (id) =>
    p.waitForFunction(
      (id) => document.activeElement?.dataset.dockId === id,
      id,
      { timeout: 3000 },
    );
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const stable = async () => {
    await p.mouse.move(340, 205);
    await p.waitForTimeout(340);
  };
  const mid = async (el) => {
    const b = await el.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const width = async (id) => (await btn(id).boundingBox()).width;
  const size = () =>
    q(".dockSizer").evaluate((el) => Number(el.getAttribute("aria-valuenow")));
  const context = async (id) => {
    await btn(id).click({ button: "right" });
    await q(".dockActions").waitFor();
  };
  const drag = async (id, to, cancel = false) => {
    await stable();
    const [x, y] = await mid(btn(id));
    const dest = typeof to === "string" ? await mid(btn(to)) : [x, y + to];
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(...dest, { steps: 10 });
    await q('.dock[data-gesture="sort"]').waitFor();
    if (cancel) await key("Escape");
    await p.mouse.up();
    await stable();
    assert.equal(await q(".dock[data-gesture]").count(), 0);
  };
  const checkHitRegions = async () => {
    const issues = await q(".dock button").evaluateAll((icons) =>
      icons.flatMap((el) => {
        const r = el.getBoundingClientRect(),
          glyph = el.querySelector(".appMark").getBBox();
        const center = document.elementFromPoint(
          r.x + r.width / 2,
          r.y + r.height / 2,
        );
        if (
          glyph.width <= 8 ||
          glyph.height <= 8 ||
          r.x < 0 ||
          r.right > innerWidth ||
          !el.contains(center)
        )
          return [el.dataset.dockId];
        return [];
      }),
    );
    assert.deepEqual(issues, []);
  };
  await resize(1440, 900);
  await stable();
  const initial = await pins(),
    rest = await width("research");
  assert.ok(initial.includes("notes"));
  await checkHitRegions();
  await btn("research").hover();
  await p.waitForTimeout(415);
  assert.ok((await width("research")) > rest * 1.28);
  await checkHitRegions();
  assert.equal(
    await btn("research")
      .locator(".dockName")
      .evaluate((el) => +getComputedStyle(el).opacity),
    1,
  );
  await shot("dock-hover");
  await stable();
  assert.ok(Math.abs((await width("research")) - rest) < 0.1);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await btn("research").hover();
  await p.waitForTimeout(180);
  assert.equal(await width("research"), rest);
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await stable();
  console.log(
    "Illustrations, hit regions, hover labels and reduced motion passed",
  );
  await btn("notes").click({ modifiers: ["Control"] });
  await q(".dockActions .appMenuTitle").waitFor();
  assert.equal(await q(".win").count(), 0);
  await key("Escape");
  await stable();
  await p.mouse.move(...(await mid(btn("notes"))));
  await p.mouse.down();
  await q(".dockActions .appMenuTitle").waitFor({ timeout: 2300 });
  await p.mouse.up();
  await key("Escape");
  await stable();
  assert.equal(await q(".win").count(), 0);
  await p.mouse.move(...(await mid(btn("notes"))));
  await p.mouse.down();
  await key("Escape");
  await p.waitForTimeout(535);
  await p.mouse.up();
  assert.equal(await q(".win,.dockActions").count(), 0);
  await stable();
  await key("Control+F3");
  await focus("files");
  await key("End");
  await focus("bin");
  await key("ArrowRight");
  await focus("files");
  await key("ArrowRight");
  await key("ArrowRight");
  await focus(initial[0]);
  await key("ArrowUp");
  await q(".dockActions button:focus").waitFor();
  await key("End");
  await key("Escape");
  await focus(initial[0]);
  await key("Shift+ArrowRight");
  await focus(initial[0]);
  assert.deepEqual((await pins()).slice(0, 2), [initial[1], initial[0]]);
  await key("Shift+ArrowLeft");
  assert.deepEqual(await pins(), initial);
  await key("Escape");
  console.log("Focus, menu return and keyboard sorting passed");
  await drag("notes", "tasks", true);
  assert.deepEqual(await pins(), initial);
  await drag("notes", "tasks");
  const sorted = await pins();
  assert.equal(sorted.indexOf("notes"), initial.indexOf("tasks"));
  assert.equal(await q(".win").count(), 0);
  await drag("tools", -125);
  assert.ok(!(await pins()).includes("tools"));
  const divider = q(".dockSizer"),
    original = await size();
  const [x, y] = await mid(divider);
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x, y - 13, { steps: 6 });
  await p.mouse.up();
  await stable();
  const grown = await size();
  assert.ok(grown > original);
  const saved = await pins();
  await p.waitForTimeout(480);
  await p.reload();
  await q(".dock").waitFor();
  await stable();
  assert.deepEqual(await pins(), saved);
  assert.equal(await size(), grown);
  await divider.dblclick();
  await stable();
  assert.equal(await size(), original);
  await divider.click({ button: "right" });
  await q(".dockActions").getByText("程序坞设置…").click();
  await q(".dockPreferences").waitFor();
  const zoom = q('.dockPreferences [aria-label="放大图标"]');
  assert.equal(await zoom.getAttribute("aria-pressed"), "true");
  await zoom.click();
  assert.equal(await zoom.getAttribute("aria-pressed"), "false");
  const slider = q('.dockPreferences input[type="range"]');
  const [sx, sy] = await mid(slider);
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  await p.mouse.move(sx + 48, sy, { steps: 6 });
  assert.equal(await q(".dock[data-size-preview]").count(), 1);
  assert.ok((await size()) > original);
  const preview = await size();
  await p.mouse.up();
  await stable();
  assert.equal(await q(".dock[data-size-preview]").count(), 0);
  assert.equal(await size(), preview);
  await q(".dockAutomatic").click();
  assert.equal(await size(), original);
  await q(".dockPreferences").getByText("恢复默认").click();
  assert.equal(await zoom.getAttribute("aria-pressed"), "true");
  assert.deepEqual(await pins(), initial);
  await key("Control+w");
  await key("Control+k");
  await q(".search input").fill("> dock");
  await key("Enter");
  await q(".dockPreferences").waitFor();
  await key("Control+w");
  console.log(
    "Pointer sort, cancel, remove, size, persistence and preferences passed",
  );
  await btn("launch").click();
  const find = q(".launchPanel input");
  await p.waitForTimeout(235);
  const origin = await find.boundingBox();
  assert.ok(
    await q("#shelfApps").evaluate((el) => el.scrollHeight <= el.clientHeight),
    "no clipped rows or phantom scrollbar",
  );
  await find.fill("missingapp");
  await q(".launchPanel [role=status]").waitFor();
  assert.equal((await find.boundingBox()).y, origin.y);
  await find.fill("LaTeX");
  assert.equal((await find.boundingBox()).y, origin.y);
  assert.equal(await q("#shelfApps button").count(), 1);
  assert.ok(await grid("research").isVisible());
  await find.fill("Jupyter");
  assert.ok(await grid("notebook").isVisible());
  await find.fill("B站");
  assert.ok(await grid("lecture").isVisible());
  await key("ArrowDown");
  await key("Shift+F10");
  await q(".shelfActions button:focus").waitFor();
  await key("Tab");
  await key("Enter");
  assert.ok((await pins()).includes("lecture"));
  await find.fill("");
  await grid("insight").click({ button: "right" });
  await q(".shelfActions").waitFor();
  const pt = await mid(grid("files"));
  await p.mouse.click(...pt);
  await q(".shelfActions").waitFor({ state: "hidden" });
  assert.ok(await find.isVisible());
  assert.equal(await q('.win[data-app="files"]').count(), 0);
  await q(".shelfEdit").click();
  await grid("insight").click();
  assert.ok((await pins()).includes("insight"));
  await shot("dock-edit");
  await grid("lecture").click();
  await grid("insight").click();
  assert.deepEqual(await pins(), initial);
  await key("Escape");
  assert.ok(await find.isVisible());
  await find.fill("备忘录");
  await key("Enter");
  await q(".win.front[data-app=notes]").waitFor();
  await context("notes");
  await q(".dockActions").getByText("从程序坞移除").click();
  assert.ok(!(await pins()).includes("notes"));
  assert.ok(await btn("notes").isVisible());
  await context("notes");
  await q(".dockActions").getByText("关闭窗口").click();
  await btn("notes").waitFor({ state: "detached" });
  await btn("launch").click();
  await grid("notes").click();
  await btn("notes").waitFor();
  await drag("notes", "notebook");
  assert.equal((await pins()).indexOf("notes"), initial.indexOf("notes"));
  await key("Control+w");
  await q(".win").waitFor({ state: "hidden" });
  console.log(
    "Search, context dismissal, pinned/live items and pinning by drag passed",
  );
  await stable();
  await key("Control+Alt+d");
  await q("[data-dock-hide]").waitFor();
  const hidden = () =>
    p.waitForFunction(
      () =>
        document.querySelector(".dock").getBoundingClientRect().top >=
        innerHeight,
      null,
      { timeout: 3000 },
    );
  const visible = () =>
    p.waitForFunction(
      () =>
        document.querySelector(".dock").getBoundingClientRect().bottom <=
        innerHeight,
      null,
      { timeout: 3000 },
    );
  await hidden();
  await key("Control+F3");
  await visible();
  await focus("files");
  await key("Enter");
  await q(".win.front[data-app=files]").waitFor();
  await hidden();
  await key("Control+F3");
  await visible();
  await key("Escape");
  await hidden();
  const h = await p.evaluate(() => innerHeight);
  await p.mouse.move(600, h - 1);
  await visible();
  await btn("notes").hover();
  await p.waitForTimeout(430);
  await visible();
  await stable();
  await hidden();
  await key("Control+Alt+d");
  await visible();
  await key("Control+w");
  await resize(840, 560);
  await stable();
  await btn("notes").hover();
  await p.waitForTimeout(300);
  await checkHitRegions();
  await stable();
  await q('header [aria-label="控制中心"]').click();
  await q(".controls").getByText("透明图标").click();
  await key("Escape");
  await q(".clear").waitFor();
  await stable();
  await checkHitRegions();
  await shot("dock-clear");
  assert.equal(
    await btn("board")
      .locator(".appEtched")
      .evaluate((el) => getComputedStyle(el).display),
    "inline",
  );
  assert.deepEqual(errors, []);
  console.log(
    "Auto-hide, mouse edge reveal, keyboard launch, compact size and Clear icons passed",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
