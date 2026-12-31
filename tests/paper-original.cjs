const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { createHash } = require("node:crypto");
const { PDFDocument } = require("pdf-lib");
const { createPaperBridge } = require("../paperBridge.cjs");
const writing = process.argv.includes("--bidirectional");

async function fixture(profile, check) {
  const desktop = path.resolve(
    "../PaperReading/.build/windows/win-unpacked/PaperInsight Desktop.exe",
  );
  const originalHome = path.join(profile, "OriginalProfile");
  const original = createPaperBridge({
    app: { getPath: () => originalHome },
    findApp: () => desktop,
    localOnly: true,
  });
  try {
    const status = await original.handle("paper:start");
    assert.ok(status.ok, status.error);
    assert.equal(
      status.libraryPath,
      path.join(originalHome, "PaperInsight", "library"),
    );
    fs.cpSync(
      path.join(originalHome, "PaperInsight", ".paperinsight"),
      path.join(originalHome, ".paperinsight"),
      { recursive: true },
    );
    const doc = await PDFDocument.create();
    for (const line of ["Transfer Learning", "Table 2: benchmark results"])
      doc.addPage([600, 800]).drawText(line, { x: 48, y: 690, size: 24 });
    const bytes = await doc.save();
    const paper = await original.handle("paper:import", {
      name: "transfer.pdf",
      bytes,
    });
    assert.ok(paper.ok, paper.error);
    const url = new URL(status.url).origin + "/api/papers/" + paper.id;
    for (let n = 0; n < 50; n++) {
      if (
        (await (await fetch(url + "/status")).json()).data.status !== "parsing"
      )
        break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    async function update(method, suffix, fields) {
      const msg = await (
        await fetch(url + suffix, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(fields),
        })
      ).json();
      assert.ok(msg.success, JSON.stringify(msg));
    }
    const writeNotes = (content) =>
      update("PUT", "/notes", {
        content,
        paper_created_at: paper.paper.created_at,
      });
    await update("PATCH", "", {
      title: "Transfer Learning",
      authors: "独立版作者",
      year: 2026,
      keywords: "迁移学习",
    });
    await update("POST", "/highlights", {
      page: 2,
      text: "Benchmark results",
      note: "检查测试集划分",
      rects: [],
    });
    await writeNotes("原库的初始记录");
    const fingerprint = () =>
      fs
        .readdirSync(status.libraryPath, { recursive: true })
        .sort()
        .map((name) => {
          const file = path.join(status.libraryPath, name);
          const st = fs.statSync(file);
          return st.isFile()
            ? [
                name,
                st.mtimeMs,
                createHash("sha256")
                  .update(fs.readFileSync(file))
                  .digest("hex"),
              ]
            : name;
        });
    let expected = fingerprint();
    const setNotes = async () => {
      assert.deepEqual(fingerprint(), expected);
      await writeNotes("修订后的观察记录");
      expected = fingerprint();
    };
    const read = async (suffix) =>
      (await (await fetch(url + suffix)).json()).data;
    await check({ setNotes, bytes, writeNotes, read });
    if (writing) {
      assert.ok(
        fs.readdirSync(path.join(profile, "paper-history")).length >= 2,
      );
      return;
    }
    assert.deepEqual(fingerprint(), expected);
    assert.ok(
      !fs.readdirSync(profile).some((f) => f.startsWith("paper-read-")),
    );
    console.log(
      "PASS standalone original PaperInsight files, WAL and mtimes unchanged, no snapshot left",
    );
  } finally {
    original.dispose();
  }
}

