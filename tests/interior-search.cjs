const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
launch(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  p.setDefaultTimeout(6200);
  await resize(1360, 850);
  const input = q(".search input");
  const search = async (word) => {
    await key("Control+k");
    await input.fill(word);
  };
  const press = async (id) => q('.dock [data-dock-id="' + id + '"]').click();
  const current = q(".spotlight .result.sel b");
  await search("指南");
  assert.equal(await current.innerText(), "使用指南");
  await key("Alt+Enter");
  await q(".spotActions").waitFor();
  await key("End");
  await key("Home");
  await key("ArrowDown");
  assert.match(await q(".spotActions button:focus").innerText(), /快速查看/);
  await shot("interior-search");
  await key("Escape");
  await p.waitForFunction(() =>
    document.activeElement.matches(".search input"),
  );
  assert.equal(await input.inputValue(), "指南");
  await key("Control+Enter");
  await p.waitForFunction(() =>
    document.activeElement.matches('.fileRow [data-file="hello"]'),
  );
  await search("指南");
  await q(".spotMore").click();
  await q(".spotActions").getByText("快速查看", { exact: true }).click();
  await q(".peek").waitFor();
  await key("Escape");
  await input.waitFor();
  assert.equal(await input.inputValue(), "指南");
  await key("Alt+Enter");
  await q(".spotActions").getByText("分享与关联", { exact: true }).click();
  await q(".shareShield").waitFor();
  await key("Escape");
  await press("board");
  const prior = await q(".canvas [id^=card]").count();
  const cite = q("[data-reference-picker]");
  await cite.click();
  await q(".docMenu input").fill("指南");
  await shot("interior-board-reference");
  await key("Enter");
  await p.waitForFunction(
    (n) => document.querySelectorAll(".canvas [id^=card]").length === n + 1,
    prior,
  );
  await cite.focus();
  await key("ArrowDown");
  await q(".docMenu").waitFor();
  await key("Escape");
  await p.waitForFunction(() =>
    document.activeElement.matches("[data-reference-picker]"),
  );
  await key("Control+k");
  await q(".spotQuick").click();
  assert.equal(await input.inputValue(), ">");
  await key("PageDown");
  assert.ok((await q(".result.sel").getAttribute("id")) !== "spot-result-0");
  await input.fill("> 快捷键");
  await key("Enter");
  await q(".shortcutGuide").waitFor();
  await key("Escape");
  await resize(830, 540);
  await search("指南");
  await key("Alt+Enter");
  await q(".spotActions").waitFor();
  await p.waitForTimeout(190);
  assert.ok(
    await q(".spotActions").evaluate((node) => {
      const r = node.getBoundingClientRect();
      return r.top >= 8 && r.bottom <= innerHeight - 5 && r.right <= innerWidth;
    }),
  );
  await key("Escape");
  await key("Escape");
  assert.deepEqual(errors, []);
  console.log(
    "Verified result actions, reopen from preview, selection in Files, share, quick commands and canvas references",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
