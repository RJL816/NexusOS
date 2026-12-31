const assert = require("node:assert/strict");
const { PDFDocument } = require("pdf-lib");
// Course handout -> excerpt -> scheduled review -> canvas -> handout. Use only
// a temporary workspace and a synthetic PDF, never the user's library.
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const front = q(".win.front"),
    paper = q(".front[data-app=paper]"),
    notes = q(".front[data-app=notes]"),
    body = notes.locator(".write");
  const share = q(".shareSheet");
  const start = async (action) => {
    await key("Control+Shift+l");
    await share.locator("[data-action=" + action + "]").click();
  };
  const finish = async () => {
    await share.locator(".shareFoot label input").check();
    await share.locator("button[type=submit]").click();
    await share.waitFor({ state: "detached" });
  };
  const fresh = async (name) => {
    const title = share.getByLabel("新建名称");
    if (!(await title.count()))
      await share.locator(".shareDestination button").click();
    await title.fill(name);
  };
  const excerpt = "把推导拆成两个独立步骤核对";
  const original = "课程笔记与补充证明";
  const selection = () =>
    body.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd));
  const next = () => paper.getByTitle("下一页", { exact: true }).click();
  const back = () => paper.getByTitle("上一页", { exact: true }).click();
  const page1 = () =>
    paper.locator(".extract").getByText("Start of handout").waitFor();
  const page2 = () =>
    paper
      .locator(".extract")
      .getByText("Recheck the proof on this page")
      .waitFor();
  try {
    await resize(1250, 830);
    const pdf = await PDFDocument.create();
    ["Start of handout", "Recheck the proof on this page"].forEach((s) =>
      pdf.addPage([720, 405]).drawText(s, { x: 48, y: 232, size: 25 }),
    );
    await q('.dock [aria-label="学习中心"]').click();
    await front.getByText("新建课程", { exact: true }).last().click();
    await q(".dialog input").fill("课内推导");
    await q(".dialog .primary").click();
    const picker = p.waitForEvent("filechooser");
    await front.getByText("添加资料", { exact: true }).first().click();
    await (
      await picker
    ).setFiles([
      {
        name: "第三讲.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from(await pdf.save()),
      },
    ]);
    await front
      .locator(".learnFile")
      .filter({ hasText: "第三讲.pdf" })
      .first()
      .click();
    await page1();
    await next();
    await page2();
    await start("notes");
    await fresh(original);
    await share.locator("textarea").fill(excerpt);
    await shot("day-pdf-note");
    await finish();
    await notes.locator(".noteSource").waitFor();
    assert.match(await body.inputValue(), /第三讲.pdf · 第 2 页/);
    assert.equal(
      await body.evaluate((e) => e.selectionStart),
      (await body.inputValue()).length,
    );
    await body.evaluate((e, text) => {
      const at = e.value.indexOf(text);
      e.focus();
      e.setSelectionRange(at, at + text.length);
    }, excerpt);
    await q("header .shareStatus").click();
    await share.locator("[data-action=tasks]").click();
    assert.equal(await share.getByLabel("待办内容").inputValue(), excerpt);
    await finish();
    const todo = front.locator(".todo").filter({ hasText: excerpt });
    await todo.locator(".sourceTask").waitFor();
    await shot("day-plan");
    await todo.getByTitle("更改日期").click();
    const sheet = q(".dateSheet[open]");
    await sheet.getByText("明天").click();
    await shot("day-change-date");
    await sheet.getByText("保存").click();
    await front.getByText("回到今天").waitFor();
    await front.locator(".undoStrip").getByText("撤销").click();
    await front
      .locator(".dateHeading")
      .getByText("今天", { exact: true })
      .waitFor();
    await todo.getByTitle("更改日期").click();
    await sheet.getByLabel("待办日期").fill("2020-03-04");
    await sheet.getByText("保存").click();
    await front.getByText("回到今天").click();
    await front.locator(".overdueAction").click();
    await todo.getByTitle("更改日期").click();
    await sheet.getByText("今天").click();
    await sheet.getByText("保存").click();
    await key("Control+k");
    await q(".search input").fill(original);
    await q(".search .result").filter({ hasText: original }).first().click();
    await body.fill("第一行补充前提\n" + (await body.inputValue()));
    await q('.dock [aria-label="日程"]').click();
    assert.match(await todo.locator(".sourceTask").innerText(), /第 4 行/);
    await todo.locator(".sourceTask").click();
    await notes.waitFor();
    assert.equal(await selection(), excerpt);
    console.log(
      "PASS handout excerpt, carry selection to calendar, change date, undo, find overdue task, reschedule and select exact note range",
    );
    await notes.locator(".noteSource button").first().click();
    await page2();
    await start("board");
    await fresh("推导结构梳理");
    await share.locator("textarea").fill("检查符号与公式。");
    await finish();
    const card = front.locator(".card").last();
    await card.getByTitle("打开来源").waitFor();
    assert.match(await card.locator("textarea").inputValue(), /第 2 页/);
    await shot("day-board");
    await card.getByTitle("打开来源").click();
    await page2();
    await back();
    await page1();
    await p.reload();
    await q(".dock").waitFor();
    await key("Control+k");
    await q(".search input").fill("推导结构梳理");
    await q(".search .result")
      .filter({ hasText: "推导结构梳理" })
      .first()
      .click();
    await card.getByTitle("打开来源").click();
    await page2();
    await back();
    await page1();
    await start("notes");
    await share.locator(".shareFilter input").fill(original);
    await share.locator("textarea").fill("页首定义");
    await finish();
    await notes.locator(".allSources").click();
    const modal = q(".linkedList[open]");
    assert.equal(await modal.locator(".noteSource").count(), 2);
    await modal
      .locator(".noteSource")
      .filter({ hasText: "第 2 页" })
      .getByLabel("取消来源关联")
      .click();
    assert.equal(await modal.locator(".noteSource").count(), 1);
    await modal.getByText("撤销移除").click();
    await modal
      .locator(".noteSource")
      .filter({ hasText: "第 2 页" })
      .locator("button")
      .first()
      .click();
    await page2();
    console.log(
      "PASS note sources can be browsed, detached, restored and opened without removing the quoted text",
    );
    await back();
    await page1();
    await key("Control+k");
    await q(".search input").fill(original);
    await q(".search .result").filter({ hasText: original }).first().click();
    await notes.locator(".allSources").click();
    await modal
      .locator(".noteSource")
      .filter({ hasText: "第 2 页" })
      .locator("button")
      .first()
      .click();
    await page2();
    assert.deepEqual(errors, []);
    console.log(
      "PASS both canvas and note links restore the original PDF page after navigating away and reloading",
    );
  } catch (e) {
    await shot("day-links-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
