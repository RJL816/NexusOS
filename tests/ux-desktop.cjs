const launch = require("./launch.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
launch(async (page, shot, resize) => {
  const q = (s) => page.locator(s);
  const key = (k) => page.keyboard.press(k);
  const dock = (name) => q('.dock [aria-label="' + name + '"]');
  const current = () =>
    page.evaluate(() => ({
      focus: document.activeElement?.className,
      title: document.activeElement?.title,
      menu: document.querySelector(".menu")?.textContent,
      peek: document.querySelector(".peek .bar b")?.textContent,
      input: document.querySelector(".search input")?.value,
      visible: document.querySelector(".front")?.dataset.app,
      files: document.querySelector("[data-app=files] .side .sel")?.textContent,
    }));
  const results = {};
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.stack);
  });
  page.setDefaultTimeout(2600);
  await resize(1280, 760);
  async function test(name, fn) {
    await page.reload();
    await page.waitForLoadState("load");
    await q(".dock").waitFor();
    try {
      await fn();
      results[name] = { ok: true };
    } catch (error) {
      results[name] = {
        ok: false,
        reason: error.message.slice(0, 200),
        state: await current(),
      };
    }
    console.log(name, results[name]);
    fs.writeFileSync(
      ".tests/ux-desk-results.json",
      JSON.stringify(results, null, 2),
    );
  }
  await test("desktop_preview_chain", async () => {
    await q(".deskFile").first().click();
    await key("Space");
    await q(".peek").waitFor();
    const title = (await current()).peek;
    await key("Escape");
    await key("ArrowDown");
    await key("Space");
    const second = await current();
    assert.ok(
      second.peek && second.peek !== title,
      "next preview must be reachable using arrows + space",
    );
  });
  await test("preview_arrow_navigation", async () => {
    await q(".deskFile").first().click();
    await key("Space");
    await q(".peek").waitFor();
    const title = (await current()).peek;
    await key("ArrowDown");
    assert.notEqual((await current()).peek, title);
  });
  await test("search_preview_return", async () => {
    await key("Control+k");
    await q(".search input").fill("使用指南");
    await key("Control+Space");
    await q(".peek").waitFor();
    await key("Escape");
    assert.equal((await current()).input, "使用指南");
  });
  await test("preview_search_selection_and_open", async () => {
    await key("Control+k");
    await q(".search input").fill("研究");
    await key("Control+Space");
    await q(".peek").waitFor();
    await key("ArrowDown");
    const currentPreview = (await current()).peek;
    await q('[aria-label="关闭预览"]').click();
    assert.equal(await q(".result.sel > b").innerText(), currentPreview);
    assert.equal((await current()).input, "研究");
    assert.ok(
      await q(".search input").evaluate((e) => e === document.activeElement),
    );
  });
  await test("bin_files_switch", async () => {
    await dock("文件").click();
    await q('[data-app="files"] .side').getByText("研究资料").click();
    await dock("回收站").click();
    assert.equal((await current()).files, "回收站");
    assert.equal(
      await dock("回收站").evaluate((n) => n.classList.contains("running")),
      true,
    );
    await dock("文件").click();
    assert.equal((await current()).visible, "files");
    assert.equal((await current()).files, "研究资料");
    assert.equal(
      await dock("文件").evaluate((n) => n.classList.contains("running")),
      true,
    );
  });
  await test("bin_context_menu", async () => {
    await dock("回收站").click();
    await dock("回收站").click({ button: "right" });
    await q(".menu").getByText("最小化").click();
    assert.equal((await current()).visible, undefined);
    await dock("回收站").click({ button: "right" });
    await q(".menu").getByText("还原窗口").click();
    assert.equal((await current()).files, "回收站");
  });
  await test("context_all_files", async () => {
    await dock("文件").click({ button: "right" });
    await q(".menu").getByText("全部文件").click();
    assert.equal((await current()).files, "全部文件");
  });
  await test("menu_switch", async () => {
    await q("header .menub").filter({ hasText: "文件" }).click();
    const b = await q("header .menub")
      .filter({ hasText: "窗口" })
      .boundingBox();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.waitForTimeout(180);
    if (!/窗口总览/.test((await current()).menu || ""))
      await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    assert.match((await current()).menu || "", /窗口总览/);
  });
  await test("menu_keyboard", async () => {
    await q("header .menub").filter({ hasText: "文件" }).click();
    await key("ArrowDown");
    await key("Enter");
    assert.equal((await current()).visible, "notes");
  });
  await test("menu_left_right", async () => {
    await q("header .menub").filter({ hasText: "文件" }).click();
    await key("ArrowRight");
    assert.match((await current()).menu || "", /全局搜索/);
    await key("ArrowLeft");
    assert.match((await current()).menu || "", /新建笔记/);
  });
  await test("switch_from_control_center", async () => {
    await q('header [aria-label="控制中心"]').click();
    const r = await dock("笔记").boundingBox();
    await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2);
    assert.equal((await current()).visible, "notes");
  });
  await test("cmd_peek_context", async () => {
    await q('.deskFile[title="使用指南"]').click({ button: "right" });
    await q(".menu button").filter({ hasText: "快速查看" }).click();
    await q(".peek").waitFor();
    await q(".peek .primary").click();
    assert.equal((await current()).visible, "notes");
  });
  await test("arrange_and_sidebar", async () => {
    await dock("文件").click();
    const win = q(".win.front");
    await win.getByTitle("隐藏边栏").click();
    assert.ok(await win.locator(".side").isHidden());
    await win.getByTitle("显示边栏").click();
    assert.ok(await win.locator(".side").isVisible());
    for (const [label, layout] of [
      ["左半屏", "left"],
      ["右半屏", "right"],
      ["填满", "max"],
      ["居中", "free"],
    ]) {
      const green = win.locator('.lights [aria-label="进入全屏"]');
      if (layout === "left") await green.hover();
      else await green.click({ button: "right" });
      await q(".arrangePanel").waitFor();
      if (layout === "left") await shot("ux-desk-arrange");
      await q(".arrangePanel").getByTitle(label).click();
      assert.equal(await win.getAttribute("data-layout"), layout);
    }
  });
  await test("toolbar_hit_targets", async () => {
    const blocked = [];
    let activeTitle;
    const report = (error) => console.log("toolbar", activeTitle, error.stack);
    page.on("pageerror", report);
    for (const title of [
      "文件",
      "笔记",
      "设置",
      "无限画布",
      "浏览器",
      "日程",
      "编程工坊",
      "工具箱",
      "论文阅读",
      "科研项目",
    ]) {
      activeTitle = title;
      await dock(title).click();
      await page.mouse.move(2, 45);
      await page.waitForTimeout(260);
      const invisible = await q(".win.front").evaluate((win) => {
        const { top } = win.getBoundingClientRect();
        return [
          ...win.querySelectorAll(
            "button:not(:disabled), input:not(:disabled), select:not(:disabled)",
          ),
        ].flatMap((b) => {
          const r = b.getBoundingClientRect();
          if (r.width === 0 || r.height === 0 || r.y > top + 52 || r.top < top)
            return [];
          const element = document.elementFromPoint(
            r.x + r.width / 2,
            r.y + r.height / 2,
          );
          return b.contains(element)
            ? []
            : [
                [
                  win.dataset.app,
                  b.title || b.innerText || b.className,
                  element?.className,
                ],
              ];
        });
      });
      blocked.push(...invisible);
      if (invisible.length) await shot("ux-desk-" + title);
    }
    page.off("pageerror", report);
    assert.deepEqual(blocked, []);
  });
  if (errors.length) throw Error(errors.join(", "));
  if (Object.values(results).some((v) => !v.ok)) process.exitCode = 1;
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
