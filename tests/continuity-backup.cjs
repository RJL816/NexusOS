const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const JSZip = require("jszip");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    dock = (n) => q('.dock [aria-label="' + n + '"]').click(),
    nav = (n) => q('.projectNav [aria-label="' + n + '"]').click(),
    button = (n) =>
      q(".front").getByRole("button", { name: n, exact: true }).first(),
    press = (key) => p.keyboard.press(key);
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  const backup = path.join(profile, "continuity.zip");
  assert.ok(profile.includes(".tests"));
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1472, 931);
    await dock("科研项目");
    await nav("项目概览");
    const entry = q(".prLine [name=step]");
    for (const text of [
      "核对基线和随机种子",
      "复跑各组实验，补充样本量",
      "组会前整理实验对比图",
    ]) {
      await entry.fill(text);
      await entry.press("Enter");
    }
    await button("加入今日").click();
    await button("标记完成").click();
    await entry.fill("比较不同训练阶段的漂移幅度");
    await nav("论文写作");
    const field = p.getByLabel("论文草稿");
    await field.fill("组会前的论文版本");
    await press("Control+s");
    await field.fill("组会后修订的论文版本");
    await nav("科研助手");
    await p
      .getByLabel("科研问题", { exact: true })
      .fill("哪些结果还需要更多种子？");
    await nav("项目概览");
    await p.mouse.move(1080, 120);
    await shot("project-ready");
    await app.evaluate(({ session, app }, dest) => {
      app.written = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(dest);
          item.once("done", (_, progress) => resolve(progress));
        }),
      );
    }, backup);
    await dock("设置");
    await button("数据与应用").click();
    await button("导出备份").click();
    const state = await app.evaluate(({ app }) =>
      Promise.race([
        app.written,
        new Promise((r) => setTimeout(() => r("timeout"), 15000)),
      ]),
    );
    assert.equal(state, "completed");
    const zip = await JSZip.loadAsync(fs.readFileSync(backup)),
      data = JSON.parse(await zip.file("workspace.json").async("string"));
    const project = data.items.find((f) => f.id === "hyp");
    assert.equal(project.versions.manuscript[0].value, "组会前的论文版本");
    assert.equal(project.manuscript, "组会后修订的论文版本");
    assert.equal(project.inquiryDraft.main.q, "哪些结果还需要更多种子？");
    assert.equal(
      data.tasks.find((t) => t.projectId === project.id).stepId,
      project.plan[0].id,
    );
    assert.ok(
      !("trail" in data) && !("wins" in data) && !("recentlyClosed" in data),
    );
    await press("Control+w");
    await nav("论文写作");
    await field.fill("临时修改");
    await dock("设置");
    await button("数据与应用").click();
    const picker = p.waitForEvent("filechooser");
    await button("恢复备份").click();
    await (await picker).setFiles(backup);
    const reloaded = p.waitForEvent("domcontentloaded");
    await q(".dialog .primary").click();
    await reloaded;
    await q(".dock").waitFor();
    assert.equal(await q(".resumeEntry").count(), 0);
    await dock("科研项目");
    await nav("论文写作");
    assert.equal(await field.inputValue(), "组会后修订的论文版本");
    await q(".front .verTrigger").click();
    assert.equal(
      await q("dialog.versions pre").innerText(),
      "组会前的论文版本",
    );
    await press("Escape");
    await nav("项目概览");
    assert.equal(await entry.inputValue(), "比较不同训练阶段的漂移幅度");
    await button("已安排今天").click();
    const agenda = q(".schedule .todo").filter({ hasText: "核对基线" });
    await agenda.getByLabel("切换任务").click();
    await agenda.getByLabel("查看项目任务").click();
    assert.equal(await q(".phPlan .done").count(), 0);
    await nav("科研助手");
    assert.equal(
      await p.getByLabel("科研问题", { exact: true }).inputValue(),
      "哪些结果还需要更多种子？",
    );
    assert.equal(await q(".deskSource input:checked").count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      "PASS ZIP round trip preserves versions, project drafts, linked task identities and excludes device-only navigation",
    );
  } catch (e) {
    await shot("continuity-backup-error");
    throw e;
  }
});
