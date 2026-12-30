const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.stack || e.message));
  const q = (s) => p.locator(s),
    bt = (t) => q('[title="' + t + '"]'),
    hit = (t) => p.getByText(t, { exact: true }).first().click(),
    ok = () => q(".dialog .primary").click();
  try {
    await resize(1440, 900);
    const hub = () => q('.dock [aria-label="学习中心"]').click();
    await hub();
    await shot("learn-home");
    await hit("打开示例课");
    await q(".nbPython .ok").waitFor();
    await q(".nbCell .katex").first().waitFor();
    await shot("learn-book");
    await bt("全部运行").click();
    await ok();
    await q(".nbOut img").waitFor({ timeout: 35000 });
    await q(".nbRun").getByText("运行").waitFor();
    assert.match(await q(".nbOut").first().innerText(), /日均学习 47.9 分钟/);
    assert.ok(await q(".nbOut img").evaluate((i) => i.naturalWidth > 200));
    await q(".nbOut img").scrollIntoViewIfNeeded();
    await shot("learn-plot");
    assert.equal(await q(".nbError").count(), 0);
    await bt("打开配套笔记").click();
    await q(".front .write").waitFor();
    await shot("learn-note");
    await p.keyboard.press("Control+w");
    await bt("返回学习中心").click();
    await bt("标记已学完").first().click();
    await shot("learn-course");
    await p.reload();
    await hub();
    await hit("继续学习");
    await q(".nbOut img").waitFor();
    await q(".nbPython .ok").waitFor();
    assert.match(await q(".nbDesk footer").innerText(), /变量未载入/);
    await q(".nbCell.python").first().locator(".cm-content").click();
    await p.keyboard.press("Control+Enter");
    await ok();
    await q(".nbDesk footer")
      .getByText(/内核空闲/)
      .waitFor();
    await bt("返回学习中心").click();
    await hit("新建笔记本");
    await q(".nbPython .ok").waitFor();
    const code = async (text, shortcut = "Control+Enter") => {
      await q(".nbCell.current .cm-content").click();
      await p.keyboard.press("Control+a");
      await p.keyboard.insertText(text);
      await p.keyboard.press(shortcut);
    };
    await code("n = 21\nn*2", "Shift+Enter");
    await ok();
    await q(".nbCell.python").nth(1).waitFor();
    await code(
      "import pandas as pd\npd.DataFrame({'课程':['统计','微积分'],'时长':[n,2*n]})",
      "Alt+Enter",
    );
    await q(".nbTable").waitFor();
    assert.match(await q(".nbTable").innerText(), /42/);
    await code("1/0");
    await q(".nbError").waitFor();
    await shot("learn-err");
    await code("while True: pass");
    await bt("停止运行并清空变量").click();
    await q(".nbRun").getByText("运行").waitFor();
    await code("n");
    await q(".nbError")
      .getByText(/NameError/)
      .waitFor();
    await bt("复制单元").click();
    await bt("上移单元").click();
    await bt("删除单元").click();
    await bt("撤销删除").click();
    await bt("插入 Markdown 单元").click();
    await q(".nbText").fill("# 课后复习");
    await p.keyboard.press("Control+Enter");
    await q(".nbRead h1").waitFor();
    const fs = require("node:fs"),
      path = require("node:path");
    const local = path.resolve(".tests", "课程数据.csv");
    fs.writeFileSync(local, "subject,hours\nEnglish,35\n统计,90");
    await app.evaluate(({ dialog }, local) => {
      dialog.showOpenDialog = async () => ({
        filePaths: [local],
        canceled: false,
      });
    }, local);
    await q(".nbTop [title^=载入]").click();
    assert.match(await q(".nbCell.current").innerText(), /pd.read_csv/);
    await p.keyboard.press("Control+Enter");
    await q(".nbCell.current .nbTable").getByText("English").waitFor();
    await bt("与配套笔记并排").click();
    await q(".front .write").waitFor();
    await shot("learn-tile");
    await resize(870, 605);
    await shot("learn-small");
    assert.ok(
      await q(".nbTools").evaluate(
        (el) => el.scrollWidth <= el.clientWidth + 2,
      ),
    );
    await p.keyboard.press("Control+w");
    await resize(1440, 900);
    await bt("清除全部输出").click();
    await ok();
    assert.equal(await q(".nbOut").count(), 0);
    await bt("返回学习中心").click();
  } catch (e) {
    await shot("learn-fail");
    throw e;
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS notebook, course, persistence, real Python, data frame, plot, cancellation, exception and editing",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
