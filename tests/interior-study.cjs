// Keyboard-only course navigation, in-place return, compact tools and an
// offline classroom. The test profile contains only generated sample data.
const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize, app) => {
  const q = (s) => p.locator(s),
    key = (s) => p.keyboard.press(s),
    title = (s) => p.getByTitle(s, { exact: true }).first(),
    hub = q(".learnHub"),
    pick = (s) => hub.getByText(s, { exact: true }).first().click(),
    rail = hub.locator(".learnRailButton"),
    find = hub.getByPlaceholder("搜索资料"),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await app.evaluate(({ app, session }) => {
    app.on("web-contents-created", (_, w) => {
      if (w.getType() === "webview") w.setAudioMuted(true);
    });
    session
      .fromPartition("persist:nexus-browser")
      .webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (_, cb) =>
        cb({ cancel: true }),
      );
  });
  const active = (selector) =>
    q(selector + ":focus").waitFor({ timeout: 3000 });
  // Native IMEs use navigation keys to choose a character or candidate.
  // Simulate just that composition flag and assert the host does not consume it.
  const composing = async (locator, key) => {
    const accepted = await locator.evaluate(
      (el, key) =>
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key,
            isComposing: true,
          }),
        ),
      key,
    );
    assert.equal(accepted, true);
  };
  async function hitTargets(selector) {
    await p.waitForTimeout(300);
    const misses = await q(selector).evaluateAll((elements) =>
      elements
        .filter((e) => {
          if (!e.getClientRects().length || e.disabled) return false;
          const r = e.getBoundingClientRect();
          const node = document.elementFromPoint(
            r.x + r.width / 2,
            r.y + r.height / 2,
          );
          return !e.contains(node);
        })
        .map((e) => e.title || e.ariaLabel || e.className),
    );
    assert.deepEqual(misses, []);
  }
  try {
    await resize(1440, 900);
    await q('.dock [aria-label="学习中心"]').click();
    await p.mouse.move(20, 165);
    await shot("interior-study-home");
    await rail.click();
    await hub.locator(":scope > aside").waitFor({ state: "hidden" });
    assert.equal(await rail.getAttribute("aria-expanded"), "false");
    await hitTargets(".learnHeader button, .learnHeader input");
    await key("Control+Shift+s");
    await hub.locator(".learnNav.selected").focus();
    const grip = q('.win[data-app="notebook"] > .sidebarGrip');
    const pane = hub.locator(":scope > aside");
    const width = () => pane.evaluate((e) => e.offsetWidth);
    const base = await width();
    await grip.focus();
    await key("ArrowRight");
    await p.waitForFunction(
      (old) => document.getElementById("study-courses").offsetWidth > old,
      base,
    );
    await key("Enter");
    await p.waitForFunction(
      (old) => document.getElementById("study-courses").offsetWidth === old,
      base,
    );
    await hub.locator(".learnNav.selected").focus();
    await composing(hub.locator(".learnNav.selected"), "ArrowDown");
    await active(".learnNav.selected");
    await key("ArrowDown");
    assert.match(await hub.locator(".learnNav:focus").innerText(), /复习卡/);
    await key("Home");
    await active(".learnNav.selected");
    await pick("打开示例课");
    await q(".nbPython .ok").waitFor();
    await title("返回学习中心").click();
    const choices = hub.locator(".studyFilters > div button");
    await choices.first().focus();
    await key("End");
    assert.equal(
      await hub
        .locator('.studyFilters button[aria-pressed="true"]')
        .innerText(),
      "代码",
    );
    await key("Control+f");
    await find.fill("趋势");
    await composing(find, "Enter");
    await active(".learnSearch input");
    await key("ArrowDown");
    await active(".learnFile");
    await key("Enter");
    await q(".nbTools").waitFor();
    await title("返回学习中心").click();
    await active(".learnFile");
    assert.equal(await find.inputValue(), "趋势");
    assert.equal(
      await hub
        .locator('.studyFilters button[aria-pressed="true"]')
        .innerText(),
      "代码",
    );
    await title("清空搜索").click();
    await active(".learnSearch input");
    console.log(
      "PASS collapsible sidebar, filters, filtered list focus and query restored after returning from code",
    );
    await key("Control+Alt+ArrowLeft");
    await resize(855, 610);
    await hub.locator(".learnHeader").waitFor();
    await hitTargets(".learnHeader button, .learnHeader input");
    await rail.click();
    await q(".studyBack").waitFor();
    await active(".learnNav.selected");
    await p.mouse.move(800, 180);
    await shot("interior-study-drawer");
    await key("Escape");
    await active(".learnRailButton");
    await key("Control+Shift+s");
    await q(".studyBack").waitFor();
    await key("Control+f");
    await active(".learnSearch input");
    await q(".studyBack").waitFor({ state: "hidden" });
    await find.fill("趋势");
    await key("Enter");
    await q(".nbDesk[data-compact] .nbPython .ok").waitFor();
    const toolHeight = await q(".nbTop,.nbTools").evaluateAll((ns) =>
      ns.reduce((sum, node) => sum + node.offsetHeight, 0),
    );
    assert.ok(toolHeight <= 85, "tall compact toolbar: " + toolHeight);
    await hitTargets(".nbTop button, .nbTools > button");
    assert.ok(
      await q(".nbMdShort:visible, .nbMdLabel:visible").count(),
      "markdown insertion needs a label",
    );
    await q(".nbRun").focus();
    await key("End");
    await active(".nbAi");
    const actions = q(".nbMoreTools");
    await actions.focus();
    await key("ArrowDown");
    await active(".nbArrange button");
    await key("End");
    assert.ok(
      await q(".nbArrange button:enabled")
        .last()
        .evaluate((e) => e === document.activeElement),
    );
    await key("Home");
    assert.ok(
      await q(".nbArrange button:enabled")
        .first()
        .evaluate((e) => e === document.activeElement),
    );
    await shot("interior-study-tools");
    await composing(q(".nbArrange button:focus"), "Escape");
    await active(".nbArrange button");
    await key("Escape");
    await active(".nbMoreTools");
    await q(".nbCell.python .cm-content").first().click();
    await key("Control+Enter");
    await q(".dialog .primary").click();
    await q(".nbOut")
      .first()
      .getByText(/日均学习 47.9/)
      .waitFor({ timeout: 30000 });
    await title("返回学习中心").click();
    await active(".learnFile");
    await key("Control+w");
    console.log(
      "PASS small drawer focus, compact toolbar, actions and real Python output",
    );
    await resize(1440, 900);
    await q('.dock [aria-label="设置"]').click();
    await q(".win.front")
      .getByRole("button", { name: "桌面与外观", exact: true })
      .click();
    await q('[aria-label="深色窗口"]').click();
    await q(".desktop.dark").waitFor();
    await key("Control+w");
    await q('.dock [aria-label="学习中心"]').click();
    await hub.waitFor();
    await p.mouse.move(16, 165);
    await shot("interior-study-dark");
    // Return to a result beyond the first 60 rows without loading every lesson
    // on normal open. Notebook files arrive through the real chooser.
    const importing = p.waitForEvent("filechooser");
    await title("添加学习资料").click();
    const workbook = Buffer.from(
      JSON.stringify({
        nbformat: 4,
        nbformat_minor: 5,
        metadata: {},
        cells: [
          {
            id: "example",
            cell_type: "markdown",
            source: ["# 课堂练习"],
            metadata: {},
          },
        ],
      }),
    );
    await (
      await importing
    ).setFiles(
      Array.from({ length: 61 }, (_, i) => ({
        name: "组合练习" + (i + 1) + ".ipynb",
        mimeType: "application/x-ipynb+json",
        buffer: workbook,
      })),
    );
    await find.fill("组合练习");
    await title("按名称排序").click();
    await hub.locator(".learnFile").nth(59).scrollIntoViewIfNeeded();
    const lastExercise = hub.locator('.learnFile[title="组合练习61"]');
    await lastExercise.click();
    await q(".nbTools").waitFor();
    await title("返回学习中心").click();
    await active('.learnFile[title="组合练习61"]');
    await title("清空搜索").click();
    console.log(
      "PASS returning to the 61st imported notebook in a sorted, filtered list",
    );
    await pick("B 站课程");
    const imports = q(".shelfModes button");
    await imports.first().focus();
    await key("ArrowRight");
    await q(".batchLinks").waitFor();
    await key("Home");
    await q(".lecField input").waitFor();
    await shot("interior-study-import");
    await q(".lecField input").fill(
      "https://www.bilibili.com/video/BV1o4411M71o/?p=2&t=95",
    );
    await q(".lecFields input").fill("计算机组成与程序执行");
    await q(".lecJoin .lecBlue").click();
    await q(".lecCapture textarea").fill("程序计数器指向下一条指令。");
    await key("Control+Enter");
    await q(".lecMark").first().waitFor();
    const tabs = q(".lecTabs > div button");
    await tabs.nth(1).focus();
    await key("ArrowRight");
    assert.ok(await tabs.nth(2).evaluate((e) => e === document.activeElement));
    assert.equal(await tabs.nth(1).getAttribute("aria-pressed"), "true");
    const more = title("更多视频操作");
    await more.focus();
    await key("Enter");
    await active(".lecMenu button");
    const menu = q(".lecMenu button:enabled");
    await key("ArrowDown");
    assert.ok(await menu.nth(1).evaluate((e) => e === document.activeElement));
    await key("End");
    assert.ok(await menu.last().evaluate((e) => e === document.activeElement));
    await key("Home");
    await shot("interior-study-menu");
    await key("Escape");
    assert.ok(await more.evaluate((e) => e === document.activeElement));
    await key("Alt+5");
    await q('.win[data-class-pane="notes"] .write').waitFor();
    await q('.win[data-class-pane="notebook"] .nbTop').waitFor();
    await q('.win[data-app="lecture"] > .title').click({
      position: { x: 5, y: 18 },
    });
    await q(".classLayoutTrigger").focus();
    await key("ArrowDown");
    await active(".classPopover button");
    await shot("interior-study-class-dark");
    await key("Escape");
    await active(".classLayoutTrigger");
    assert.deepEqual(errors, []);
    console.log(
      "PASS dark classroom, lecture action navigation, timestamp capture and three-pane layout keyboard controls",
    );
  } catch (e) {
    await shot("interior-study-failed");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
