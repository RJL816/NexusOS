const assert = require("node:assert/strict");
require("./launch.cjs")(async (page, shot, resize, app) => {
  const q = (s) => page.locator(s);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await resize(1380, 860);
  assert.notEqual(
    (
      await app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].getBackgroundColor(),
      )
    ).toLowerCase(),
    "#16396d",
  );
  await q("#startup").waitFor({ state: "detached" });
  await page.keyboard.press("Control+n");
  await q(".front textarea.write").fill("启动测试保留最近的工作");
  await page.waitForTimeout(300);
  // Only gate the isolated test's database open. No app startup delay.
  await page.addInitScript(() => {
    const mode = sessionStorage.getItem("test-open");
    sessionStorage.removeItem("test-open");
    if (!mode) return;
    const open = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...args) {
      IDBFactory.prototype.open = open;
      if (mode === "abort") throw Error("测试磁盘暂不可用");
      const request = open.apply(this, args);
      request.addEventListener(
        "success",
        (e) => {
          e.stopImmediatePropagation();
          window.resumeOpen = () => request.onsuccess?.(e);
        },
        { capture: true, once: true },
      );
      return request;
    };
  });
  await page.evaluate(() => sessionStorage.setItem("test-open", "slow"));
  await page.reload();
  await page.waitForFunction(() => !!window.resumeOpen);
  await q("#startup").waitFor();
  await page.waitForTimeout(580);
  assert.equal(await q(".desktop").count(), 0);
  assert.equal(await q("#startActions").isVisible(), false);
  assert.ok(
    await q("#startup img").evaluate((e) => e.complete && e.naturalWidth > 0),
  );
  assert.notEqual(
    await page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    "rgb(22, 57, 109)",
  );
  await shot("day-opening");
  await page.evaluate(() => window.resumeOpen());
  await q(".desktop .dock").waitFor();
  await q("#startup").waitFor({ state: "detached" });
  await page.evaluate(() => sessionStorage.setItem("test-open", "abort"));
  await page.reload();
  await q('#startup[data-issue="error"]').waitFor();
  assert.match(await q("#startReason").innerText(), /测试磁盘暂不可用/);
  assert.equal(await q(".desktop").count(), 0);
  await shot("day-start-retry");
  await q("#startRetry").click();
  await q(".desktop .dock").waitFor();
  await q("#startup").waitFor({ state: "detached" });
  await q(".resumeEntry").first().click();
  assert.equal(
    await q(".front textarea.write").inputValue(),
    "启动测试保留最近的工作",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS native color, slow and failed IndexedDB initialization, retry and existing workspace",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
