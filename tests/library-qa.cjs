// Independent UX regression checks using the test launcher's disposable profile.
const assert = require("node:assert/strict");
const JSZip = require("jszip");
const start = require("./launch.cjs");
start(async (p, shot, resize, app) => {
  p.setDefaultTimeout(5000);
  await resize(1180, 770);
  const qa = [];
  const loc = (s) => p.locator(s);
  const win = (n) => loc('[data-app="' + n + '"]');
  const check = (ok, name, details) => {
    console.log(ok ? "PASS" : "ISSUE", name, JSON.stringify(details ?? null));
    if (!ok) qa.push(name);
  };
  const dock = (n) => loc('.dock [aria-label="' + n + '"]').click();
  const press = (id, name) =>
    win(id).getByText(name, { exact: true }).first().click();
  const row = (name) =>
    win("files").locator(".fileRow").filter({ hasText: name }).first();
  const upload = async (action, name, buffer) => {
    const choose = p.waitForEvent("filechooser");
    await action();
    await (
      await choose
    ).setFiles({
      name,
      mimeType: name.endsWith(".zip") ? "application/zip" : "text/plain",
      buffer: Buffer.from(buffer),
    });
  };
  const search = async (q) => {
    await p.keyboard.press("Control+k");
    await loc(".search input").fill(q);
  };
  const close = async (id) => {
    if (await win(id).isVisible())
      await win(id).getByTitle("关闭", { exact: true }).click();
  };
  const phase = async (name, fn) => {
    try {
      await fn();
    } catch (e) {
      console.error("UNEXPECTED", name, e.message);
      qa.push(name);
      await shot("library-qa-" + name).catch(() => {});
      await p.keyboard.press("Escape");
    }
  };
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.match(profile, /[\\/]\.tests[\\/]session-\d+$/);
  console.log("Profile", profile);
  await phase("files", async () => {
    await dock("文件");
    await upload(
      () => press("files", "导入文件"),
      "Source.md",
      "Note-49380 清单",
    );
    await row("Source.md").getByTitle("移动").click();
    await win("files")
      .locator(".bar")
      .getByText("我的文件", { exact: true })
      .click();
    await row("Source.md").waitFor();
    await press("files", "桌面");
    await row("我的文件").getByTitle("移到回收站").click();
    await search("Note-49380");
    check(
      (await loc(".search").getByText("Source.md").count()) === 0,
      "no children of trashed folder in global search",
    );
    await p.keyboard.press("Escape");
    await dock("回收站");
    await row("我的文件").getByTitle("恢复").click();
    await search("note-49380");
    await p.keyboard.press("Enter");
    check(
      (await win("notes").locator(".write").inputValue()) === "Note-49380 清单",
      "notes after folder restore",
    );
    await win("notes").getByPlaceholder("搜索笔记").fill("note-49380");
    const shown = await win("notes").locator(".record").allInnerTexts();
    check(
      shown.some((v) => v.includes("Source.md")),
      "case-insensitive local notes search",
      shown,
    );
    await win("notes").getByPlaceholder("搜索笔记").fill("");
    await win("notes").locator(".write").fill("Alpha saved");
    await close("notes");
    await press("files", "桌面");
    await win("files").locator(".find").fill("研究");
    await search("我的文件");
    await p.keyboard.press("Enter");
    await row("Source.md").waitFor({state:"visible"});
    const remain = await win("files").locator(".find").inputValue();
    check(
      !remain && (await row("Source.md").isVisible()),
      "folder navigation clears old file filter",
      remain,
    );
    if (remain) await shot("library-qa-filesfilter");
    await close("files");
  });
  await phase("study", async () => {
    await dock("实验对比");
    await win("research").getByTitle("新建研究课题").click();
    await upload(
      () => press("research", "导入 CSV"),
      "valid.csv",
      "method,Score\nControl,1e-6\nControl,2e-6\nA,5e-6",
    );
    await press("research", "导入");
    const rows = await win("research").locator("table tbody").innerText();
    check(
      !rows.includes("+0\n") && !rows.includes("0 ± 0"),
      "small metric precision",
      rows,
    );
    await shot("library-qa-precision");
    await upload(
      () => press("research", "导入 CSV"),
      "invalid.csv",
      "method,Score\nControl,1.2\nA,NaN",
    );
    await press("research", "导入");
    check(
      (await win("research").locator("table tbody").innerText()) === rows,
      "invalid CSV atomic rejection",
      await loc(".toast").innerText(),
    );
    await press("research", "取消");
    await upload(
      () => press("research", "导入 CSV"),
      "replacement.csv",
      "method,Loss\nControl,1\nA,2",
    );
    await press("research", "导入");
    await loc(".dialog").getByText("取消", { exact: true }).click();
    check(
      (await win("research").locator("table tbody").innerText()) === rows,
      "cancel replacement preserves runs",
    );
    await press("research", "取消");
    await press("research", "生成实验报告");
    const text = await win("notes").locator(".write").inputValue();
    check(
      !text.includes("0 ± 0"),
      "report retains nonzero scientific values",
      text,
    );
    await close("notes");
    await close("research");
  });
  await phase("tasks", async () => {
    await dock("日程");
    await win("tasks").getByTitle("下个月").click();
    await win("tasks")
      .locator(".dates button:not(.out)")
      .filter({ hasText: /^9$/ })
      .first()
      .click();
    const target = await win("tasks").locator("h2").innerText();
    await win("tasks").getByPlaceholder("添加一项任务").fill("QA next month");
    await press("tasks", "添加");
    await win("tasks").locator(".todo .check").first().click();
    await close("tasks");
    await p.reload();
    await loc(".dock").waitFor();
    await search("QA next month");
    await p.keyboard.press("Enter");
    check(
      (await win("tasks").locator("h2").innerText()) === target &&
        (await win("tasks").locator(".todo.done").count()) === 1,
      "tasks reopen correct month after reload",
      target,
    );
    await close("tasks");
    await search("Alpha saved");
    await p.keyboard.press("Enter");
    check(
      (await win("notes").locator(".write").inputValue()) === "Alpha saved",
      "editing persisted through restart",
    );
    await close("notes");
  });
  await phase("bad-backup", async () => {
    await dock("设置");
    await press("settings", "数据与应用");
    const z = new JSZip();
    z.file(
      "workspace.json",
      JSON.stringify({
        items: [{ id: "x1", name: "orphan", parent: "missing", type: "notes" }],
        cfg: {},
        tasks: [],
        bookmarks: [],
        chat: [],
      }),
    );
    const buffer = await z.generateAsync({ type: "nodebuffer" });
    await upload(() => press("settings", "恢复备份"), "broken.zip", buffer);
    await p.waitForTimeout(500);
    check(
      !(await loc(".dialog").isVisible()),
      "reject malformed orphan backup before offering replacement",
      await loc(".dialog,.toast").allTextContents(),
    );
    if (await loc(".dialog").isVisible())
      await loc(".dialog").getByText("取消", { exact: true }).click();
    await close("settings");
  });
  await phase("compact", async () => {
    await resize(840, 560);
    await dock("实验对比");
    await upload(
      () => press("research", "导入 CSV"),
      "wide.csv",
      "id,metric\nA,3.5\nB,-1",
    );
    await win("research").locator(".study .pref").waitFor();
    await shot("library-qa-compact");
    const overflows = await win("research")
      .locator(".study .pref,.study .side,.study .pad")
      .evaluateAll((ns) =>
        ns.map((n) => [
          n.clientWidth,
          n.scrollWidth,
          n.clientHeight,
          n.scrollHeight,
        ]),
      );
    check(
      !overflows.some(([w, sw]) => sw > w + 2),
      "no horizontal clipping on compact CSV view",
      overflows,
    );
    await close("research");
    await dock("文件");
    await press("files", "全部文件");
    await win("files").getByTitle("切换视图").click();
    await shot("library-qa-grid");
    await close("files");
  });
  console.log("ISSUES", qa);
  if (qa.length) process.exitCode = 1;
}).catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
