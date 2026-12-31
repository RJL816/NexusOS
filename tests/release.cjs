const { _electron } = require("playwright-core");
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
async function verify() {
  const dir = path.resolve(".tests/package-" + Date.now());
  fs.mkdirSync(dir, { recursive: true });
  const exe = path.resolve("release/win-unpacked/Nexus OS.exe");
  const app = await _electron.launch({
    executablePath: exe,
    args: ["--user-data-dir=" + dir, "--force-device-scale-factor=1"],
  });
  try {
    const p = await app.firstWindow();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.stack || e.message));
    const cfg = await app.evaluate(({ app, BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setOpacity(0);
      w.setSkipTaskbar(true);
      w.setSize(1440, 900);
      return [app.isPackaged, app.getVersion(), app.getPath("userData")];
    });
    console.log("Production", cfg);
    assert.ok(cfg[0]);
    assert.equal(cfg[1], require("../package.json").version);
    assert.equal(cfg[2].toLowerCase(), dir.toLowerCase());
    p.setDefaultTimeout(7000);
    const q = (s) => p.locator(s),
      dock = (id) => q('.dock [aria-label="' + id + '"]').click();
    const shot = async (n) => {
      await p.mouse.move(1, 400);
      await p.waitForTimeout(480);
      await p.screenshot({ path: "screenshots/" + n + ".png", scale: "css" });
    };
    await q(".dock").waitFor();
    await shot("Nexus");
    await q(".dial").click();
    await shot("Focus");
    await p.keyboard.press("Escape");
    await dock("启动台");
    await shot("Applications");
    await p.keyboard.press("Escape");
    await dock("设置");
    await shot("Settings");
    await q(".front .side").getByText("AI 模型").click();
    await q(".services").getByText("智谱 GLM").click();
    await q(".vaultState").getByText("自动保存到此设备").waitFor();
    await q('[aria-label="API Key"]').fill("TEST-ONLY-production-key");
    await q('[aria-label="API Key"]').blur();
    await q(".vaultState").getByText("已加密保存").waitFor();
    await shot("Providers");
    await q(".services").getByText("Ollama").click();
    await p.keyboard.press("Control+w");
    await dock("Nexus AI");
    await shot("Assistant");
    await p.keyboard.press("Control+w");
    await dock("科研项目");
    await q(".study table").waitFor();
    await shot("Compare");
    await q('.front [aria-label="关闭"]').click();
    await dock("无限画布");
    await q(".card").first().waitFor();
    await shot("Canvas");
    await q('.front [aria-label="关闭"]').click();
    await dock("文件");
    await shot("Files");
    const bar = q(".front .title");
    const { x, y } = await bar.boundingBox();
    await p.mouse.move(x + 210, y + 22);
    await p.mouse.down();
    await p.mouse.move(x + 260, y + 65, { steps: 6 });
    await p.mouse.up();
    assert.ok((await bar.boundingBox()).x > x + 34);
    await p.keyboard.press("Control+w");
    await q(".win").waitFor({ state: "hidden" });
    await q('[aria-label="控制中心"]').click();
    await shot("Control");
    await q(".controls").getByText("透明图标").click();
    await q(".desktop.clear").waitFor();
    const mark = q(".dock .icon.board .appMark");
    assert.ok((await mark.boundingBox()).width > 15);
    assert.equal(
      await mark
        .locator(".appEtched")
        .evaluate((el) => getComputedStyle(el).display),
      "inline",
    );
    assert.equal(
      await mark
        .locator(".appPaint")
        .evaluate((el) => getComputedStyle(el).display),
      "none",
    );
    await shot("Clear");
    await p.keyboard.press("Escape");
    await p.keyboard.press("Control+k");
    await shot("Search");
    await p.locator(".search input").fill("画布");
    await p.keyboard.press("Enter");
    await q(".canvas").waitFor();
    await p.keyboard.press("Control+w");
    await dock("学习中心");
    await shot("Learning");
    await q(".learnBanner button").click();
    await q(".nbPython .ok").waitFor({ timeout: 18000 });
    await q(".nbRead .katex").waitFor();
    await shot("Notebook");
    await q('[title="全部运行"]').click();
    await q(".dialog .primary").click();
    await q(".nbOut img").waitFor({ timeout: 35000 });
    await q(".nbRun").getByText("运行").waitFor();
    assert.equal(await q(".nbError").count(), 0);
    assert.match(await q(".nbOut").first().innerText(), /日均学习 47.9 分钟/);
    await q(".nbOut img").evaluate((e) =>
      e.scrollIntoView({ block: "center" }),
    );
    await q(".toast").waitFor({ state: "hidden" });
    await shot("Python");
    await q('[title="与配套笔记并排"]').click();
    await q(".front .write").waitFor();
    await q(".front").getByText("阅读", { exact: true }).click();
    await q(".nbOut img").evaluate((e) =>
      e.scrollIntoView({ block: "center" }),
    );
    await q(".front .read .katex").waitFor();
    await shot("CourseNotes");
    await p.keyboard.press("Control+w");
    await q('[title="返回学习中心"]').click();
    await q('[title="标记已学完"]').last().click();
    await shot("Course");
    console.log("PASS packaged Python, chart, paired notes and course");
    assert.deepEqual(errors, []);
    console.log(
      "PASS production application boot, window movement, shortcuts, glass control and search",
    );
  } finally {
    await app.close();
  }
  const again = await _electron.launch({
    executablePath: exe,
    args: ["--user-data-dir=" + dir, "--force-device-scale-factor=1"],
  });
  try {
    const p = await again.firstWindow();
    await again.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0];
      w.setOpacity(0);
      w.setSkipTaskbar(true);
    });
    assert.equal(
      await again.evaluate(({ app }) => app.getPath("userData").toLowerCase()),
      dir.toLowerCase(),
    );
    await p.locator('.dock [aria-label="设置"]').click();
    await p.locator(".front .side").getByText("AI 模型").click();
    await p.locator(".services").getByText("智谱 GLM").click();
    await p.locator(".vaultState").getByText("已加密保存").waitFor();
    assert.equal(await p.locator('[aria-label="API Key"]').inputValue(), "");
    await p.locator('[aria-label="忘记密钥"]').click();
    await p.locator(".dialog .primary").click();
    await p.locator(".vaultState").getByText("自动保存到此设备").waitFor();
    await p.keyboard.press("Control+w");
    console.log("PASS packaged encrypted credential persists and forget works");
    await p.locator('.dock [aria-label="学习中心"]').click();
    await p.getByText("继续学习", { exact: true }).click();
    await p.locator(".nbOut img").waitFor();
    assert.match(await p.locator(".nbDesk footer").innerText(), /变量未载入/);
    await p.locator(".nbPython .ok").waitFor();
    await p.locator('[title="全部运行"]').click();
    await p.locator(".dialog").getByText("取消").click();
    console.log(
      "PASS full packaged restart preserves output, resets execution state, requires consent",
    );
  } finally {
    await again.close();
  }
}
verify().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
