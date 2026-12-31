// Send a code excerpt to an older note. Search must never silently submit to
// the newer (default) note once that destination has disappeared from the list.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);
  p.setDefaultTimeout(6500);
  const title = q(".front .noteHeading .docTitle"),
    body = q(".front textarea.write"),
    note = async (name, text) => {
      await key("Control+n");
      await title.fill(name);
      await body.fill(text);
    },
    destination = "实测 418 · 组会补充",
    guard = "实测 132 · 课堂笔记",
    before = "这里仅保留课堂的原始问题。",
    experiment = "print('compare_4091')",
    share = q(".shareSheet"),
    filter = share.locator(".shareFilter input"),
    rows = share.locator(".shareTargets button"),
    selected = share.locator(".shareTargets button[aria-pressed=true] b"),
    save = share.locator("button[type=submit]"),
    cells = q(".front .nbCell.python .cm-content");
  try {
    await resize(1080, 700);
    await note(destination, "补充复现实验");
    await note(guard, before);
    await key("Control+Shift+n");
    await cells.first().click();
    await p.keyboard.insertText("print('class_8171')");
    await q(".front [title=插入代码单元]").click();
    await cells.nth(1).click();
    await p.keyboard.insertText(experiment);
    const cellId = await q(".front .nbCell.current").getAttribute(
      "data-cell-id",
    );
    assert.ok(cellId);
    await key("Control+Shift+l");
    await share.locator("[data-action=notes]").click();
    assert.equal(await selected.innerText(), guard);
    assert.ok(
      (await share.locator("textarea").inputValue()).includes(experiment),
    );
    await share.locator(".shareFoot input").check();
    await filter.fill("不存在的笔记 932");
    assert.equal(await rows.count(), 0);
    assert.equal(await save.isDisabled(), true);
    await filter.press("Enter");
    assert.equal(await share.isVisible(), true);
    assert.equal(await selected.count(), 0);
    console.log(
      "PASS Enter with no visible destination leaves the share sheet open",
    );
    await filter.fill("实测");
    assert.equal(await rows.count(), 2);
    assert.equal(await selected.innerText(), guard);
    await filter.press("ArrowDown");
    assert.equal(await selected.innerText(), destination);
    await key("ArrowUp");
    assert.equal(await selected.innerText(), guard);
    await filter.fill("418");
    assert.equal(await rows.count(), 1);
    assert.equal(await selected.innerText(), destination);
    await shot("day-switch-share-selected");
    await filter.press("Enter");
    await share.waitFor({ state: "detached" });
    await title.waitFor();
    assert.equal(await title.inputValue(), destination);
    const text = await body.inputValue();
    assert.ok(text.startsWith("补充复现实验"));
    assert.ok(text.includes(experiment));
    assert.ok(!text.includes("class_8171"));
    const source = q(".front .noteSource button").first();
    await source.waitFor();
    await q(".front .record").filter({ hasText: guard }).click();
    assert.equal(await body.inputValue(), before);
    assert.equal(await source.count(), 0);
    console.log(
      "PASS filtering and arrow keys select the intended note; Enter saves only the requested cell and leaves the former target intact",
    );
    await key("Control+w");
    await cells.first().click();
    assert.notEqual(
      await q(".front .nbCell.current").getAttribute("data-cell-id"),
      cellId,
    );
    await key("Control+w");
    await p.reload();
    await q(".dock").waitFor();
    await key("Control+k");
    await q(".search input").fill(destination);
    await q(".search .result").filter({ hasText: destination }).first().click();
    await source.click();
    await q(".front .nbCell.current[data-cell-id='" + cellId + "']").waitFor();
    assert.equal(await cells.nth(1).innerText(), experiment);
    assert.deepEqual(errors, []);
    console.log(
      "PASS after a reload, the excerpt reopens the exact cell even when another cell was active on close",
    );
  } catch (error) {
    await shot("day-switch-share-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
