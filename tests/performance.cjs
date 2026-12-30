/* Local Electron microbenchmarks. Only writes synthetic data in launch.cjs's
   unique test profile, never in a person's normal workspace. */
const { performance } = require("node:perf_hooks");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const launch = require("./launch.cjs");
const started = performance.now();
const ms = (n) => +n.toFixed(1);
const report = {};
const log = (name, data) => {
  report[name] = data;
  console.log(name, JSON.stringify(data));
  fs.writeFileSync(
    ".tests/ux-desk-performance.json",
    JSON.stringify(report, null, 2),
  );
};
function stats(samples) {
  const a = [...samples].sort((a, b) => a - b);
  const middle = a.length / 2;
  const median = ms((a[Math.floor(middle)] + a[Math.ceil(middle) - 1]) / 2);
  return {
    n: a.length,
    median,
    p95: a[Math.ceil(a.length * 0.95) - 1],
    samples,
  };
}
launch(async (page, shot, resize, app) => {
  const readyAt = ms(performance.now() - started);
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.equal(path.dirname(profile), path.resolve(".tests"));
  assert.match(path.basename(profile), /^session-\d+$/);
  const key = (k) => page.keyboard.press(k);
  const q = (s) => page.locator(s);
  const frame = () =>
    page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
  // Wall time with real mouse / keyboard events, not Playwright actionability retries.
  const timed = async (action, waitFor) => {
    const start = performance.now();
    await action();
    if (waitFor) await q(waitFor).first().waitFor({ state: "attached" });
    const dom = ms(performance.now() - start);
    await frame();
    return { dom, paint: ms(performance.now() - start) };
  };
  const icon = async (n) => {
    const box = await q('.dock [aria-label="' + n + '"]').boundingBox();
    return () =>
      page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  };
  log(
    "runtime",
    await page.evaluate(() => ({
      asset: document.querySelector("script[type=module]").src,
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
    })),
  );
  await frame();
  const desktopReady = ms(performance.now() - started);
  const fileAction = await icon("文件");
  const first = await timed(fileAction, '.front[data-app="files"] .fileRow');
  log("startup", {
    launchToDockMs: readyAt,
    desktopReady,
    firstFileWindow: first,
    launchThroughFilePaint: ms(performance.now() - started),
  });
  await page.waitForTimeout(330);
  const actions = await Promise.all([icon("设置"), icon("文件")]);
  await timed(actions[0], '.front[data-app="settings"]');
  await page.waitForTimeout(270);
  const switches = [];
  for (let i = 0; i < 10; i++) {
    const id = i % 2 ? "settings" : "files";
    switches.push(
      (await timed(actions[(i + 1) % 2], '.front[data-app="' + id + '"]'))
        .paint,
    );
  }
  log("switchesMs", stats(switches));
  await key("Control+w");
  await key("Control+w");
  // Stage the same kind of documents the browser gets after an import. Keep
  // the desktop itself small, so the first comparison isolates full-text cost.
  const seed = async (count, folderPosition) => {
    await page.evaluate(
      async ({ count, folderPosition }) => {
        const db = await new Promise((resolve, reject) => {
          const r = indexedDB.open("keyval-store");
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        });
        const items = Array.from({ length: count }, (_, k) => ({
          id: "sample" + k,
          parent: "group",
          type: "notes",
          updated: 1700000000000 + k,
          name: "实验数据第" + k + "次运行",
          text:
            "Batch " +
            k +
            " 文献实验结果与误差数值。".repeat(90) +
            (k === 0 ? " 特定测试查询" : ""),
        }));
        items.splice(folderPosition === "first" ? 0 : count, 0, {
          id: "group",
          name: "实验数据",
          parent: "",
          type: "folder",
          updated: 1700000000000,
        });
        await new Promise((resolve, reject) => {
          const tx = db.transaction("keyval", "readwrite");
          tx.objectStore("keyval").put(
            { items, tasks: [], chat: [], bookmarks: [], cfg: { skin: 2 } },
            "workspace",
          );
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        db.close();
      },
      { count, folderPosition },
    );
    const start = performance.now();
    await page.reload({ waitUntil: "domcontentloaded" });
    await q('.deskFile[title="实验数据"]').waitFor({ state: "attached" });
    await frame();
    return ms(performance.now() - start);
  };
  const search = async (count, parent) => {
    const reload = count ? await seed(count, parent) : null;
    await page.waitForTimeout(300);
    const open = await timed(() => key("Control+k"), ".search input");
    const terms = count
      ? ["特", "定", "测", "试", "查", "询"]
      : ["使", "用", "指", "南"];
    const samples = [];
    for (const term of terms) {
      const t = await timed(() => page.keyboard.insertText(term));
      samples.push(t.paint);
    }
    const expected = count ? "实验数据第0次运行" : "使用指南";
    await q(".search .result.sel > b")
      .filter({ hasText: expected })
      .first()
      .waitFor();
    const top = await q(".search .result.sel > b").innerText();
    assert.equal(top, expected);
    const arrows = [];
    for (let i = 0; i < 4; i++)
      arrows.push((await timed(() => key("ArrowDown"))).paint);
    assert.equal(await q(".search .result.sel > b").innerText(), expected);
    assert.equal(
      await q(".search .result > b")
        .filter({ hasText: "询问 Nexus AI" })
        .count(),
      1,
    );
    await key("Escape");
    await frame();
    log("search-" + count + "-" + parent, {
      reload,
      open,
      keyToFrameMs: stats(samples),
      changeSelectionMs: stats(arrows),
      matched: top,
    });
  };
  await search(0, "demo");
  await search(1200, "first");
  await search(4800, "first");
  await search(4800, "last");
  // A day-to-day action unrelated to full-text search.
  const center = await timed(
    () => q('header [aria-label="控制中心"]').evaluate((el) => el.click()),
    ".controls",
  );
  const toggle = await timed(
    () =>
      q(".controls")
        .getByText("深色模式")
        .evaluate((el) => el.click()),
    ".desktop.dark",
  );
  log("largeWorkspaceOtherMs", { center, toggle });
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
