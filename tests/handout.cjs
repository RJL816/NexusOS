const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const { createCanvas } = require("@napi-rs/canvas");
const { PDFDocument } = require("pdf-lib");
const JSZip = require("jszip");

// A self-contained two-page fixture in presentation order, with text runs,
// presenter notes, one embedded diagram and an external link that must stay inert.
async function slides() {
  const zip = new JSZip();
  const names =
    'xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  const rels = (entries) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    entries
      .map(
        ([id, target, extra = ""]) =>
          '<Relationship Id="' +
          id +
          '" Target="' +
          target +
          '" ' +
          extra +
          "/>",
      )
      .join("") +
    "</Relationships>";
  const shape = (kind, ...content) =>
    '<p:sp><p:nvSpPr><p:nvPr><p:ph type="' +
    kind +
    '"/></p:nvPr></p:nvSpPr><p:txBody><a:p>' +
    content.map((t) => "<a:r><a:t>" + t + "</a:t></a:r>").join("") +
    "</a:p></p:txBody></p:sp>";
  zip.file(
    "ppt/presentation.xml",
    "<p:presentation " +
      names +
      '><p:sldIdLst><p:sldId id="256" r:id="rId3"/><p:sldId id="257" r:id="rId2"/></p:sldIdLst></p:presentation>',
  );
  zip.file(
    "ppt/_rels/presentation.xml.rels",
    rels([
      ["rId2", "slides/slide1.xml"],
      ["rId3", "slides/slide2.xml"],
    ]),
  );
  zip.file(
    "ppt/slides/slide2.xml",
    "<p:sld " +
      names +
      "><p:cSld><p:spTree>" +
      shape("title", "随机变量", "与概率分布") +
      shape("body", "掷两枚公平骰子，点数之和最可能是多少？") +
      '<p:pic><p:blipFill><a:blip r:embed="img"/></p:blipFill></p:pic><p:pic><p:blipFill><a:blip r:embed="remote"/></p:blipFill></p:pic></p:spTree></p:cSld></p:sld>',
  );
  zip.file(
    "ppt/slides/slide1.xml",
    "<p:sld " +
      names +
      "><p:cSld><p:spTree>" +
      shape("title", "数学期望") +
      shape("body", "期望是各个取值的加权平均。") +
      shape("body", "E[X] = Σ xᵢ pᵢ") +
      "</p:spTree></p:cSld></p:sld>",
  );
  zip.file(
    "ppt/slides/_rels/slide2.xml.rels",
    rels([
      ["notes", "../notesSlides/notesSlide7.xml"],
      ["img", "../media/image1.png"],
      ["remote", "https://example.invalid/test.png", 'TargetMode="External"'],
    ]),
  );
  zip.file(
    "ppt/notesSlides/notesSlide7.xml",
    "<p:notes " +
      names +
      "><p:cSld><p:spTree>" +
      shape("body", "比较点数之和为 2 和 7 的组合数。") +
      shape("sldNum", "SKIP FOOTER") +
      "</p:spTree></p:cSld></p:notes>",
  );
  const canvas = createCanvas(940, 267),
    ctx = canvas.getContext("2d");
  ctx.fillStyle = "#f5f7fc";
  ctx.fillRect(0, 0, 940, 267);
  ctx.textAlign = "center";
  ctx.font = "20px Segoe UI";
  for (let k = 0; k < 11; k++) {
    const x = 70 + k * 80,
      h = (6 - Math.abs(k - 5)) * 28;
    ctx.fillStyle = k === 5 ? "#1379da" : "#90bfef";
    ctx.fillRect(x - 22, 220 - h, 44, h);
    ctx.fillStyle = "#4c5c72";
    ctx.fillText(String(k + 2), x, 249);
    if (k === 5) ctx.fillText("6/36", x, 36);
  }
  zip.file("ppt/media/image1.png", canvas.toBuffer("image/png"));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

require("./launch.cjs")(async (p, shot, resize, app) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (r.url().includes("example.invalid")) errors.push(r.url());
  });
  const win = (id) => p.locator('[data-app="' + id + '"]');
  const paper = win("paper"),
    learn = win("notebook"),
    notes = win("notes");
  const label = (name) => paper.getByTitle(name, { exact: true }).click();
  const key = (name) => p.keyboard.press(name);
  const dock = async (name) =>
    (await p.locator(".front[data-app=notebook]").count()) ||
    p.locator('.dock [aria-label="' + name + '"]').click();
  const open = async (name) =>
    learn.locator(".learnFile").filter({ hasText: name }).first().click();
  const base = "概率论";
  const pptx = await slides();
  const pdf = await PDFDocument.create();
  pdf
    .addPage([720, 405])
    .drawText("Course page one", { x: 40, y: 246, size: 24 });
  pdf
    .addPage([720, 405])
    .drawText("Second page and proof", { x: 40, y: 246, size: 24 });
  try {
    await resize(1440, 900);
    await dock("学习中心");
    await learn.getByText("新建课程", { exact: true }).last().click();
    await p.locator(".dialog input").fill(base);
    await p.locator(".dialog .primary").click();
    const upcoming = p.waitForEvent("filechooser");
    await learn.getByText("添加资料", { exact: true }).first().click();
    await (
      await upcoming
    ).setFiles([
      {
        name: "第一讲.pptx",
        mimeType:
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        buffer: pptx,
      },
      { name: "第三讲.pptx", mimeType: "", buffer: Buffer.from("invalid") },
      {
        name: "第二讲.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(await pdf.save()),
      },
    ]);
    for (const [name, sel] of [
      ["第一讲.pptx", ".slidePaper"],
      ["第二讲.pdf", "canvas"],
    ]) {
      const look = p.locator(".peekBody");
      await learn
        .locator(".learnRow")
        .filter({ hasText: name })
        .first()
        .getByTitle("快速查看 (空格)")
        .click();
      await look.locator(sel).first().waitFor();
      await look.getByTitle("预览下一页").click();
      await look
        .getByText(/第 2 \/ 2 页/)
        .first()
        .waitFor();
      await key("Escape");
      await look.waitFor({ state: "hidden" });
    }
    await open("第一讲.pptx");
    await paper
      .locator(".slidePaper h2")
      .getByText("随机变量与概率分布")
      .waitFor();
    await paper.locator(".slidePics img").waitFor();
    await p.waitForFunction(
      () => document.querySelector(".slidePics img")?.naturalWidth === 940,
    );
    assert.match(
      await paper.locator(".slideNotes").innerText(),
      /点数之和为 2 和 7/,
    );
    assert.doesNotMatch(await paper.innerText(), /SKIP FOOTER/);
    await paper.getByTitle("跳转第 2 页").waitFor();
    await p.locator(".toast").waitFor({ state: "hidden" });
    await shot("handout-reader");
    await key("Control+f");
    await paper.getByLabel("搜索课件全文").fill("加权平均");
    await paper
      .locator(".handoutDirectory mark")
      .getByText("加权平均")
      .waitFor();
    await key("Enter");
    await paper.locator(".slidePaper h2").getByText("数学期望").waitFor();
    await label("上一页");
    await paper
      .locator(".slidePaper h2")
      .getByText("随机变量与概率分布")
      .waitFor();
    const profile = await app.evaluate(({ app }) => app.getPath("userData"));
    const target = path.join(profile, "original.pptx");
    await app.evaluate(({ app, session }, file) => {
      app.exportHandout = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, i) => {
          i.setSavePath(file);
          i.once("done", (_, state) => resolve(state));
        }),
      );
    }, target);
    await label("导出");
    assert.equal(
      await app.evaluate(({ app }) =>
        Promise.race([
          app.exportHandout,
          new Promise((resolve) => setTimeout(() => resolve("timeout"), 5000)),
        ]),
      ),
      "completed",
    );
    assert.ok(fs.readFileSync(target).equals(pptx));
    console.log(
      "PASS PPTX order, split text runs, notes, inline image, offline-only links, original export",
    );
    await label("并排记笔记");
    const edit = notes.locator(".write");
    await edit.fill(
      "# 概率论 · 第 1 讲\n\n## 我的理解\n\n掷两枚骰子时，有 6 种组合的点数之和为 7。\n",
    );
    const local = await edit.inputValue();
    await label("摘录到笔记");
    assert.match(await edit.inputValue(), /第 1 页/);
    assert.ok((await edit.inputValue()).startsWith(local));
    const recorded = await edit.inputValue();
    await label("摘录到笔记");
    assert.equal(await edit.inputValue(), recorded);
    await label("下一页");
    await paper.locator(".slidePaper h2").getByText("数学期望").waitFor();
    await paper
      .locator(".slidePaper p")
      .first()
      .evaluate((el) =>
        window
          .getSelection()
          .setBaseAndExtent(
            el.firstChild,
            3,
            el.firstChild,
            el.textContent.length - 1,
          ),
      );
    const selected = await p.evaluate(() => window.getSelection().toString());
    await label("摘录到笔记");
    assert.ok(selected.length);
    assert.equal(
      (await edit.inputValue()).split("第 2 页").at(-1).trim(),
      "> " + selected,
    );
    await notes.getByTitle("返回课件第 1 页").click();
    await paper
      .locator(".slidePaper h2")
      .getByText("随机变量与概率分布")
      .waitFor();
    await p.locator(".toast").waitFor({ state: "hidden" });
    await shot("handout-paired");
    await key("ArrowRight");
    await paper.locator(".slidePaper h2").getByText("数学期望").waitFor();
    await label("跳转页码");
    await paper.getByLabel("输入页码").fill("1");
    await key("Enter");
    await paper
      .locator(".slidePaper h2")
      .getByText("随机变量与概率分布")
      .waitFor();
    await resize(860, 610);
    await shot("handout-narrow");
    await label("显示阅读侧栏");
    await label("关闭侧栏");
    assert.ok(
      await paper
        .locator(".handoutTools")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
    );
    assert.ok(
      await paper
        .locator(".handoutTop")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
    );
    const grip = p.getByRole("separator", { name: "调整分屏比例" });
    await grip.focus();
    for (let j = 0; j < 5; j++) await key("ArrowLeft");
    assert.ok((await paper.boundingBox()).width < 380);
    assert.equal(await paper.getByTitle("跳转页码").innerText(), "1 / 2");
    assert.ok(
      await paper
        .locator(".handoutTools")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
    );
    assert.ok(
      await paper
        .locator(".handoutTop")
        .evaluate((el) => el.scrollWidth <= el.clientWidth + 2),
    );
    await shot("handout-compact");
    await key("Home");
    await resize(1440, 900);
    await p.reload();
    await dock("学习中心");
    await open("第一讲 · 课堂笔记");
    await notes.getByTitle("返回课件第 2 页").click();
    await paper.locator(".slidePaper h2").getByText("数学期望").waitFor();
    console.log(
      "PASS paired note reuse, deduplication, selected text, arrow/jump, reload, linked pages, narrow layout",
    );
    await key("Control+w");
    await key("Control+w");
    await dock("学习中心");
    await open("第二讲.pdf");
    await paper.locator(".extract").getByText("Course page one").waitFor();
    const sidebar = paper.locator(".sidebarGrip");
    await sidebar.waitFor();
    const aside = paper.locator(".excerpts");
    const start = (await aside.boundingBox()).width;
    await sidebar.focus();
    await key("Shift+ArrowLeft");
    await p.waitForFunction(
      (px) =>
        document.querySelector(".handoutReader .excerpts")?.offsetWidth >
        px + 22,
      start,
    );
    await key("Enter");
    await p.waitForFunction(
      (px) =>
        Math.abs(
          document.querySelector(".handoutReader .excerpts")?.offsetWidth - px,
        ) < 2,
      start,
    );
    await key("Control+f");
    const search = paper.getByLabel("搜索课件全文");
    await search.fill("page");
    await paper.locator(".pageMatches").getByText("1 / 2 页").waitFor();
    await key("Enter");
    await paper.locator(".pageMatches").getByText("2 / 2 页").waitFor();
    await shot("interior-paper");
    await key("Control+Shift+s");
    await sidebar.waitFor({ state: "hidden" });
    await key("Control+Shift+s");
    await sidebar.waitFor();
    assert.equal(await search.inputValue(), "page");
    await search.focus();
    await key("Shift+Enter");
    await paper.locator(".pageMatches").getByText("1 / 2 页").waitFor();
    await key("Escape");
    assert.equal(await search.inputValue(), "");
    await paper
      .locator(".handoutAside")
      .getByText("本页原文", { exact: true })
      .click();
    console.log(
      "PASS right sidebar sizing, next and previous full-text hits, search continuity",
    );
    await label("下一页");
    await paper
      .locator(".extract")
      .getByText("Second page and proof")
      .waitFor();
    await label("摘录到笔记");
    assert.match(
      await edit.inputValue(),
      /第 2 页[\s\S]+Second page and proof/,
    );
    await label("上一页");
    await notes.getByTitle("返回课件第 2 页").click();
    await label("显示阅读侧栏");
    await paper
      .locator(".extract")
      .getByText("Second page and proof")
      .waitFor();
    await key("Control+w");
    await key("Control+w");
    await dock("学习中心");
    await open("第三讲.pptx");
    await paper
      .locator(".handoutStatus")
      .getByText(/课件无法读取/)
      .waitFor();
    await key("Control+w");
    await dock("学习中心");
    await learn.getByTitle("添加课程", { exact: true }).click();
    await p.locator(".dialog input").fill("算法分析");
    await p.locator(".dialog .primary").click();
    const next = p.waitForEvent("filechooser");
    await learn.getByText("添加资料", { exact: true }).first().click();
    await (
      await next
    ).setFiles({
      name: "第一讲.pptx",
      mimeType:
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      buffer: pptx,
    });
    await open("第一讲.pptx");
    await label("并排记笔记");
    await notes.getByTitle("打开目录 算法分析").waitFor();
    assert.doesNotMatch(await edit.inputValue(), /概率论/);
    await key("Control+w");
    await key("Control+w");
    await dock("学习中心");
    await learn.getByTitle("概率论", { exact: true }).click();
    await open("第一讲 · 课堂笔记");
    await notes.getByTitle("打开目录 概率论").waitFor();
    assert.match(await edit.inputValue(), /我的理解/);
    console.log(
      "PASS full-text page search and same-name sources in distinct courses",
    );
    assert.deepEqual(errors, []);
    console.log("PASS PDF page clipping, recovery and malformed slides");
  } catch (e) {
    await shot("handout-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
