const assert = require("node:assert/strict");
require("./launch.cjs")(async (p, shot, resize) => {
  const $ = (selector) => p.locator(selector);
  const btn = (name) =>
    $(".researchWindow").getByRole("button", { name, exact: true });
  const nav = (label) => $('.projectNav [aria-label="' + label + '"]').click();
  const key = (k) => p.keyboard.press(k);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const capture = async (name) => {
    await p.mouse.move(10, 2);
    await shot("interior-research-" + name);
    for (const selector of [".projectSpace", ".projectBody", ".projectNav"]) {
      const overflow = await $(selector).evaluate(
        (el) => el.scrollWidth - el.clientWidth,
      );
      assert(
        overflow < 2,
        selector + " overflows by " + overflow + "px on " + name,
      );
    }
  };
  try {
    await resize(1440, 940);
    await $('.dock [aria-label="科研项目"]').click();
    await nav("项目概览");
    const task = $(".phPlan input[name=step]");
    await task.fill("检查原型约束的样本量与基线");
    await task.press("Enter");
    await capture("overview");
    const grip = $('.win[data-app="research"] .sidebarGrip');
    const initial = (await $(".projectNav").boundingBox()).width;
    await grip.press("ArrowRight");
    assert((await $(".projectNav").boundingBox()).width > initial);
    await grip.press("Enter");
    assert.equal((await $(".projectNav").boundingBox()).width, initial);
    // Remounting the active project must preserve the resizer and the project data.
    const docPicker = $(".researchWindow .docPick");
    const first = await docPicker.inputValue();
    await key("Control+o");
    await $(".docMenu .pickNew button").click();
    assert.notEqual(await docPicker.inputValue(), first);
    await grip.waitFor();
    await key("Control+o");
    await $(".docMenu input").fill("消融");
    await capture("switch");
    await key("Enter");
    await $(".docMenu").waitFor({ state: "hidden" });
    assert.equal(await docPicker.inputValue(), first);
    await grip.waitFor();
    await nav("项目概览");
    await $(".phPlan").getByText("检查原型约束的样本量与基线").waitFor();
    const reading = btn("阅读分组");
    await reading.click();
    assert.equal(await reading.getAttribute("aria-expanded"), "false");
    await key("ArrowRight");
    assert.equal(await reading.getAttribute("aria-expanded"), "true");
    await key("ArrowRight");
    await $(".projectNav [data-module=papers]:focus").waitFor();
    await key("ArrowLeft");
    assert.equal(await reading.getAttribute("aria-expanded"), "false");
    // A jump from the overview must reveal the selected module in a folded section.
    await $(".phGraph").click();
    await $('.projectNav [data-module="graph"][aria-current]').waitFor();
    const filter = $(".kgFilter input");
    await key("Control+f");
    await $(".kgFilter input:focus").waitFor();
    await p.getByLabel("节点类型").selectOption("method");
    await filter.fill("原型约束");
    await filter.press("ArrowDown");
    await $(".kgRow:focus").waitFor();
    await key("Enter");
    await $(".kgRail h3:focus").filter({ hasText: "原型约束" }).waitFor();
    await capture("node");
    // Linking requires an explicit choice. Enter in the field can only move focus.
    await $('[data-inspector="link"]').click();
    await filter.fill("Baseline");
    await filter.press("Enter");
    await $(".kgPicker .kgRow:focus").waitFor();
    await key("Escape");
    await $('[data-inspector="link"]:focus').waitFor();
    const map = $(".kgMap");
    const width = (await map.boundingBox()).width;
    await btn("节点详情").click();
    await $(".kgRail").waitFor({ state: "hidden" });
    assert((await map.boundingBox()).width > width);
    await btn("放大图谱").click();
    assert.equal(await btn("复位图谱").textContent(), "120%");
    await map.dblclick({ position: { x: 15, y: 15 } });
    assert.equal(await btn("复位图谱").textContent(), "100%");
    await key("Control+f");
    await filter.press("Escape");
    await $('[data-inspector="search"]:focus').waitFor();
    assert(await $(".kgRail").isHidden());

    await nav("论文写作");
    const editor = p.getByLabel("论文草稿");
    const divider = $(".pwDivider");
    await btn("分栏").click();
    const draft =
      (await editor.inputValue()) +
      "\n\n" +
      "## 复核结果\n\n**独立重复实验**，对比方差和平均准确率。\n\n".repeat(21);
    await editor.fill(draft);
    await editor.press("Control+End");
    await p.keyboard.insertText("复核完毕");
    await p.waitForFunction(() => {
      const el = document.querySelector(".pwPreview");
      return el?.textContent.includes("复核完毕") && el.scrollTop > 0;
    });
    assert.equal(await divider.getAttribute("aria-orientation"), "vertical");
    await divider.press("ArrowRight");
    assert.equal(await divider.getAttribute("aria-valuenow"), "52");
    const { x, y, width: w, height: h } = await divider.boundingBox();
    await p.mouse.move(x + w / 2, y + h / 2);
    await p.mouse.down();
    await p.mouse.move(x + w / 2 + 56, y + h / 2, { steps: 4 });
    await p.mouse.up();
    assert(Number(await divider.getAttribute("aria-valuenow")) > 52);
    await divider.dblclick();
    assert.equal(await divider.getAttribute("aria-valuenow"), "50");
    await editor.press("Control+Home");
    await editor.press("Shift+End");
    const selection = () =>
      editor.evaluate((t) => t.value.slice(t.selectionStart, t.selectionEnd));
    const heading = await selection();
    assert(heading);
    await key("Control+Shift+s");
    assert(await $(".projectNav").isHidden());
    await grip.waitFor({ state: "hidden" });
    await capture("split");
    await $(".projectToggle").click();
    await grip.waitFor();
    await btn("预览").click();
    await btn("编辑").click();
    assert.equal(await selection(), heading);
    await editor.press("Control+z");
    assert.equal(await editor.inputValue(), draft);

    await nav("科研助手");
    const checked = $(".deskSource input:checked");
    const count = await checked.count();
    assert(count > 0);
    await btn("展开资料片段 1").click();
    await btn("收起资料片段 1").click();
    assert.equal(await checked.count(), count);
    await capture("sources");

    await nav("组会汇报");
    await resize(840, 560);
    const side = await $(".projectNav").boundingBox(),
      item = await $(".projectNav [aria-current]").boundingBox();
    assert(item.y >= side.y && item.y + item.height <= side.y + side.height);
    await $('header [aria-label="控制中心"]').click();
    await $(".controls").getByText("深色模式").click();
    await key("Escape");
    await nav("知识图谱");
    await $(".kgRail").waitFor({ state: "hidden" });
    await key("Control+f");
    await $(".kgFilter input:focus").waitFor();
    await capture("search-dark");
    await filter.fill("原型约束");
    await filter.press("Enter");
    await $(".kgRail h3:focus").waitFor();
    await key("Escape");
    await $(".kgRail").waitFor({ state: "hidden" });
    await nav("论文写作");
    await btn("分栏").click();
    await key("Control+Alt+ArrowLeft");
    await $('.pwDivider[aria-orientation="horizontal"]').waitFor();
    await divider.press("ArrowDown");
    assert.equal(await divider.getAttribute("aria-valuenow"), "52");
    await capture("stacked-dark");
    assert((await editor.boundingBox()).height > 100);
    await nav("知识图谱");
    const canvas = await $(".projectBody").boundingBox(),
      scale = await $(".kgZoom").boundingBox();
    assert(scale.y + scale.height <= canvas.y + canvas.height);
    await capture("graph-dark");
    await nav("组会汇报");
    assert((await $(".pwMeetingTools").boundingBox()).height < 45);
    assert.deepEqual(errors, []);
    console.log(
      "PASS research navigation, graph keyboard, manuscript split and undo, excerpts, compact/dark layout",
    );
  } catch (e) {
    await shot("interior-research-error");
    throw e;
  }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
