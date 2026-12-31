const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    nav = (name) => q('.projectNav [aria-label="' + name + '"]').click();
  const pi = q(".projectPapers"),
    web = q(".insightHost webview");
  const label = (name) => pi.getByText(name, { exact: true }).first().click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const doc = await PDFDocument.create();
  for (const title of ["Learning Dynamics", "Ablation study"]) {
    const page = doc.addPage([600, 800]);
    page.drawText(title, { x: 30, y: 690, size: 25 });
    page.drawText("Memory retention outperforms the baseline.", {
      x: 30,
      y: 600,
      size: 15,
    });
  }
  try {
    await resize(1400, 900);
    await q('.dock [aria-label="科研项目"]').click();
    await nav("论文库");
    const pick = p.waitForEvent("filechooser");
    await label("导入 PDF");
    await (
      await pick
    ).setFiles({
      name: "Learning Dynamics.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await doc.save()),
    });
    await q(".dialog .primary").click();
    await pi.locator(".piName").waitFor({ timeout: 40000 });
    const status = await p.evaluate(() => window.desktop("paper:status"));
    assert.ok(status.libraryPath.includes(".tests"), status.libraryPath);
    const r = await p.evaluate(() => window.desktop("paper:list"));
    assert.equal(r.total, 1);
    const row = r.papers[0];
    assert.equal(
      (
        await p.evaluate(
          (id) => window.desktop("paper:link", { id, key: "bad" }),
          row.id,
        )
      ).ok,
      false,
    );
    const address = new URL(status.url).origin + "/api/papers/" + row.id;
    const fixture = async (method, endpoint, body) => {
      const res = await fetch(address + endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const msg = await res.json();
      assert(msg.success, JSON.stringify(msg));
    };
    await fixture("PUT", "/notes", {
      content: "结论需要在相同评测协议下复核。",
      paper_created_at: row.created_at,
    });
    await fixture("POST", "/highlights", {
      page: 2,
      text: "Memory retention outperforms the baseline.",
      note: "复核不同随机种子下的结果。",
      rects: [],
    });
    await fixture("PATCH", "", {
      title: "Learning Dynamics",
      authors: "示例作者",
      year: 2026,
      keywords: "持续学习",
      abstract: "这篇演示论文比较了不同约束下的持续学习表现。",
    });
    await label("同步");
    await label("阅读笔记");
    await label("高亮与批注 · 1");
    await label("收为证据");
    await q(".toast").waitFor({ state: "hidden" });
    await shot("project-paper-notes");
    await pi.getByTitle("移除关联").click();
    await q(".dialog .primary").click();
    await label("从文献库添加");
    await pi.getByLabel("搜索论文").fill("示例作者");
    await label("加入项目");
    await label("已关联 1");
    assert.equal(await pi.locator(".piName").count(), 1);
    console.log(
      "PASS project PDF import, scoped identity, metadata, notes, highlights, author search and relink",
    );
    await nav("文献证据");
    await q(".researchEvidence .ell").first().click();
    await web.waitFor({ timeout: 30000 });
    await q(".insightState").waitFor({ state: "hidden", timeout: 30000 });
    await p.waitForTimeout(1200);
    const state = await web.evaluate((el) =>
      el.executeJavaScript(
        `[!!document.querySelector("canvas"),document.querySelector('input[aria-label="跳转页码"]')?.value,document.body.innerText.slice(0,200)]`,
      ),
    );
    console.log(state);
    assert.deepEqual(state.slice(0, 2), [true, "2"]);
    await shot("project-paper-reader");
    await p.getByTitle("返回科研项目", { exact: true }).click();
    await q(".front .researchEvidence .ell").first().waitFor();
    await nav("论文库");
    await q(".front .projectPapers .piName").waitFor();
    await pi.getByTitle("保存为独立项目笔记").click();
    assert.match(await q(".front .write").inputValue(), /相同评测协议/);
    assert.deepEqual(errors, []);
    console.log(
      "PASS evidence opens exact PDF page in real PaperInsight, return to project and save reading note",
    );
  } catch (e) {
    await shot("project-paper-error");
    throw e;
  }
});
