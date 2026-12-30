const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const JSZip = require("jszip");
const baseline = process.argv.includes("--baseline");
const ms = (n) => +n.toFixed(1);
const stats = (samples) => {
  const s = samples.slice().sort((a, b) => a - b);
  return {
    n: s.length,
    median: ms(s[Math.floor(s.length / 2)]),
    p95: ms(s[Math.ceil(s.length * 0.95) - 1]),
  };
};
require("./launch.cjs")(async (p, shot, resize, app) => {
  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  assert.equal(path.dirname(profile), path.resolve(".tests"));
  assert.match(path.basename(profile), /^session-\d+$/);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await resize(1440, 900);
  const q = (s) => p.locator(s),
    key = (k) => p.keyboard.press(k);
  const frame = () =>
    p.evaluate(
      () =>
        new Promise((ok) =>
          requestAnimationFrame(() => requestAnimationFrame(() => ok())),
        ),
    );
  // Seed an old, fully self-contained workspace, with actual inline PNG charts.
  const size = await p.evaluate(async (testReplay) => {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 175;
    const ctx = canvas.getContext("2d");
    function plot(index) {
      ctx.fillStyle = "white";
      ctx.fillRect(0, 0, 640, 175);
      for (let n = 0; n < 7; n++) {
        ctx.strokeStyle = "hsl(" + n * 50 + " 70% 50%)";
        ctx.beginPath();
        for (let x = 0; x < 640; x++)
          ctx.lineTo(x, 15 + n * 21 + 9 * Math.sin(x / (9 + n) + index));
        ctx.stroke();
      }
      return canvas.toDataURL().split(",")[1];
    }
    const cells = Array.from({ length: 600 }, (_, i) => ({
      id: "c" + i,
      cell_type: i % 3 === 1 ? "markdown" : "code",
      source:
        i % 3 === 1
          ? "## 第 " +
            i +
            " 节 · 样本分析\n\n**解释趋势**，然后计算平均值。\n\n- 样本\n- 均值\n- 方差"
          : "scores = [82, 90, 78, " +
            i +
            "]\nmean = sum(scores) / len(scores)\nprint(mean)",
      outputs:
        i % 6 === 0
          ? [{ output_type: "display_data", data: { "image/png": plot(i) } }]
          : [],
      execution_count: i,
    }));
    const items = [
      {
        id: "course",
        parent: "",
        course: true,
        type: "folder",
        name: "统计学",
        updated: Date.now(),
      },
      {
        id: "notebook",
        sourceId: "note",
        parent: "course",
        type: "notebook",
        name: "Monsoon600",
        updated: Date.now(),
        cells,
      },
      {
        id: "note",
        parent: "course",
        type: "notes",
        name: "课堂要点",
        updated: Date.now(),
        text:
          "# 本节笔记\n\n" +
          "课堂实验记录：通过观察曲线，解释均值的变化。\n".repeat(2000),
      },
      ...Array.from({ length: 160 }, (_, k) => ({
        id: "doc" + k,
        parent: "course",
        type: "notes",
        updated: k,
        name: "第" + k + "讲",
        text: "本节讨论随机向量的相关性。".repeat(150),
      })),
    ];
    const data = {
      items,
      tasks: [],
      cfg: { skin: 2, wall: 4 },
      bookmarks: [],
      chat: [],
    };
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("keyval-store");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    await new Promise((resolve, reject) => {
      const tx = db.transaction("keyval", "readwrite");
      tx.objectStore("keyval").put(data, "workspace");
      // Simulate the last write committed immediately before an unexpected
      // process exit. A second change from an older snapshot must be ignored.
      if (testReplay)
        tx.objectStore("keyval").put(
          new Map([
            [
              "notebook",
              {
                type: "notebook",
                base: items[1].updated,
                updated: items[1].updated + 1,
                length: cells.length,
                fields: { position: "c0" },
                cells: new Map([
                  [
                    0,
                    {
                      id: "c0",
                      kind: "code",
                      values: { source: cells[0].source + "\n# 恢复练习" },
                    },
                  ],
                ]),
              },
            ],
            [
              "note",
              {
                type: "notes",
                base: items[2].updated,
                updated: items[2].updated + 1,
                fields: { name: "课堂要点 · 续记" },
                cells: new Map(),
              },
            ],
            [
              "doc1",
              {
                type: "notes",
                base: 0,
                updated: 100,
                fields: { name: "过期版本" },
                cells: new Map(),
              },
            ],
          ]),
          "workspace:edits",
        );
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return new Blob([JSON.stringify(data)]).size;
  }, !baseline);
  const report = { bytes: size };
  const open = async () => {
    await p.reload();
    await q(".dock").waitFor();
    await key("Control+k");
    await q(".search input").fill("Monsoon600");
    await q(".search .result.sel").filter({ hasText: "Monsoon600" }).waitFor();
    const start = performance.now();
    await key("Enter");
    await q(".nbCell.current .cm-content").waitFor();
    await frame();
    return ms(performance.now() - start);
  };
  report.openMs = await open();
  console.log("open", report);
  await p.waitForTimeout(350);
  await q('[title="与配套笔记并排"]').click();
  await q(".write").waitFor();
  await p.waitForTimeout(350);
  const memory = () =>
    p.evaluate(() => ({
      editors: document.querySelectorAll(".cm-editor").length,
      images: document.querySelectorAll(".nbCell img").length,
      elements: document.getElementsByTagName("*").length,
    }));
  report.before = await memory();
  // Simulate revisiting 24 distant sections and returning to the beginning.
  await p.evaluate(async () => {
    const e = document.querySelector(".nbScroll");
    for (let i = 1; i <= 24; i++) {
      e.scrollTop = ((e.scrollHeight - e.clientHeight) * i) / 24;
      await new Promise((ok) =>
        requestAnimationFrame(() => requestAnimationFrame(() => ok())),
      );
    }
    e.scrollTop = 0;
  });
  await p.waitForTimeout(350);
  report.after = await memory();
  await p.evaluate(() => {
    const orig = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (data, key) {
      const start = performance.now();
      const r = orig.call(this, data, key);
      if (window.timings && String(key).startsWith("workspace"))
        window.timings.writes.push({ key, cost: performance.now() - start });
      return r;
    };
    document.addEventListener(
      "keydown",
      (e) => {
        if (!window.timings || e.key.length !== 1) return;
        const start = performance.now(),
          timing = window.timings;
        requestAnimationFrame(() =>
          timing.keys.push(performance.now() - start),
        );
      },
      true,
    );
  });
  async function type(chars) {
    await p.evaluate(() => {
      window.timings = { writes: [], keys: [] };
    });
    const start = performance.now();
    await p.keyboard.type(chars);
    await frame();
    const totalMs = ms(performance.now() - start);
    const { writes, keys } = await p.evaluate(() => {
      const t = window.timings;
      window.timings = null;
      return t;
    });
    assert.equal(keys.length, chars.length);
    const result = {
      totalMs,
      fullWrites: writes.filter((x) => x.key === "workspace").length,
      editWrites: writes.filter((x) => x.key === "workspace:edits").length,
      putTimeMs: ms(writes.reduce((s, x) => s + x.cost, 0)),
      keyToFrameMs: stats(keys),
    };
    console.log(result);
    if (!baseline) assert.equal(result.fullWrites, 0);
    return result;
  }
  const editor = q(".write");
  await editor.click();
  await key("Control+End");
  report.note = await type("observed-data-2026");
  await q(".nbCell.current .cm-content").click();
  await key("Control+End");
  await p.keyboard.insertText("\n# ");
  report.python = await type("observed-code-2026");
  await p.keyboard.insertText("已完成");
  report.reopenMs = await open();
  assert.match(
    await q(".nbCell.current .cm-content").innerText(),
    /observed-code-2026已完成/,
  );
  await q('[title="与配套笔记并排"]').click();
  assert.match(await editor.inputValue(), /observed-data-2026$/);
  console.log("PASS immediate reload preserves the last note and code edits");
  if (!baseline) {
    assert.ok(report.after.editors < 30);
    assert.equal(report.note.editWrites, 18);
    assert.equal(report.python.editWrites, 18);
    // A backup taken before the next full snapshot must contain the latest inputs.
    await editor.click();
    await key("Control+End");
    await p.keyboard.insertText("最新笔记");
    const archive = path.join(profile, "backup.zip");
    await app.evaluate(({ app, session }, f) => {
      app.perfBackup = new Promise((resolve) =>
        session.defaultSession.once("will-download", (_, item) => {
          item.setSavePath(f);
          item.once("done", (_, state) => resolve(state));
        }),
      );
    }, archive);
    await q('.dock [aria-label="设置"]').click();
    await q(".front").getByText("数据与应用", { exact: true }).click();
    await q(".front")
      .getByText("导出备份", { exact: true })
      .evaluate((el) => el.click());
    await p.waitForTimeout(500);
    const issue = await q(".toast").allTextContents();
    if (issue.length) console.log("Backup toast", issue);
    assert.equal(
      await app.evaluate(({ app }) =>
        Promise.race([
          app.perfBackup,
          new Promise((ok) => setTimeout(() => ok("timeout"), 18000)),
        ]),
      ),
      "completed",
    );
    const zip = await JSZip.loadAsync(fs.readFileSync(archive));
    const saved = JSON.parse(await zip.file("workspace.json").async("string"));
    assert.equal(saved.items.find((x) => x.id === "doc1").name, "第1讲");
    assert.equal(
      saved.items.find((x) => x.id === "note").name,
      "课堂要点 · 续记",
    );
    assert.match(
      saved.items.find((x) => x.id === "notebook").cells[0].source,
      /恢复练习/,
    );
    assert.ok(
      saved.items.find((x) => x.id === "note").text.endsWith("最新笔记"),
    );
    assert.ok(
      saved.items
        .find((x) => x.id === "notebook")
        .cells[0].source.endsWith("已完成"),
    );
    console.log("PASS backup preserves both active editors");
    if (!process.argv.includes("--skip-find")) {
      await key("Control+w");
      await q(".nbCell.current .cm-content").click();
      await key("Control+f");
      const finder = q(".nbFinder input");
      await finder.fill("78, 599]");
      await key("Enter");
      const row = q(".nbCell.current");
      await row.locator(".cm-content").waitFor();
      assert.match(await row.innerText(), /78, 599\]/);
      assert.equal(
        await p.evaluate(() => window.getSelection().toString()),
        "78, 599]",
      );
      await key("Control+f");
      await finder.fill("");
      await q(".nbFindModes").getByText("大纲", { exact: true }).click();
      await finder.fill("第 298 节");
      await shot("learning-outline");
      await key("Enter");
      assert.match(await row.innerText(), /第 298 节/);
      await key("Control+f");
      await q(".nbFindModes").getByText("全部", { exact: true }).click();
      await finder.fill("observed-code");
      await key("Enter");
      await key("Control+End");
      await p.keyboard.insertText("撤销");
      await key("Control+f");
      await finder.fill("78, 599]");
      await key("Enter");
      await key("Control+f");
      await finder.fill("observed-code");
      await key("Enter");
      await key("Control+z");
      assert.doesNotMatch(await row.innerText(), /撤销/);
      await key("Control+End");
      await p.keyboard.insertText("\n1/0");
      await key("Control+Enter");
      await q(".dialog .primary").click();
      await row.locator(".nbError").waitFor();
      await row.locator(".nbFold").click();
      await key("Control+f");
      await finder.fill("ZeroDivisionError");
      await q(".nbFindModes").getByText("报错", { exact: true }).click();
      await key("Enter");
      await row.locator(".nbError").waitFor();
      console.log(
        "PASS search over off-screen cells, selection, outline jump, undo history and folded error",
      );
    }
  }
  assert.deepEqual(errors, []);
  fs.writeFileSync(
    ".tests/learning-perf-" + (baseline ? "before" : "after") + ".json",
    JSON.stringify(report, null, 2),
  );
  console.log(JSON.stringify(report));
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
