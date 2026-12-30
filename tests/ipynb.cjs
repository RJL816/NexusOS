const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const launch = require("./launch.cjs");

// Test data only. The code deliberately differs from its saved output so
// accidentally executing on import or after cancelling would be visible.
const book = {
  nbformat: 4,
  nbformat_minor: 5,
  metadata: { language_info: { name: "python" } },
  cells: [
    {
      id: "intro",
      cell_type: "markdown",
      metadata: {},
      source: ["# 课程导入\n", "第一课"],
    },
    {
      id: "calc",
      cell_type: "code",
      metadata: {},
      execution_count: 7,
      source: ["value = 42\n", "print(value)"],
      outputs: [
        {
          output_type: "stream",
          name: "stdout",
          text: ["保存的结果", " 21\n"],
        },
        {
          output_type: "display_data",
          metadata: {},
          data: {
            "text/plain": "静态文本",
            "text/html": "<b>非文本输出</b>",
          },
        },
      ],
    },
    { id: "extra", cell_type: "raw", metadata: {}, source: "原始资料" },
  ],
};

launch(async (p, shot, resize, app) => {
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const q = (s) => p.locator(s);
  await resize(1330, 840);
  await q('.dock [aria-label="学习中心"]').click();
  const load = async (data) => {
    const file = p.waitForEvent("filechooser");
    await q(".learnActions").getByText("导入 .ipynb").click();
    await (
      await file
    ).setFiles({
      name: "roundtrip.ipynb",
      mimeType: "application/x-ipynb+json",
      buffer: Buffer.from(
        typeof data === "string" ? data : JSON.stringify(data),
      ),
    });
  };
  for (const [invalid, message] of [
    ["{", "无效的笔记本"],
    [{ ...book, nbformat: 3 }, "Jupyter 4"],
    [{ ...book, metadata: { language_info: { name: "R" } } }, "仅支持 Python"],
    [{ ...book, cells: [{ cell_type: "code", source: [42] }] }, "单元格式无效"],
  ]) {
    await load(invalid);
    await q(".toast").filter({ hasText: message }).waitFor();
    assert.equal(
      await q(".learnRow").filter({ hasText: "roundtrip" }).count(),
      0,
    );
  }
  console.log(
    "PASS invalid JSON, notebook version, kernel language and malformed cell rejected",
  );
  await load(book);
  await q(".nbPython .ok").waitFor();
  assert.equal(await q(".nbCell").count(), 3);
  assert.equal(await q(".nbRead h1").innerText(), "课程导入");
  assert.equal(await q(".nbText").inputValue(), "原始资料");
  for (const action of ['[title="全部运行"]', ".nbRun"]) {
    await q(action).click();
    await q(".dialog").filter({ hasText: "允许此笔记本运行 Python" }).waitFor();
    await q(".dialog").getByText("取消").click();
    await q(".dialog").waitFor({ state: "hidden" });
    assert.match(await q(".nbDesk footer").innerText(), /变量未载入/);
    assert.match(await q(".nbOut").innerText(), /保存的结果 21/);
    assert.equal(await q(".nbOut b").count(), 0);
  }
  console.log(
    "PASS cancelled execution prompts again, preserves original output",
  );

  const profile = await app.evaluate(({ app }) => app.getPath("userData"));
  const target = path.join(profile, "export.ipynb");
  await app.evaluate(({ session, app }, file) => {
    app.ipynbReady = new Promise((resolve) => {
      session.defaultSession.once("will-download", (_, item) => {
        const name = item.getFilename();
        item.setSavePath(file);
        item.once("done", (_, state) => resolve({ name, state }));
      });
    });
  }, target);
  await q('[title="导出 .ipynb"]').click();
  const result = await app.evaluate(({ app }) =>
    Promise.race([
      app.ipynbReady,
      new Promise((resolve) => setTimeout(() => resolve("timeout"), 12000)),
    ]),
  );
  assert.deepEqual(result, { name: "roundtrip.ipynb", state: "completed" });
  const saved = JSON.parse(fs.readFileSync(target, "utf8"));
  assert.deepEqual(
    saved.cells.map((c) => c.id),
    ["intro", "calc", "extra"],
  );
  assert.deepEqual(
    saved.cells.map((c) => c.source),
    book.cells.map((c) =>
      Array.isArray(c.source) ? c.source.join("") : c.source,
    ),
  );
  assert.equal(saved.cells[1].execution_count, 7);
  assert.equal(saved.cells[1].outputs[0].text, "保存的结果 21\n");
  assert.deepEqual(saved.cells[1].outputs[1].data, {
    "text/plain": "静态文本",
  });
  assert.deepEqual(errors, []);
  console.log(
    "PASS import/export cell IDs, sources, count, plain output and MIME filtering",
  );
  const check = spawnSync(
    "python",
    [
      "-B",
      "-c",
      [
        "import sys, importlib.util",
        "if not importlib.util.find_spec('nbformat'): sys.exit(77)",
        "import nbformat, json",
        "with open(sys.argv[1], encoding='utf-8') as f: nbformat.validate(json.load(f))",
        "print(nbformat.__version__)",
      ].join("\n"),
      target,
    ],
    { windowsHide: true, encoding: "utf8", timeout: 30000 },
  );
  if (check.error?.code === "ENOENT" || check.status === 77)
    return console.log(
      "SKIP optional Python nbformat validation (dependency unavailable)",
    );
  assert.equal(check.status, 0, check.stderr || check.error?.message);
  console.log("PASS external Python nbformat.validate", check.stdout.trim());
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
