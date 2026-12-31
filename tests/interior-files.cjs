// Keyboard, focus and responsive layout checks in the launcher's temporary profile.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (page, shot, resize) => {
  const q = (selector) => page.locator(selector);
  const key = (chord) => page.keyboard.press(chord);
  const button = (title) => q(".win.front").getByTitle(title, { exact: true });
  const path = () => q(".front .filePath b").innerText();
  const row = (name) => q(".front .fileRow").filter({ hasText: name }).first();
  const currentFile = () =>
    page.evaluate(() => document.activeElement.dataset.file);
  const file = (name) => row(name).locator("button[data-file]");
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const capture = async (name) => {
    await page.mouse.move(14, 168);
    await page.waitForTimeout(280);
    await q(".win.front").screenshot({
      path: ".tests/interior-" + name + ".png",
      scale: "css",
    });
  };
  const checkBar = async (selector) => {
    await page.waitForTimeout(250);
    const report = await q(".front " + selector).evaluate((bar) => {
      const box = bar.getBoundingClientRect(),
        root = bar.closest(".win").getBoundingClientRect();
      const missed = [...bar.querySelectorAll("input,button:not(:disabled)")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return false;
          return !el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          );
        })
        .map((el) => el.title || el.textContent);
      return {
        missed,
        overflow: bar.scrollWidth > bar.clientWidth + 2,
        cut:
          box.right > root.right + 1 ||
          box.left < root.left - 1 ||
          box.bottom > root.bottom + 1,
      };
    });
    assert.deepEqual(
      report,
      { missed: [], overflow: false, cut: false },
      selector +
        " controls are visible and clickable: " +
        JSON.stringify(report),
    );
  };
  const note = q(".front .courseNotes");
  const files = q(".front .fileBrowser");
  const checkSidebar = async (app, selector) => {
    const grip = q(".win.front > .sidebarGrip");
    await grip.waitFor();
    const width = () => app.locator(".side").evaluate((el) => el.offsetWidth);
    const home = await width();
    for (const [keyName, relation] of [
      ["End", (n) => n > home],
      ["Home", (n) => n < home],
      ["Enter", (n) => Math.abs(n - home) < 2],
    ]) {
      await grip.press(keyName);
      await checkBar(selector);
      assert.ok(
        relation(await width()),
        selector + " sidebar width after " + keyName,
      );
    }
    await q("header").getByText("查看", { exact: true }).click();
    await q(".menu").getByText("隐藏边栏", { exact: true }).click();
    await app.locator(".side").waitFor({ state: "hidden" });
    await checkBar(selector);
    await key("Control+Shift+s");
    await app.locator(".side").waitFor();
  };
  const query = files.locator(".find");
  const text =
    "从关系代数推导查询结果。".repeat(16) + "对齐实验数据后，记录差异。";
  const names = [
    "组会纪要 · 研究问题.md",
    "课程笔记 · 查询计划.md",
    "论文摘录 · 建模.md",
  ];
  try {
    await resize(1410, 870);
    await q('.dock [aria-label="文件"]').click();
    await files.waitFor();
    await checkBar(".filesTop");
    await checkSidebar(files, ".filesTop");
    await files.locator(".foldersToggle").click();
    assert.equal(await files.locator(".placeFolder").count(), 0);
    await files.locator(".foldersToggle").click();
    await file("研究资料").click();
    assert.equal(await path(), "研究资料");
    const picker = page.waitForEvent("filechooser");
    await button("导入文件").click();
    await (
      await picker
    ).setFiles(
      names.map((name, i) => ({
        name,
        mimeType: "text/markdown",
        buffer: Buffer.from(
          "## 讨论记录\n\n" +
            text +
            "\n\n## 后续计划\n\n- 对照基线\n- 核对图表\n\n记录 " +
            i,
        ),
      })),
    );
    await file(names[0]).waitFor();
    await button("上一级").click();
    await key("Control+f");
    await files.locator(".find:focus").waitFor();
    await query.fill("对齐实验");
    assert.equal(await files.locator(".fileRow").count(), 0);
    await files.getByText("搜索全部文件", { exact: true }).click();
    await files.getByLabel("文件种类").selectOption("notes");
    assert.equal(await files.locator(".fileRow").count(), 3);
    assert.equal(await files.locator(".fileExcerpt mark").count(), 3);
    await capture("files-search");
    await key("Control+f");
    await key("ArrowDown");
    const first = await currentFile();
    assert.ok(first);
    await key("Space");
    await q(".peek").waitFor();
    await key("ArrowRight");
    await key("Escape");
    await files.locator("[data-file]:focus").waitFor();
    assert.notEqual(first, await currentFile());
    const second = await currentFile();
    const secondRow = files.locator(".fileRow").nth(1);
    await secondRow.hover();
    await secondRow.getByTitle("快速查看").click();
    await q(".peek").waitFor();
    await key("Escape");
    await files.locator("[data-file]:focus").waitFor();
    assert.equal(await currentFile(), second);
    await key("F2");
    await q(".dialog input").waitFor();
    await key("Escape");
    await files.locator(".side").getByText("研究资料", { exact: true }).click();
    assert.equal(await query.inputValue(), "");
    await key("Control+[");
    assert.equal(await query.inputValue(), "对齐实验");
    assert.equal(await files.getByLabel("文件种类").inputValue(), "notes");
    assert.equal(await currentFile(), second);
    await key("Control+]");
    assert.equal(await path(), "研究资料");
    await button("后退").click();
    await button("前进").click();
    assert.equal(await path(), "研究资料");
    console.log(
      "PASS local and global search, file type, Quick Look by keyboard and mouse, history preserves filters and row",
    );
    await row(names[0]).getByTitle("移动").click();
    await files.getByLabel("搜索目标文件夹").fill("我的文件");
    await key("ArrowDown");
    await files.locator(".folderChoices button:focus").waitFor();
    await capture("files-move");
    await key("Escape");
    // The picker gives focus back to its source on the next animation frame.
    await files.locator("[data-file]:focus").waitFor();
    assert.equal(
      await currentFile(),
      await file(names[0]).getAttribute("data-file"),
    );
    await button("切换视图").click();
    await files.locator(".gridFiles").waitFor();
    await file(names[0]).focus();
    await key("Home");
    await key("ArrowRight");
    assert.equal(await currentFile(), second);
    await capture("files-grid");
    await button("切换视图").click();
    await file(names[0]).click();
    await note.waitFor();
    await checkBar(".noteBar");
    await checkSidebar(note, ".noteBar");
    await note.locator(".write").focus();
    await key("Control+Shift+f");
    await note.locator(".noteSearch input:focus").waitFor();
    await note.getByLabel("搜索笔记").fill("对齐实验");
    assert.equal(
      await note.locator(".record mark").count(),
      3,
      "a match beyond the opening paragraph should still be shown",
    );
    await key("ArrowDown");
    await key("ArrowDown");
    const chosen = await note.locator(".record:focus").getAttribute("title");
    await capture("notes-search");
    await key("Enter");
    assert.equal(await note.locator(".docTitle").inputValue(), chosen);
    await note.locator(".write:focus").waitFor();
    await button("更多笔记操作").click();
    await note.locator(".notePopover button:focus").waitFor();
    await capture("notes-menu");
    await key("ArrowDown");
    await key("Escape");
    assert.ok(
      await button("更多笔记操作").evaluate(
        (el) => document.activeElement === el,
      ),
    );
    await button("更多笔记操作").click();
    await note.getByText("在文件中显示", { exact: true }).click();
    await files.locator("[data-file]:focus").waitFor();
    assert.equal(await path(), "研究资料");
    assert.equal(
      await currentFile(),
      await file(chosen).getAttribute("data-file"),
    );
    console.log(
      "PASS keyboard Move and cancellation, grid arrows, Notes snippets, keyboard selection, menu focus and reveal in Files",
    );
    await key("Control+Alt+ArrowLeft");
    await resize(840, 560);
    await checkBar(".filesTop");
    await capture("files-compact");
    const disclosure = row(chosen).getByTitle("更多文件操作");
    await disclosure.click();
    await row(chosen).getByTitle("移动").waitFor();
    await key("Escape");
    assert.equal(await disclosure.getAttribute("aria-expanded"), "false");
    await key("Control+Shift+s");
    await files.locator(".side").waitFor({ state: "hidden" });
    await checkBar(".filesTop");
    await key("Control+Shift+s");
    await files.locator(".side").waitFor();
    await q('.dock [aria-label="笔记"]').click();
    await note.waitFor();
    await key("Control+Alt+ArrowRight");
    await checkBar(".noteBar");
    await key("Control+Shift+s");
    await note.locator(".noteSearch input").click();
    await key("Escape");
    assert.equal(await note.getByLabel("搜索笔记").inputValue(), "");
    await key("Escape");
    await note.locator(".write:focus").waitFor();
    assert.equal(await note.locator(".side").isVisible(), false);
    await resize(1410, 870);
    await q('header [aria-label="控制中心"]').click();
    await q(".controls").getByText("深色模式").click();
    await key("Escape");
    await q(".dark").waitFor();
    await button("笔记列表").click();
    await note.locator(".noteSearch input").waitFor();
    await capture("notes-dark");
    assert.deepEqual(errors, []);
    console.log(
      "PASS compact and dark layouts, the drawer dismisses one layer at a time",
    );
  } catch (error) {
    await shot("interior-files-error").catch(() => {});
    throw error;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
