const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { PDFDocument } = require("pdf-lib");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    btn = (name) => q(".texPage").getByRole("button", { name, exact: true });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1500, 980);
    await q('.dock [aria-label="科研项目"]').click();
    await q('.projectNav [aria-label="LaTeX"]').click();
    const code = p.getByLabel("LaTeX 源码");
    const original = await code.inputValue();
    const source = original.replace(
      "\\end{document}",
      "\\newpage\n\\section{附录}\n复核记录 \\cite{demo}\n\\begin{thebibliography}{99}\n\\bibitem{demo}测试文献\n\\end{thebibliography}\n\\end{document}",
    );
    await code.fill(source);
    await btn("编译 PDF").click();
    await q(".dialog .primary").click();
    await q(".texPaper canvas").waitFor({ timeout: 64000 });
    await q(".texPaper canvas[width]").waitFor();
    await shot("tex-pdf");
    await btn("单页阅读").click();
    assert.ok(await code.isHidden());
    await btn("返回双栏").click();
    assert.ok(await code.isVisible());
    await q(".texPaper").getByTitle("预览下一页").click();
    await q(".texPaper").getByTitle("放大原文").click();
    assert.match(await q(".texPaper").innerText(), /120%/);
    const dir = await app.evaluate(({ app }) => app.getPath("userData"));
    const dest = path.join(dir, "test-paper.pdf");
    await app.evaluate(({ session, app }, dest) => {
      app.pdfReady = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(dest);
          item.once("done", (_, state) => resolve(state));
        }),
      );
    }, dest);
    await btn("导出 PDF").click();
    assert.equal(
      await app.evaluate(({ app }) =>
        Promise.race([
          app.pdfReady,
          new Promise((resolve) => setTimeout(() => resolve("timeout"), 10000)),
        ]),
      ),
      "completed",
    );
    const doc = await PDFDocument.load(fs.readFileSync(dest));
    assert.ok(doc.getPageCount() >= 2);
    await resize(810, 690);
    await q(".texPaper").scrollIntoViewIfNeeded();
    assert.equal(
      await q(".projectBody").evaluate(
        (e) => e.scrollWidth <= e.clientWidth + 1,
      ),
      true,
    );
    await shot("tex-pdf-compact");
    await resize(1500, 980);
    await code.fill(original.replace("\\maketitle", "\\NexusUndefined"));
    assert.ok(await btn("导出 PDF").isDisabled());
    await code.press("Control+Enter");
    await btn("定位第 7 行").click({ timeout: 64000 });
    assert.equal(
      await code.evaluate((e) =>
        e.value.slice(e.selectionStart, e.selectionEnd),
      ),
      "\\NexusUndefined",
    );
    await shot("tex-pdf-line");
    await code.fill(original);
    await btn("编译 PDF").click();
    await btn("停止编译").click();
    await q(".texFeedback").getByText("已停止编译").waitFor();
    await btn("即时预览").click();
    await q(".texPreview .katex").first().waitFor();
    assert.deepEqual(
      fs.readdirSync(dir).filter((f) => /^tex-/.test(f)),
      [],
    );
    await btn("PDF").click();
    await q('.projectNav [aria-label="研究笔记"]').click();
    await q('.projectNav [aria-label="LaTeX"]').click();
    await q(".texPaper canvas").waitFor();
    assert.equal(await q(".texPaper [aria-label=跳转页码]").inputValue(), "2");
    assert.match(await q(".texPaper").innerText(), /120%/);
    assert.ok(await btn("导出 PDF").isDisabled());
    await code.fill(source);
    assert.ok(await btn("导出 PDF").isEnabled());
    await btn("编译 PDF").click();
    await q(".dialog .primary").click();
    await q('.projectNav [aria-label="论文写作"]').click();
    await q('.projectNav [aria-label="LaTeX"]').click();
    await q(".texFeedback")
      .getByText("已编译 · XeLaTeX", { exact: false })
      .waitFor({ timeout: 65000 });
    assert.ok(await btn("导出 PDF").isEnabled());
    console.log(
      "PASS tab changes preserve page/zoom, stale guard, consent and active build",
    );
    assert.deepEqual(errors, []);
    console.log(
      "PASS real XeLaTeX, Chinese citations, PDF export and zoom, compact view, stale export disabled, error line 7, cancel and cleanup",
    );
  } catch (e) {
    await shot("tex-pdf-failure");
    console.log((await q(".texPage").innerText()).slice(0, 500));
    throw e;
  }
});
