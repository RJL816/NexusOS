const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
launch(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    menu = (name) => q('header [data-system-menu="' + name + '"]'),
    key = (s) => p.keyboard.press(s);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  p.setDefaultTimeout(5000);
  const click = (sel) => q(sel).click();
  const center = async (loc) => {
    const b = await loc.boundingBox();
    return [b.x + b.width / 2, b.y + b.height / 2];
  };
  const expectFocus = (sel) =>
    p.waitForFunction((s) => document.activeElement.matches(s), sel);
  await resize(1380, 862);
  await key("Control+F2");
  await q('.shellRows[data-section="Nexus OS"]').waitFor();
  await key("ArrowRight");
  await q('.shellRows[data-section="文件"]').waitFor();
  await key("ArrowDown");
  await expectFocus(".shellRows>button:first-child");
  await key("Enter");
  await q(".win.front[data-app=notes]").waitFor();
  await menu("文件").click();
  const branch = q(".barMenu > button[aria-haspopup=menu]");
  assert.ok(await branch.isEnabled());
  await branch.focus();
  await key("ArrowRight");
  await expectFocus(".recentBranch button");
  await shot("interior-menu-branch");
  await key("Escape");
  await expectFocus(".barMenu>button[aria-haspopup=menu]");
  assert.ok(await branch.isVisible());
  await key("Escape");
  assert.equal(await q(".menu").count(), 0);
  await menu("文件").click();
  await menu("查看").hover();
  await q('.shellRows[data-section="查看"]').waitFor();
  await key("ArrowRight");
  await q('.shellRows[data-section="窗口"]').waitFor();
  await key("Escape");
  // Press, drag across the menu bar, and release directly over the chosen command.
  await p.mouse.move(...(await center(menu("查看"))));
  await p.mouse.down();
  await p.mouse.move(...(await center(menu("文件"))), { steps: 6 });
  await q('.barMenu[data-section="文件"]').waitFor();
  const folder = q(".barMenu").getByText("新建文件夹", { exact: true });
  await p.mouse.move(...(await center(folder)), { steps: 4 });
  await p.mouse.up();
  const form = q(".systemDialog");
  await form.waitFor();
  assert.equal(await form.getAttribute("aria-modal"), "true");
  const box = form.locator("input");
  await expectFocus(".dialog input");
  await box.fill("   ");
  assert.ok(await form.locator(".primary").isDisabled());
  await key("Enter");
  assert.ok(await form.isVisible());
  await box.fill("实验记录 2027");
  await p.mouse.click(39, 100);
  assert.equal(await box.inputValue(), "实验记录 2027");
  await key("Tab");
  await expectFocus(".systemDialog button:not(.primary)");
  await key("Tab");
  await expectFocus(".systemDialog button.primary");
  await key("Tab");
  await expectFocus(".systemDialog input");
  await shot("interior-ask");
  await key("Escape");
  await menu("帮助").click();
  const lookup = q(".menuSearch input");
  await lookup.fill("全局搜索");
  await lookup.evaluate((input) =>
    input.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        keyCode: 229,
        isComposing: true,
        bubbles: true,
      }),
    ),
  );
  assert.equal(await lookup.inputValue(), "全局搜索");
  await key("Escape");
  assert.equal(await lookup.inputValue(), "");
  await lookup.fill("查看 边栏");
  await shot("interior-commands");
  await key("Enter");
  await q(".win.front [data-toggle-sidebar][aria-expanded=false]")
    .first()
    .waitFor();
  await key("Control+Shift+s");
  await q(".win.front [data-toggle-sidebar][aria-expanded=true]")
    .first()
    .waitFor();
  await key("Control+Shift+/");
  const guide = q(".shortcutGuide");
  await guide.waitFor();
  await guide.locator("input").fill("Ctrl Shift");
  assert.ok((await guide.locator("dt").count()) >= 5);
  assert.equal(await guide.getByText("最小化窗口").count(), 0);
  await key("Escape");
  assert.equal(await guide.locator("input").inputValue(), "");
  await shot("interior-keys");
  await key("Escape");
  await guide.waitFor({ state: "hidden" });
  await menu("app").click();
  await q(".shellRows").getByText("关闭笔记", { exact: true }).click();
  await key("Control+Shift+t");
  await q(".win.front[data-app=notes]").waitFor();
  for (const width of [850, 1030, 1360]) {
    await resize(width, width === 850 ? 565 : 800);
    for (const name of ["Nexus OS", "app", "文件", "查看", "窗口", "帮助"]) {
      await menu(name).click();
      const b = await q(".shellRows").boundingBox();
      assert.ok(b);
      const ok = await p.evaluate(
        ({ x, y, width, height }) =>
          x >= 0 &&
          y >= 28 &&
          y + height <= innerHeight + 1 &&
          x + width <= innerWidth + 1,
        b,
      );
      assert.ok(ok, JSON.stringify({ name, width, b }));
      await key("Escape");
    }
    assert.ok(
      await q("header").evaluate(
        (el) =>
          el.scrollWidth <= el.clientWidth + 1 &&
          [...el.querySelectorAll("[data-system-menu]")].every(
            (b) => b.getBoundingClientRect().bottom <= 34,
          ),
      ),
    );
  }
  assert.deepEqual(errors, []);
  console.log(
    "Passed menu tracking, recent documents, keyboard search, dialogs, shortcuts, widths.",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
