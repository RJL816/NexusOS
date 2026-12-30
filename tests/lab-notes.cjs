// Keep the real clipboard untouched. A two-way exercise must work even
// when no clipboard permission is available.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const q = (s) => p.locator(s);
  const key = (str) => p.keyboard.press(str);
  const edit = q(".courseNotes .write");
  const current = q(".nbCell.current .cm-content");
  const insert = (text) => p.keyboard.insertText(text);
  const record = q(".nbCell.current .nbRecord");
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const select = async (str) => {
    await edit.focus();
    const at = (await edit.inputValue()).indexOf(str);
    assert.ok(at >= 0);
    await edit.evaluate(
      (el, [a, b]) => el.setSelectionRange(a, b),
      [at, at + str.length - 1],
    );
    await key("Shift+ArrowRight");
    await q(".notePractice").waitFor();
  };
  const append = async (str) => {
    await edit.focus();
    await key("Control+End");
    await insert(str);
  };
  try {
    await resize(1280, 800);
    await key("Control+n");
    const memo =
      "## 线性回归\n\n~~~python\nvalue = 6\nprint(value)\n~~~\n\n结论待补充";
    await edit.fill(memo);
    await edit.evaluate((el) =>
      el.setSelectionRange(
        el.value.indexOf("print"),
        el.value.indexOf("print"),
      ),
    );
    await key("Control+Enter");
    await q(".win.front .nbCell.current .cm-content:focus").waitFor();
    assert.equal(await q(".nbCell").count(), 1);
    assert.equal(await q(".nbOut").count(), 0);
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("6", { exact: true }).waitFor();
    await record.click();
    await q(".write:focus").waitFor();
    const once = await edit.inputValue();
    assert.ok(once.startsWith(memo + "\n\n### 实验记录"));
    assert.ok(once.includes("~~~text\n6\n~~~"));
    await record.click();
    await q(".write:focus").waitFor();
    assert.equal(await edit.inputValue(), once);
    await key("Control+z");
    assert.equal(await edit.inputValue(), memo);
    console.log(
      "PASS fenced Python to practice, explicit run, idempotent excerpt, native undo",
    );
    const second = "print(value * 7)";
    await append("\n\n" + second + "\n课堂手记");
    const before = await edit.inputValue();
    await select(second);
    await q(".notePractice").click();
    await q(".win.front .nbCell.current .cm-content:focus").waitFor();
    assert.equal(await q(".nbCell").count(), 2);
    assert.equal(await current.textContent(), second);
    await key("Control+Enter");
    await q(".nbOut pre").getByText("42", { exact: true }).waitFor();
    await resize(850, 580);
    await record.click();
    await q(".write:focus").waitFor();
    const after = await edit.inputValue();
    assert.ok(after.startsWith(before));
    assert.ok(after.includes("~~~text\n42\n~~~"));
    await shot("lab-notes-record");
    await key("Control+z");
    assert.equal(await edit.inputValue(), before, "manual edits preserved");
    await select(second);
    await q(".notePractice").click();
    assert.equal(await q(".nbCell").count(), 2);
    assert.equal(await current.textContent(), second);
    assert.equal(
      await q(".nbCell.current .nbOut pre")
        .textContent()
        .then((t) => t.trim()),
      "42",
    );
    console.log(
      "PASS second selection shares the kernel, reselecting reuses the cell, manual note edits retained",
    );
    await record.click();
    await q(".write:focus").waitFor();
    await append("第二次实验验证成功");
    await q(".noteModes").getByText("阅读", { exact: true }).click();
    await q(".noteBody .read").waitFor();
    await q(".nbRecord").first().click();
    await q(".write:focus").waitFor();
    assert.ok(
      (await edit.inputValue()).includes("第二次实验验证成功\n\n### 实验记录"),
    );
    await key("Control+z");
    assert.equal(await edit.inputValue(), after + "第二次实验验证成功");
    await q(".nbCell.python .cm-content").last().click();
    await key("Control+End");
    await insert(" # edited");
    assert.ok(await record.isDisabled());
    for (const selector of [
      ".nbTop",
      ".nbTools",
      ".nbScroll",
      ".noteFoot",
      ".noteBar",
      ".nbCell.current .nbOut",
    ])
      assert.ok(
        await q(selector).evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        selector,
      );
    await shot("lab-notes-small");
    assert.deepEqual(errors, []);
    console.log(
      "PASS excerpt from reading mode, undo, stale output disabled, 850 x 580 split",
    );
  } catch (e) {
    await shot("lab-notes-failure");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
