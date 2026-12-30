const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  await resize(1380, 830);
  const canvas = p.locator(".canvas"),
    card = p.locator(".card").first();
  const position = () =>
    card.evaluate((c) => [parseFloat(c.style.left), parseFloat(c.style.top)]);
  const open = async () => {
    await p.locator('.dock [aria-label="无限画布"]').click();
    await canvas.waitFor();
    await p.waitForTimeout(280);
  };
  await open();
  const first = await position();
  const r = await card.locator(".line").first().boundingBox();
  await p.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    window.workspaceWrites = 0;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === "workspace") window.workspaceWrites++;
      return put.call(this, value, key);
    };
  });
  await p.mouse.move(r.x + 14, r.y + 12);
  await p.mouse.down();
  await p.mouse.move(r.x + 90, r.y + 69, { steps: 32 });
  await p.waitForTimeout(180);
  const moved = await position();
  assert.deepEqual(moved, [first[0] + 76, first[1] + 57]);
  assert.equal(await p.evaluate(() => window.workspaceWrites), 0);
  await p.mouse.up();
  await p.waitForTimeout(200);
  assert.deepEqual(await position(), moved);
  assert.equal(await p.evaluate(() => window.workspaceWrites), 1);
  await p.getByTitle("撤销", { exact: true }).click();
  assert.deepEqual(await position(), first);
  await p.getByTitle("重做", { exact: true }).click();
  assert.deepEqual(await position(), moved);
  await p.waitForTimeout(160);
  await p.reload();
  await open();
  assert.deepEqual(await position(), moved);
  console.log(
    "PASS 32 pointer moves, one workspace write, undo, redo and reload",
  );
  await p.keyboard.press("Control+w");
  await p.locator('.dock [aria-label="文件"]').click();
  const firstRow = p.locator(".fileRow button[data-file]").first();
  await firstRow.focus();
  await p.keyboard.press("Space");
  await p.locator(".peek").waitFor();
  await p.keyboard.press("ArrowRight");
  await p.keyboard.press("Escape");
  assert.equal(
    await p.evaluate(() => document.activeElement.dataset.file),
    "lab",
  );
  console.log("PASS file preview group and focus restoration");
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