if (process.argv.includes("--bridge")) {
  fs.mkdirSync(".tests", { recursive: true });
  const profile = fs.mkdtempSync(path.resolve(".tests/original-"));
  process.env.NEXUS_TEST_DIR = profile;
  const bridge = createPaperBridge({
    app: { getPath: () => profile },
    findApp: () => "",
  });
  fixture(profile, async ({ setNotes, bytes, read }) => {
    const result = await bridge.handle("paper:original", { keyword: "迁移" });
    assert.ok(result.ok, result.error);
    assert.equal(result.total, 1);
    const ref = result.papers[0];
    assert.equal(ref.source, "original");
    assert.ok(!JSON.stringify(ref).includes("OriginalProfile"));
    const link = await bridge.handle("paper:link", ref);
    assert.ok(link.ok, link.error);
    assert.match(link.paper.notes, /初始记录/);
    assert.equal(link.paper.highlights[0].page, 2);
    const pdf = await bridge.handle("paper:resolve", ref);
    assert.ok(pdf.ok, pdf.error);
    assert.deepEqual(pdf.bytes, Buffer.from(bytes));
    await setNotes();
    const newer = await bridge.handle("paper:originalSync", [
      ref,
      { ...ref, key: ref.key + "invalid" },
    ]);
    assert.equal(newer.papers.length, 1);
    assert.match(newer.papers[0].notes, /修订后/);
    if (writing) {
      const paper = newer.papers[0],
        mark = paper.highlights[0];
      const write = (field, base, text, key = paper.key) =>
        bridge.handle("paper:write", {
          key,
          id: paper.id,
          field,
          base,
          text,
          created: mark.created_at,
        });
      const refs = [ref];
      const { stamp } = await bridge.handle("paper:watch", { refs });
      assert.ok(stamp);
      assert.ok(!(await bridge.handle("paper:watch", { refs, stamp })).papers);
      assert.equal(
        (await write("notes", paper.notes, "wrong", paper.key + "bad")).ok,
        false,
      );
      const conflict = await write("notes", link.paper.notes, "stale");
      assert.equal(conflict.current, paper.notes);
      const note = await write("notes", paper.notes, "双向同步的正文");
      assert.ok(note.ok, note.error);
      assert.equal((await read("/notes")).content, "双向同步的正文");
      const changed = await bridge.handle("paper:watch", { refs, stamp });
      assert.equal(changed.papers[0].notes, "双向同步的正文");
      const save = await write(mark.id, mark.note, "同步后的批注");
      assert.ok(save.ok, save.error);
      assert.equal((await read("/highlights")).items[0].note, "同步后的批注");
      assert.equal((await write(mark.id, mark.note, "stale")).conflict, true);
      console.log(
        "PASS bidirectional writes, live backend confirms notes/highlights, watcher, backups, stale writes blocked",
      );
    }
    assert.equal(
      (
        await bridge.handle("paper:resolve", {
          ...ref,
          key: ref.key + "changed",
        })
      ).ok,
      false,
    );
    console.log(
      "PASS original live backend, metadata, notes, PDF, highlight, batch sync, stale ref blocked",
    );
  }).catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
} else {
  require("./launch.cjs")(async (p, shot, resize, app) => {
    const profile = await app.evaluate(({ app }) => app.getPath("userData"));
    assert.ok(profile.includes(".tests"));
    await fixture(profile, async ({ setNotes, writeNotes, read }) => {
      const q = (s) => p.locator(s);
      const pi = q(".projectPapers");
      const click = (text) =>
        pi.getByText(text, { exact: true }).first().click();
      await resize(1320, 840);
      await q('.dock [aria-label="科研项目"]').click();
      await q('.projectNav [aria-label="论文库"]').click();
      await click("PaperInsight 原库");
      await pi
        .locator(".piName")
        .waitFor({ timeout: 4500 })
        .catch(async (e) => {
          throw Error(e.message + (await pi.innerText()));
        });
      await pi.getByLabel("搜索论文").fill("迁移");
      await click("加入本页未关联论文");
      await click("已关联 1");
      await click("阅读笔记");
      await pi.getByText("原库的初始记录").waitFor();
      await click("高亮与批注 · 1");
      await click("收为证据");
      await setNotes();
      if (!writing) await click("同步全部原库论文");
      await pi.getByText("修订后的观察记录").waitFor();
      await q(".toast").waitFor({ state: "hidden" });
      await shot("original-sync");
      if (writing) {
        await click("编辑阅读笔记");
        const note = pi.getByLabel("原库阅读笔记");
        await note.fill("双向笔记");
        await pi.getByText(/已与原库同步/).waitFor();
        assert.equal((await read("/notes")).content, "双向笔记");
        await click("完成");
        await click("编辑高亮批注");
        await pi.getByLabel("原库高亮批注").fill("双向高亮");
        await pi.getByText(/已与原库同步/).waitFor();
        assert.equal((await read("/highlights")).items[0].note, "双向高亮");
        await shot("original-auto");
        await click("完成");
        await click("编辑阅读笔记");
        await note.fill("我写的评论");
        await writeNotes("独立版刚刚写入");
        await pi.getByText("原库版本", { exact: true }).waitFor();
        assert.equal((await read("/notes")).content, "独立版刚刚写入");
        await shot("original-conflict");
        await click("保留两份并合并");
        await pi.getByText(/已与原库同步/).waitFor();
        assert.equal(
          (await read("/notes")).content,
          "独立版刚刚写入\n\n我写的评论",
        );
        await pi.locator(".piName").first().click();
        const companion = q(".front .crAside");
        await companion.getByText("编辑阅读笔记", { exact: true }).click();
        await companion.getByLabel("原库阅读笔记").fill("在阅读器中核对结果");
        await companion.getByText(/已与原库同步/).waitFor();
        assert.equal((await read("/notes")).content, "在阅读器中核对结果");
        await companion.getByLabel("项目证据解读").fill("只属于项目的批注");
        await companion.getByText("保存证据", { exact: true }).click();
        await companion
          .locator(".crList")
          .getByText("只属于项目的批注")
          .waitFor();
        assert.equal((await read("/notes")).content, "在阅读器中核对结果");
        console.log(
          "PASS reader edits sync to the original library, project clips stay local",
        );
        console.log(
          "PASS automatic pull, editor writes notes and highlights, concurrent remote changes protected, merge",
        );
        return;
      }
      await click("第 2 页");
      await q(".piOriginal canvas").waitFor();
      const jump = q('.piOriginal [aria-label="跳转页码"]');
      assert.equal(await jump.inputValue(), "2");
      await shot("original-page");
      // The source is the linked library entry (and page), not a second
      // workspace copy of the PDF. Moving in the reader must not retarget it.
      await q('.crTop[data-page="2"]').waitFor();
      await p.keyboard.press("Control+Shift+l");
      const share = q(".shareSheet");
      await share.locator("[data-action=tasks]").click();
      assert.match(
        await share.locator(".sharePreview small").innerText(),
        /第 2 页/,
      );
      await share.getByLabel("待办内容").fill("复核原文图表");
      await share.locator(".shareFoot input").check();
      await share.locator("button[type=submit]").click();
      const check = q(".front .todo")
        .filter({ hasText: "复核原文图表" })
        .locator(".sourceTask");
      assert.match(await check.innerText(), /Transfer Learning.*第 2 页/);
      await p.keyboard.press("Control+w");
      await jump.fill("1");
      await jump.press("Enter");
      await q('.crTop[data-page="1"]').waitFor();
      await q('.dock [aria-label="日程"]').click();
      await check.click();
      await q('.front .crTop[data-page="2"]').waitFor();
      assert.equal(await jump.inputValue(), "2");
      console.log(
        "PASS PaperInsight calendar link restores original PDF page 2 after navigating to another page",
      );
      const reader = q(".piOriginal"),
        side = reader.locator(".crAside");
      await side.waitFor();
      await p.keyboard.press("Control+f");
      await side.getByLabel("查找 PDF 全文").fill("Transfer");
      await side.locator(".crHits button").first().click();
      assert.equal(await jump.inputValue(), "1");
      await side.getByLabel("清除查找").click();
      const span = reader
        .locator(".pdfSelectable span")
        .filter({ hasText: "Transfer" })
        .first();
      await span.waitFor();
      const box = await span.boundingBox();
      const center = box.y + box.height / 2;
      await p.mouse.move(box.x + 1, center);
      await p.mouse.down();
      await p.mouse.move(box.x + box.width - 1, center, { steps: 16 });
      await p.mouse.up();
      await reader.getByText("摘录选段", { exact: true }).click();
      const quote = side.getByLabel("证据选段");
      assert.match(await quote.inputValue(), /Transfer Learning/);
      const notes = side.getByLabel("项目证据解读");
      await notes.fill("对照起点与迁移目标");
      await reader.getByTitle("预览下一页").click();
      await side.locator(".crForm").getByText("第 1 页").waitFor();
      await reader
        .getByRole("button", { name: "论文伴读", exact: true })
        .click();
      await reader
        .getByRole("button", { name: "论文伴读", exact: true })
        .click();
      assert.match(await notes.inputValue(), /迁移目标/);
      await side.getByText("保存证据", { exact: true }).click();
      await side.locator(".crList").getByText("对照起点与迁移目标").click();
      assert.equal(await jump.inputValue(), "1");
      await shot("companion-clip");
      await p.getByTitle("返回科研项目", { exact: true }).click();
      await q(".front .projectPapers .piName").first().click();
      await reader.locator("canvas").waitFor();
      assert.equal(await jump.inputValue(), "1");
      await p.getByTitle("返回科研项目", { exact: true }).click();
      await q('.projectNav [aria-label="文献证据"]').click();
      await q(".researchEvidence section button")
        .filter({ hasText: "第 2 页" })
        .first()
        .click();
      await q(".front .piOriginal canvas").waitFor();
      assert.equal(await jump.inputValue(), "2");
      await p.getByTitle("返回科研项目", { exact: true }).click();
      await q(".front .researchEvidence").waitFor();
      assert.equal(await q(".researchEvidence section").count(), 2);
      await q('.projectNav [aria-label="论文库"]').click();
      await q(".front .projectPapers .piName").first().click();
      await q(".front .piOriginal canvas").waitFor();
      assert.equal(await jump.inputValue(), "2");
      await p.keyboard.press("Control+w");
      await p.keyboard.press("Control+Shift+t");
      await q(".front .piOriginal canvas").waitFor();
      assert.equal(await jump.inputValue(), "2");
      await p.keyboard.press("Control+Shift+d");
      await q(".resumeEntry").first().getByText("Transfer Learning").waitFor();
      await q(".resumeEntry").first().click();
      await q(".front .piOriginal canvas").waitFor();
      console.log(
        "PASS original library reader selection, evidence page integrity, drafts, full-text search, resume and contextual return",
      );
      await jump.fill("1");
      await jump.press("Enter");
      await q(".piOriginal").getByTitle("放大原文").click();
      assert.match(await q(".piOriginal").innerText(), /120%/);
      assert.equal(await jump.inputValue(), "1");
      await q(".piOriginal").getByTitle("预览下一页").click();
      assert.equal(await jump.inputValue(), "2");
      await p.getByTitle("返回科研项目", { exact: true }).click();
      await q(".front .projectPapers .piName").waitFor();
      await q('.projectNav [aria-label="LaTeX"]').click();
      const cite = p.getByLabel("插入论文引用");
      await cite.selectOption("0");
      await cite.selectOption("0");
      const tex = await p.getByLabel("LaTeX 源码").inputValue();
      assert.equal(tex.split("\\bibitem").length, 2);
      assert.equal(tex.split("\\cite").length, 3);
      assert.ok(tex.includes("Transfer Learning"));
      await q(".texPreview")
        .getByText("[1]", { exact: true })
        .first()
        .waitFor();
      fs.writeFileSync(".tests/cited.tex", tex);
      await q('.projectNav [aria-label="科研助手"]').click();
      await p.getByLabel("科研问题", { exact: true }).fill("迁移学习");
      await q(".deskSource")
        .getByText(/修订后的观察记录/)
        .first()
        .waitFor();
      await shot("desk-source");
      console.log(
        "PASS original-only project search, batch add, refresh, evidence, PDF page 2, back",
      );
    });
  });
}
