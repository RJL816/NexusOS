// The default three-pane preset places notes above the live Python notebook.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k),
    title = (t) => p.getByTitle(t, { exact: true }).first();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ session }) =>
    session.fromPartition("persist:nexus-browser").webRequest.onBeforeRequest(
      {
        urls: ["https://player.bilibili.com/*", "https://api.bilibili.com/*"],
      },
      (_, cb) => cb({ cancel: true }),
    ),
  );
  const edit = q(".courseNotes .write");
  const bounds = async () => {
    const info = await p.evaluate(() => {
      const headers = [
        ".noteBar",
        ".noteHeading",
        ".noteFoot",
        ".nbTop",
        ".nbTools",
        ".nbScroll",
        ".noteBody",
        ".nbArrange",
        ".noteContext",
        ".noteFind",
        ".format",
      ];
      const clip = [],
        unreachable = [];
      const sizes = {};
      for (const selector of headers) {
        const node = document.querySelector(selector);
        if (!node?.clientWidth) continue;
        sizes[selector] = [node.clientWidth, node.clientHeight];
        if (node.scrollWidth > node.clientWidth + 1)
          clip.push([selector, node.scrollWidth, node.clientWidth]);
      }
      for (const button of document.querySelectorAll(
        ".win[data-class-pane] :is(.lights,.noteBar,.noteHeading,.nbTop,.nbTools,.noteFoot,.format) :is(button,select)",
      )) {
        const r = button.getBoundingClientRect();
        if (!r.width || !r.height || button.disabled) continue;
        const top = document.elementFromPoint(
          r.left + r.width / 2,
          r.top + r.height / 2,
        );
        if (!button.contains(top))
          unreachable.push([button.title || button.innerText, top?.className]);
      }
      return { sizes, clip, unreachable };
    });
    console.log(JSON.stringify(info));
    assert.deepEqual(info.clip, []);
    assert.deepEqual(info.unreachable, []);
    assert.ok(info.sizes[".noteBody"][1] > 135);
    assert.ok(info.sizes[".nbScroll"][1] > 145);
  };
  try {
    await resize(1350, 970);
    await q('.dock [aria-label="学习中心"]').click();
    await q(".learnHub").getByText("新建课程", { exact: true }).click();
    await q(".dialog input").fill("计算机组成与程序执行");
    await q(".dialog .primary").click();
    await q(".learnHub").getByText("B 站课程").first().click();
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecFields input").fill("计算机组成：如何读取与执行一条指令");
    await q(".lecJoin .lecBlue").click();
    await q(".lecCapture textarea").fill("程序计数器指向下一条指令。");
    await key("Control+Enter");
    await q(".lecMark").waitFor();
    await key("Alt+5");
    await q('.win[data-class-pane="notes"]').waitFor();
    await q('.win[data-class-pane="notebook"]').waitFor();
    await edit.waitFor();
    await edit.focus();
    await key("Control+End");
    await p.keyboard.insertText(
      "\n\n## 课堂练习\nCPU 周期与运行时间\nprint(6 * 7)",
    );
    await q(".nbPython .ok").waitFor();
    const cell = q(".nbCell.python .cm-content").first();
    const viewport = q(".nbScroll").first();
    const replace = async (source) => {
      await cell.click();
      await key("Control+a");
      await p.keyboard.insertText(source);
    };
    const lines = "# 一边听课，一边练习\n".repeat(13);
    await replace(lines + "print(6 * 7)");
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut pre").getByText("42").waitFor();
    await p.waitForFunction(() => {
      const out = document.querySelector(".nbOut pre").getBoundingClientRect();
      const area = document.querySelector(".nbScroll").getBoundingClientRect();
      return out.top >= area.top - 1 && out.bottom <= area.bottom + 1;
    });
    const slow = lines + "import time\ntime.sleep(.8)\n";
    await replace(slow + "print(43)");
    await key("Control+Enter");
    await q(".nbCell.running").waitFor();
    await viewport.evaluate((el) => {
      el.scrollTop = 0;
    });
    await q(".nbOut pre").getByText("43").waitFor();
    await p.waitForTimeout(110);
    assert.equal(
      await viewport.evaluate((el) => el.scrollTop),
      0,
      "manual scroll during execution must win",
    );
    await replace(slow + "print(44)");
    await key("Control+Enter");
    await q(".nbCell.running").waitFor();
    await edit.click();
    const at = await viewport.evaluate((el) => el.scrollTop);
    await q(".nbOut pre").getByText("44").waitFor();
    await p.waitForTimeout(110);
    assert.equal(
      await viewport.evaluate((el) => el.scrollTop),
      at,
      "background output must not move the page",
    );
    assert.ok(await edit.evaluate((el) => document.activeElement === el));
    await replace("print(6 * 7)");
    await key("Control+Enter");
    await q(".nbOut pre").getByText("42").waitFor();
    console.log(
      "PASS reveal active cell result, respect manual scroll and background notes",
    );
    for (const [w, h] of [
      [1190, 857],
      [921, 759],
      [844, 715],
      [1459, 974],
    ]) {
      await resize(w, h);
      await shot("mini-" + w);
      await bounds();
    }
    await resize(921, 759);
    await q(".noteModes").getByText("阅读", { exact: true }).click();
    await title("格式与标签").click();
    await title("插入 Python 代码块").waitFor();
    await q(".notePage .write").waitFor();
    await bounds();
    await title("格式与标签").click();
    await edit.focus();
    await key("Control+f");
    await q(".noteFind input").fill("周期");
    await key("Enter");
    await key("Escape");
    await edit.focus();
    await key("Control+End");
    await key("Shift+Home");
    await q(".notePractice").waitFor();
    await title("单元操作").click();
    await q(".nbArrange select").waitFor();
    await bounds();
    await shot("mini-expanded");
    await key("Escape");
    await q(".nbArrange select").waitFor({ state: "hidden" });
    await title("单元操作").click();
    await title("复制单元").click();
    assert.equal(await q(".nbCell.python").count(), 2);
    assert.deepEqual(errors, []);
    console.log(
      "PASS compact title controls, note tools/selection, Python output, cell menu and keyboard dismissal",
    );
  } catch (e) {
    await shot("mini-fail");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
