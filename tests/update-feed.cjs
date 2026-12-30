// Explicitly use a packaged copy in a disposable profile after publication.
// Only the public metadata is requested. No installer is launched.
const assert = require("node:assert/strict");
const { version } = require("../package.json");
if (!process.argv.includes("--packaged")) throw Error("Use --packaged");
require("./launch.cjs")(async (page, shot) => {
  const api = (name) => page.evaluate((name) => window.desktop("update:" + name), name);
  const initial = await api("state");
  assert.equal(initial.currentVersion, version);
  assert.equal(initial.status, "idle");
  await page.locator('.dock [aria-label="设置"]').click();
  await page.locator(".front .side").getByText("关于", {exact:true}).click();
  await page.locator(".osUpdates button.primary").click();
  await page.waitForFunction(async () =>
    !["idle","checking"].includes((await window.desktop("update:state")).status),
    null,{timeout:65000});
  const result = await api("state");
  await shot("update-verified");
  console.log(result);
  assert(["current","available"].includes(result.status));
  console.log("PASS live stable feed from packaged app",version);
});
