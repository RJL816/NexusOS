const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
launch(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s),
    click = (s) => q(s).click();
  const wait = (t) => p.waitForTimeout(t),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  p.setDefaultTimeout(6000);
  await resize(1290, 790);
  const folder = q(".deskFile[data-file=docs]");
  const open = async () => {
    await folder.click({ button: "right" });
    await q(".shellRows").getByText("更换文件夹颜色", { exact: true }).click();
    await q(".hues").waitFor();
  };
  await open();
  await key("ArrowRight");
  assert.equal(await q(".hues :focus").getAttribute("title"), "紫色");
  await shot("interior-folder");
  await key("Escape");
  await open();
  assert.equal(await q(".hues :focus").getAttribute("title"), "蓝色");
  await key("ArrowLeft");
  await key("Enter");
  await open();
  assert.equal(
    await q(".hues [aria-pressed=true]").getAttribute("title"),
    "青色",
  );
  await click(".restoreHue");
  await click("header .controlToggle");
  await q(".controls").waitFor();
  await q(".toggles button").first().focus();
  await key("ArrowDown");
  assert.match(await q(".toggles :focus").innerText(), /桌面组件/);
  const range = q(".controls input[type=range]");
  await range.focus();
  await key("Home");
  assert.equal(await range.inputValue(), "0");
  const initial = await range.boundingBox();
  await p.mouse.move(initial.x + 8, initial.y + initial.height / 2);
  await p.mouse.down();
  await p.mouse.move(
    initial.x + initial.width * 0.74,
    initial.y + initial.height / 2,
    { steps: 6 },
  );
  assert.ok(+(await range.inputValue()) > 50);
  await key("Escape");
  await p.mouse.up();
  await wait(100);
  assert.equal(await range.inputValue(), "0");
  await range.click({
    position: { x: Math.round(initial.width * 0.64), y: 12 },
  });
  const chosen = +(await range.inputValue());
  assert.ok(chosen > 42 && chosen < 77);
  await key("Escape");
  await click("header .controlToggle");
  assert.equal(+(await range.inputValue()), chosen);
  await shot("interior-controls");
  await q(".quickRow").getByText("专注计时").click();
  await q(".focusPanel").waitFor();
  await key("Escape");
  await click("header .status");
  await q(".agenda").waitFor();
  await key("Escape");
  await click(".dock [data-dock-id=files]");
  await click(".dock [data-dock-id=notes]");
  await q(".front .lights button:last-child").click({ button: "right" });
  await click("[data-place=pair]");
  const grip = q(".spaceGrip");
  await grip.waitFor();
  const start = await grip.boundingBox();
  await p.mouse.move(start.x + 5, start.y + 120);
  await p.mouse.down();
  await p.mouse.move(start.x + 105, start.y + 120, { steps: 6 });
  await wait(100);
  assert.ok((await grip.boundingBox()).x > start.x + 80);
  await key("Escape");
  await p.mouse.up();
  await wait(120);
  assert.ok(Math.abs((await grip.boundingBox()).x - start.x) < 2);
  assert.deepEqual(errors, []);
  console.log(
    "Verified palette preview, control navigation, slider rollback and persistence, popovers, split cancellation",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
