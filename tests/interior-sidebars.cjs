// The right-hand PDF sidebar is covered separately in handout.cjs.
const assert = require("node:assert/strict");
const launch = require("./launch.cjs");

launch(async (page, _shot, resize) => {
  await resize(1440, 900);
  const apps = [
    "files",
    "tasks",
    "tools",
    "settings",
    "notebook",
    "research",
    "notes",
  ];
  const key = (combo) => page.keyboard.press(combo);
  const grip = page.locator(".front .sidebarGrip");
  const saved = new Map();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const open = async (app) => {
    await page.locator('.dock [data-dock-id="' + app + '"]').click();
    await page.locator('.win.front[data-app="' + app + '"]').waitFor();
    await grip.waitFor();
    await page.waitForFunction(() => {
      const el = document.querySelector(".front .sidebarGrip");
      if (!el?.offsetWidth) return false;
      const box = el.getBoundingClientRect();
      return (
        document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        ) === el
      );
    });
  };
  const waitWidth = async (width) => {
    await page.waitForFunction((value) => {
      const el = document.querySelector(".front .sidebarGrip");
      return (
        !!el?.offsetWidth && Number(el.getAttribute("aria-valuenow")) === value
      );
    }, width);
  };
  const close = async () => {
    await key("Control+w");
    await page.locator(".win.front").waitFor({ state: "hidden" });
  };
  for (const app of apps) {
    await open(app);
    const [min, initial, max] = await grip.evaluate((el) =>
      ["aria-valuemin", "aria-valuenow", "aria-valuemax"].map((a) =>
        Number(el.getAttribute(a)),
      ),
    );
    assert.ok(max > min + 24, app + " has room to resize");
    await grip.focus();
    await key("Home");
    await waitWidth(min);
    await key("End");
    await waitWidth(max);
    await key("Shift+ArrowLeft");
    await waitWidth(max - 24);
    await key("Control+Shift+s");
    await grip.waitFor({ state: "hidden" });
    await key("Control+Shift+s");
    await waitWidth(max - 24);
    saved.set(app, { width: max - 24, initial });
    await close();
  }
  await page.reload();
  await page.locator(".dock").waitFor();
  for (const [app, { width, initial }] of saved) {
    await open(app);
    await waitWidth(width);
    await grip.dblclick();
    await waitWidth(initial);
    console.log("PASS remembered and reset", app, width, initial);
    await close();
  }
  assert.deepEqual(errors, []);
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
