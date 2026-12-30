// Disposable class with an offline video marker and a long classroom note.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    hub = q(".learnHub"),
    key = (k) => p.keyboard.press(k);
  const title = (t) => p.getByTitle(t, { exact: true }).first();
  const text = (t) => hub.getByText(t, { exact: true });
  const dock = () => q('.dock [aria-label="学习中心"]').click();
  const prompt = q(".reviewPrompt"),
    flash = q(".activeFlash");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack));
  await app.evaluate(({ session }) =>
    session
      .fromPartition("persist:nexus-browser")
      .webRequest.onBeforeRequest(
        {
          urls: [
            "https://player.bilibili.com/*",
            "https://www.bilibili.com/*",
            "https://api.bilibili.com/*",
          ],
        },
        (_, cb) => cb({ cancel: true }),
      ),
  );
  try {
    await resize(1380, 860);
    await dock();
    await text("新建课程").last().click();
    await q(".dialog input").fill("计算机系统结构");
    await q(".dialog .primary").click();
    await text("B 站课程").first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecBlue").click();
    await p.getByLabel("标记时间").fill("01:35");
    const videoQuestion = "程序计数器里保存了什么？";
    await q(".lecCapture textarea").fill(videoQuestion);
    await key("Control+Enter");
    await title("制作片段复习卡").click();
    await q(".dialog input").fill("下一条指令的地址。");
    await q(".dialog .primary").click();
    await key("Control+w");
    await text("课堂笔记").first().click();
    const write = q(".front textarea.write");
    const answer = "二进制补码可以把减法转换为加法。";
    const note =
      "# 复习提纲\n" + "本节课的例题。\n".repeat(75) + answer + "\n课后练习";
    await write.fill(note);
    await write.evaluate((el, part) => {
      const offset = el.value.indexOf(part);
      el.setSelectionRange(offset, offset + part.length - 1);
    }, answer);
    await key("Shift+ArrowRight");
    await title("生成复习卡").click();
    assert.equal(await q(".front").getByLabel("答案").inputValue(), answer);
    await q(".front").getByLabel("问题").fill("补码的用途是什么？");
    await q(".front").getByText("保存复习卡", { exact: true }).click();
    await key("Control+w");
    await title("仅复习这门课程").click();
    await prompt.getByText("补码的用途是什么？").waitFor();
    await key("Space");
    await prompt.getByText(answer).waitFor();
    await flash.getByTitle("回到原笔记").click();
    await write.waitFor();
    await p.waitForFunction((part) => {
      const el = document.querySelector(".front textarea.write");
      return (
        el?.value.slice(el.selectionStart, el.selectionEnd) === part &&
        el.scrollTop > 0
      );
    }, answer);
    assert.equal(await write.inputValue(), note);
    await key("Control+w");
    await prompt.getByText(answer).waitFor();
    await key("1");
    await prompt.getByText(videoQuestion).waitFor();
    await key("Enter");
    await prompt.getByText("下一条指令的地址。").waitFor();
    await shot("review-lecture");
    await title("回看视频 01:35").click();
    await q(".lecMedia webview").waitFor();
    assert.equal(
      new URL(
        await q(".lecMedia webview").getAttribute("src"),
      ).searchParams.get("t"),
      "95",
    );
    await key("Control+w");
    await q(".front .learnAnswer").waitFor();
    await key("2");
    await q(".reviewRepeat").waitFor();
    await key("Space");
    await key("2");
    await text("今日复习完成").waitFor();
    assert.match(
      await q(".reviewResult").innerText(),
      /完成 2 张.*一次记住 1 张.*重练 1 张/,
    );
    await shot("review-summary");
    console.log(
      "PASS lecture timestamp replay, locate unique note excerpt, return, first-try / retry summary",
    );
    await text("再练难题").click();
    await prompt.getByText("补码的用途是什么？").waitFor();
    await key("Space");
    await key("2");
    await prompt.getByText(answer).waitFor();
    await key("Escape");
    await text("今日复习完成").waitFor();
    await key("Control+z");
    await prompt.getByText("补码的用途是什么？").waitFor();
    await key("Control+z");
    await prompt.getByText(videoQuestion).waitFor();
    await key("Space");
    await key("2");
    await key("Space");
    await key("2");
    await text("今日复习完成").waitFor();
    await text("自由练习").click();
    const first = await prompt.locator("h2").innerText();
    await key("ArrowRight");
    const second = await prompt.locator("h2").innerText();
    assert.notEqual(first, second);
    await key("ArrowLeft");
    assert.equal(await prompt.locator("h2").innerText(), first);
    await key("Escape");
    console.log(
      "PASS reversible grading, practice only missed cards, free practice, arrow keys and Escape",
    );
    await text("全部卡片").click();
    await hub.getByPlaceholder("搜索卡片").fill("补码");
    await q(".reviewPage .learnRow").waitFor();
    await title("编辑复习卡").click();
    const longAnswer =
      answer + "\n\n" + "这是补码的详细推导与例题。\n".repeat(55);
    await hub.getByLabel("答案").fill(longAnswer);
    await key("Control+Enter");
    await title("自由练习，不改复习计划").click();
    await key("Control+Alt+ArrowLeft");
    await resize(850, 590);
    await key("Space");
    await q(".learnAnswer").waitFor();
    assert.ok(await prompt.evaluate((e) => e.scrollHeight > e.clientHeight));
    assert.ok(
      await q(".reviewPage").evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 1,
      ),
    );
    assert.ok(
      await q(".studyGrade").evaluate((el) => {
        const page = el.closest(".learnScroll").getBoundingClientRect(),
          rect = el.getBoundingClientRect();
        return rect.top > page.top && rect.bottom <= page.bottom;
      }),
    );
    await shot("review-compact");
    await key("Escape");
    await q(".reviewPage .learnRow").waitFor();
    assert.equal(await hub.getByPlaceholder("搜索卡片").inputValue(), "补码");
    await p.reload();
    await dock();
    if (!(await q(".learnNav:visible").count()))
      await title("课程列表").click();
    await hub.locator(".learnNav").filter({ hasText: "复习卡" }).click();
    await text("今日复习完成").waitFor();
    assert.deepEqual(errors, []);
    console.log(
      "PASS narrow long answer, search restored, ungraded practice preserves due dates across reload",
    );
  } catch (error) {
    await shot("review-class-failure");
    throw error;
  }
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
