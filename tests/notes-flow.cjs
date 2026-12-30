// Disposable workspace. Intercept clipboard writes so the user's clipboard
// stays untouched while exercising the real button and generated text.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s);
  const key = (s) => p.keyboard.press(s);
  const title = (t) => p.getByTitle(t, { exact: true }).first().click();
  const edit = q(".courseNotes .write");
  const mode = (name) =>
    q(".noteModes").getByText(name, { exact: true }).click();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  try {
    await resize(1320, 820);
    await key("Control+n");
    const sample =
      "## 观察\n\n第一次测量 A+B\n\n" +
      "再做一次实验。\n".repeat(70) +
      "第二次测量 A+B\n";
    await edit.fill(sample);
    await key("Control+End");
    await p.keyboard.insertText("结论待定");
    const saved = await edit.evaluate((el) => [
      el.selectionStart,
      el.scrollTop,
    ]);
    await mode("阅读");
    await q(".noteBody .read").waitFor();
    assert.equal(await edit.isVisible(), false);
    await mode("编辑");
    await q(".write:focus").waitFor();
    assert.equal(await edit.evaluate((el) => el.selectionStart), saved[0]);
    assert.ok(await edit.evaluate((el) => el.scrollTop > 0));
    await key("Control+z");
    assert.equal(await edit.inputValue(), sample);
    console.log(
      "PASS reading round trip preserves cursor, scroll, and native undo",
    );
    await key("Control+f");
    await p.getByLabel("查找本篇").fill("a+b");
    await key("Enter");
    assert.equal(
      await edit.evaluate((el) => el.selectionStart),
      sample.indexOf("A+B"),
    );
    await key("Enter");
    assert.equal(
      await edit.inputValue(),
      sample,
      "find next must not modify the document",
    );
    assert.equal(
      await edit.evaluate((el) => el.selectionStart),
      sample.lastIndexOf("A+B"),
    );
    await key("Shift+Enter");
    assert.equal(await edit.inputValue(), sample);
    assert.equal(await q(".noteFind input:focus").count(), 1);
    await key("F3");
    assert.equal(
      await edit.evaluate((el) => el.selectionStart),
      sample.lastIndexOf("A+B"),
    );
    await p.waitForFunction(() =>
      getComputedStyle(
        document.querySelector(".noteBody .write"),
      ).backgroundImage.includes("gradient"),
    );
    await shot("notes-in-page");
    await key("Shift+F3");
    assert.equal(
      await edit.evaluate((el) => el.selectionStart),
      sample.indexOf("A+B"),
    );
    await key("Escape");
    await q(".noteFind").waitFor({ state: "hidden" });
    assert.equal(
      await edit.evaluate((el) => el.style.getPropertyValue("--find-mark")),
      "",
    );
    await key("Control+Shift+f");
    await q(".noteSearch input:focus").waitFor();
    console.log(
      "PASS note find treats symbols literally, jumps both ways and retains all-notes search",
    );
    await edit.focus();
    await mode("阅读");
    await key("Control+Shift+n");
    await q(".nbPython .ok").waitFor();
    await q(".nbCell.python .cm-content").first().click();
    await key("Control+Tab");
    await q(".win.front .noteBody .read:focus").waitFor();
    await p.keyboard.type("x");
    assert.equal(
      await q(".nbCell.python .cm-content").first().textContent(),
      "",
    );
    await key("Control+f");
    await q(".noteFind input:focus").waitFor();
    await key("Escape");
    await q(".write:focus").waitFor();
    assert.equal(await edit.inputValue(), sample);
    await key("Control+Tab");
    await q(".win.front .nbPython .ok").waitFor();
    console.log(
      "PASS repeated Enter in Find does not edit notes, hidden editor cannot steal focus after Ctrl+Tab",
    );
    const current = q(".nbCell.current .cm-content");
    const code = async (text) => {
      await current.click();
      await key("Control+a");
      await p.keyboard.insertText(text);
    };
    await code("a = 21");
    await title("插入代码单元");
    await code("print(a * 2)");
    await title("删除单元");
    await title("删除单元");
    await title("撤销删除");
    await title("撤销删除");
    assert.equal(await q(".nbCell.python").count(), 2);
    assert.deepEqual(await q(".nbCell .cm-content").allTextContents(), [
      "a = 21",
      "print(a * 2)",
    ]);
    await title("全部运行");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("42").waitFor();
    await p.evaluate(() => {
      Object.defineProperty(navigator.clipboard, "writeText", {
        value: async (text) => {
          window.testOutput = text;
        },
      });
    });
    await title("复制输出文本");
    assert.equal(await p.evaluate(() => window.testOutput.trim()), "42");
    console.log(
      "PASS multiple deleted cells restored in order and real Python output copied",
    );
    await title("与配套笔记并排");
    await resize(870, 605);
    await edit.fill("实验结果");
    await q(".nbCell.python").last().locator(".cm-content").click();
    await code("import time\ntime.sleep(1.4)\nprint(12345)");
    await key("Shift+Enter");
    await q(".nbCell.running").waitFor();
    await edit.click();
    await key("Control+End");
    await p.keyboard.insertText("：");
    await q(".nbOut pre").getByText("12345").waitFor();
    await p.waitForTimeout(260);
    assert.ok(await edit.evaluate((el) => document.activeElement === el));
    await p.keyboard.insertText("12345");
    assert.equal(await edit.inputValue(), "实验结果：12345");
    for (const sel of [".noteBar", ".nbTools", ".nbTop", ".nbScroll"])
      assert.ok(
        await q(sel).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        sel,
      );
    await shot("notes-kernel-split");
    assert.deepEqual(errors, []);
    console.log(
      "PASS background Shift+Enter preserves paired-note focus and split layout",
    );
  } catch (e) {
    await shot("notes-flow-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
