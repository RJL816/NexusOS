const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
launch(async (p, shot, resize) => {
  p.setDefaultTimeout(5200);
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s),
    front = q(".win.front");
  const press = async (text) =>
    front.locator(".side").getByText(text, { exact: true }).click();
  const menu = async (id) => q('.dock [data-dock-id="' + id + '"]').click();
  const current = () =>
    front.locator(".systemPreferences").getAttribute("data-page");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  const wait = (v = 170) => p.waitForTimeout(v);
  const checkWidth = async (selector) => {
    const loc = front.locator(selector);
    await loc.first().waitFor();
    const overflow = await loc.evaluateAll((nodes) =>
      nodes
        .map((n) => [n.className, n.clientWidth, n.scrollWidth])
        .filter(([, client, scroll]) => scroll > client + 2),
    );
    assert.deepEqual(overflow, [], selector + JSON.stringify(overflow));
  };
  await resize(1320, 840);
  await key("Control+,");
  await front.locator(".prefs").waitFor();
  await press("AI 模型");
  assert.equal(await current(), "1");
  await press("数据与应用");
  assert.equal(await current(), "2");
  await key("Alt+ArrowLeft");
  assert.equal(await current(), "1");
  await key("Alt+ArrowLeft");
  assert.equal(await current(), "0");
  await front.getByTitle("前进 (Alt + →)").click();
  assert.equal(await current(), "1");
  await key("Control+f");
  const lookup = front.locator(".searchPreference input");
  assert.ok(await lookup.evaluate((n) => n === document.activeElement));
  await lookup.fill("Dock");
  await key("ArrowDown");
  await shot("interior-preference-find");
  await key("Enter");
  assert.equal(await current(), "0");
  const highlighted = front.locator(".prefs [data-found]");
  await highlighted.waitFor();
  assert.match(await highlighted.innerText(), /放大图标/);
  assert.equal(
    await front.getByLabel("放大图标").getAttribute("aria-pressed"),
    "true",
  );
  await key("Control+Shift+s");
  assert.ok(await lookup.isHidden());
  await key("Control+f");
  await lookup.waitFor();
  await lookup.fill("更新");
  await key("Enter");
  await front.locator(".osUpdates").waitFor();
  assert.equal(await current(), "3");
  await front.locator(".shortcutPref").click();
  await q(".shortcutGuide").waitFor();
  await key("Escape");
  await press("桌面与外观");
  await front.locator(".prefs").evaluate((node) => (node.scrollTop = 0));
  await shot("interior-settings");
  await front.getByLabel("深色窗口", { exact: true }).click();
  await q(".desktop.dark").waitFor();
  await shot("interior-preference-dark");
  await resize(930, 660);
  await key("Control+Alt+ArrowLeft");
  await front.locator("[data-toggle-sidebar][aria-expanded=false]").waitFor();
  await key("Control+f");
  await lookup.waitFor();
  await lookup.fill("备份");
  for (let i = 0; i < 8; i++) {
    await key("Tab");
    assert.ok(await front.locator(".side :focus").count());
  }
  await lookup.focus();
  await shot("interior-settings-compact");
  await key("Enter");
  assert.equal(await current(), "2");
  assert.ok(await lookup.isHidden());
  await checkWidth(".prefs, .prefPage, .preferenceBar");
  await key("Control+Shift+s");
  await press("桌面与外观");
  await checkWidth(".prefs, .dockPreferences, .wallpapers");
  await key("Control+Shift+s");
  await key("Escape");
  assert.ok(await lookup.isHidden());
  await key("Control+w");
  await resize(1380, 810);
  await menu("tools");
  await press("文本与 JSON");
  const input = front.locator("textarea").first(),
    output = front.locator("textarea").last();
  await input.fill('{"n":14}');
  await front.getByText("美化 JSON").click();
  assert.match(await output.inputValue(), /"n": 14/);
  await press("Markdown");
  await input.fill("### 模型训练");
  await press("文本与 JSON");
  assert.match(await output.inputValue(), /"n": 14/);
  await input.fill("{oops}");
  await front.getByText("美化 JSON").click();
  assert.equal(await output.getAttribute("aria-invalid"), "true");
  assert.ok(await front.getByText("保存", { exact: true }).isDisabled());
  await press("Markdown");
  assert.equal(await input.inputValue(), "### 模型训练");
  await press("ZIP 打包");
  await key("Control+f");
  const filter = front.getByLabel("筛选打包文件");
  await filter.fill("指南");
  await front.getByText("全选", { exact: true }).click();
  await filter.fill("");
  assert.equal(await front.locator(".packItems input:checked").count(), 1);
  await shot("interior-pack");
  await resize(920, 630);
  await key("Control+Alt+ArrowRight");
  for (const tool of [
    "图片转换",
    "文本与 JSON",
    "Markdown",
    "ZIP 打包",
    "PDF 合并与提取",
    "Word 转笔记",
  ]) {
    await key("Control+Shift+s");
    await press(tool);
    await checkWidth(".toolBody, .toolSheet, .toolTop");
    assert.ok(await front.locator(".side").isHidden());
  }
  await key("Control+w");
  await menu("tasks");
  await key("Control+Alt+ArrowRight");
  await wait();
  const date = front.locator(".dayDetail span"),
    today = await date.innerText();
  await front.getByTitle("后一天", { exact: true }).click();
  assert.notEqual(await date.innerText(), today);
  await front.getByTitle("前一天", { exact: true }).click();
  assert.equal(await date.innerText(), today);
  const taskEntry = front.locator(".schedule form input");
  await taskEntry.fill("未完成的课题");
  await key("Control+Shift+s");
  await p.waitForFunction(() =>
    document.activeElement.matches(".schedule .side button"),
  );
  await p.keyboard.type("test");
  await key("Tab");
  assert.ok(await front.locator(".side :focus").count());
  await shot("interior-day-compact");
  await key("Escape");
  assert.ok(await front.locator(".side").isHidden());
  await p.waitForFunction(() =>
    document.activeElement.matches(".schedule form input"),
  );
  assert.equal(await taskEntry.inputValue(), "未完成的课题");
  assert.ok(
    await front
      .locator(".schedule")
      .evaluate(
        (el) =>
          Math.abs(
            el.clientHeight - el.querySelector("section").clientHeight,
          ) <= 2,
      ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed settings history and navigation, compact sidebars, isolated converter drafts, archive selection and agenda",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
