const assert = require("node:assert/strict");
const path = require("node:path");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const start = require("./launch.cjs");

async function fixture() {
  const doc = await PDFDocument.create();
  const page = doc.addPage([620, 800]);
  const heading = await doc.embedFont(StandardFonts.TimesRomanBold);
  const normal = await doc.embedFont(StandardFonts.Helvetica);
  const navy = rgb(0.1, 0.18, 0.25),
    green = rgb(0.08, 0.46, 0.42);
  const line = (text, y, size = 13, font = normal, color = navy, x = 46) =>
    page.drawText(text, { x, y, size, font, color });
  line(
    "LEARNING SCIENCES     /     DEMONSTRATION DATA",
    745,
    11,
    normal,
    green,
  );
  line("Practice and Memory", 684, 34, heading);
  line("Lecture notes on active recall", 650, 18);
  line("Abstract", 580, 20, heading);
  line(
    "These synthetic observations illustrate how to compare study methods.",
    550,
  );
  line("The chart uses example values for a classroom exercise.", 527);
  line("Practice sessions", 470, 20, heading);
  for (const [i, n] of [3, 6, 5, 8, 11, 9, 12].entries()) {
    const x = 54 + i * 74;
    page.drawRectangle({
      x,
      y: 201,
      width: 52,
      height: n * 17,
      color: i === 6 ? green : rgb(0.73, 0.85, 0.84),
    });
    line("Day " + (i + 1), 177, 11, normal, navy, x + 9);
  }
  line(
    "Figure 1. Generated sample values, for interface verification only.",
    114,
    11,
  );
  return {
    name: "学习与记忆.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await doc.save()),
  };
}

start(async (p, shot, resize, app) => {
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.equal(path.dirname(profile), path.resolve(".tests"));
  assert.match(path.basename(profile), /^session-\d+$/);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const paper = p.locator('.win[data-app="paper"]');
  const embedded = p.locator('.win[data-app="insight"]');
  const web = embedded.locator("webview");
  const status = () => p.evaluate(() => window.desktop("paper:status"));
  const read = (script) =>
    web.evaluate((el, code) => el.executeJavaScript(code), script);
  async function until(script) {
    await p.waitForFunction(
      async (script) => {
        const view = document.querySelector('.win[data-app="insight"] webview');
        try {
          return !!view && !!(await view.executeJavaScript(script));
        } catch {
          return false;
        }
      },
      script,
      { timeout: 25000, polling: 160 },
    );
  }
  async function snap(name) {
    await p.mouse.move(2, 2);
    await p.locator(".toast").waitFor({ state: "hidden" });
    const bounds = await web.evaluate((el) => [
      el.clientWidth,
      el.clientHeight,
    ]);
    assert.deepEqual(await read("[innerWidth,innerHeight]"), bounds);
    assert.ok(
      await read(
        '[...document.querySelectorAll("main button, header button")].every(btn=>btn.getBoundingClientRect().right<=innerWidth+1)',
      ),
    );
    // CDP page screenshots temporarily resize the guest to the entire host
    // viewport. Capture the native window to preserve its actual layout.
    await p.waitForTimeout(350);
    const png = await app.evaluate(async ({ BrowserWindow }) =>
      (await BrowserWindow.getAllWindows()[0].capturePage())
        .toPNG()
        .toString("base64"),
    );
    require("node:fs").writeFileSync(
      ".tests/" + name + ".png",
      Buffer.from(png, "base64"),
    );
  }
  try {
    await resize(1440, 900);
    assert.equal((await status()).ok, false);
    await p.locator('.dock [aria-label="论文阅读"]').click();
    await paper
      .getByTitle("打开 PaperInsight", { exact: true })
      .first()
      .click();
    await web.waitFor({ timeout: 30000 });
    await until(
      'document.querySelector("header nav") && document.body.innerText.includes("我的文献库")',
    );
    const info = await status();
    assert.equal(info.ok, true);
    assert.equal(info.count, 0);
    assert.equal(
      info.libraryPath,
      path.join(profile, "PaperInsight", "library"),
    );
    assert.equal(await web.getAttribute("partition"), "persist:nexus-paper");
    assert.equal(await read("location.origin"), new URL(info.url).origin);
    assert.equal(await read("typeof window.desktop"), "undefined");
    const isolated = await app.evaluate(async ({ session }, url) => {
      const ordinary = session.fromPartition("persist:nexus-browser");
      const paper = session.fromPartition("persist:nexus-paper");
      await ordinary.cookies.set({
        url,
        name: "nexus_test",
        value: "only-in-browser",
      });
      const inPaper = await paper.cookies.get({ url, name: "nexus_test" });
      const localAccess = await ordinary
        .fetch(new URL("/api/library/status", url).href)
        .then(
          () => true,
          () => false,
        );
      return !inPaper.length && !localAccess;
    }, info.url);
    assert.equal(isolated, true);
    await snap("paper-home");
    console.log(
      "PASS PaperInsight dashboard, private library, isolated cookies, local API blocked in ordinary browser",
    );

    await embedded.locator('.title [aria-label="关闭"]').first().click();
    await embedded.waitFor({ state: "hidden" });
    const file = await fixture();
    const choosing = p.waitForEvent("filechooser");
    await paper.getByText("导入 PDF", { exact: true }).first().click();
    await (await choosing).setFiles(file);
    await paper.locator("canvas").first().waitFor();
    const send = paper
      .getByTitle("将当前 PDF 导入 PaperInsight", { exact: true })
      .first();
    await send.click();
    await p.locator(".dialog").getByText("取消", { exact: true }).click();
    assert.equal((await status()).count || 0, 0);
    await send.click();
    await p.locator(".dialog .primary").click();
    await web.waitFor({ timeout: 30000 });
    await until(
      'document.querySelector("header nav") && document.body.innerText.includes("文献库")',
    );
    assert.equal((await status()).count, 1);
    await read(
      'document.querySelector("header nav a[href*=library]")?.click()',
    );
    await until(
      'document.querySelector("table tbody tr") && document.body.innerText.includes("Practice and Memory")',
    );
    await snap("paper-library");
    const count = await read(
      'document.querySelectorAll("table tbody tr").length',
    );
    assert.equal(count, 1);
    console.log(
      "PASS import cancellation and explicit PDF transfer into the embedded library",
    );
    await read('document.querySelector("table tbody tr").click()');
    await until(
      'document.querySelector("canvas")?.width>10 && document.body.innerText.includes("双语对照")',
    );
    await until(
      'document.body.innerText.includes("翻译") && document.body.innerText.includes("笔记") && document.body.innerText.includes("生词") && document.body.innerText.includes("问答")',
    );
    await p.waitForTimeout(450);
    await snap("paper-reader");
    await resize(935, 690);
    await snap("paper-compact");
    const sizes = await web.evaluate((el) => [
      el.getBoundingClientRect().width,
      el.parentElement.parentElement.clientWidth,
    ]);
    assert.ok(Math.abs(sizes[0] - sizes[1]) < 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS PaperInsight native PDF reader, rendered page and study tools",
    );
  } catch (e) {
    await shot("paper-ui-fail");
    if (await web.count())
      console.log(
        await read("document.body.innerText.slice(0,600)").catch(
          () => "Embedded page not ready",
        ),
      );
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
