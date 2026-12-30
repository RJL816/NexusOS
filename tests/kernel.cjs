// Standalone integration check. Does not open Electron, load any notebook, or need a network.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createKernel } = require("../kernel.cjs");

const base = path.resolve(__dirname, "..", ".tests");
fs.mkdirSync(base, { recursive: true });
const profile = fs.mkdtempSync(path.join(base, "kernel-"));
const app = { getPath: () => profile };
const dialog = { showOpenDialog: async () => ({ canceled: true }) };
const { handle, dispose } = createKernel({ app, dialog });
const run = (code, bookId = "math") => handle("python:run", { bookId, code });
const value = (response) => response.outputs.at(-1).data["text/plain"];
const stop = (bookId = "math") => handle("python:stop", { bookId });

async function check() {
  process.env.NEXUS_KERNEL_SECRET_SENTINEL = "do not inherit";
  assert.equal(await handle("python:dataFile"), null);
  const sample = path.join(profile, "课程 表格.XLSX");
  dialog.showOpenDialog = async (_window, options) => {
    assert.deepEqual(options.properties, ["openFile"]);
    assert.deepEqual(options.filters[0].extensions, [
      "csv",
      "tsv",
      "xlsx",
      "json",
    ]);
    return { filePaths: [sample] };
  };
  // Return just the selected path even without a readable file or a running interpreter.
  assert.deepEqual(await handle("python:dataFile"), { path: sample });
  dialog.showOpenDialog = async () => ({
    filePaths: [path.join(profile, "sample.py")],
  });
  await assert.rejects(handle("python:dataFile"), /CSV/);
  dialog.showOpenDialog = async () => ({ canceled: true });
  const info = await handle("python:info");
  assert.ok(info.available, info.error);
  console.log("Python", info.version);
  assert.deepEqual(await handle("python:choose"), info);
  dialog.showOpenDialog = async () => ({
    filePaths: [path.join(profile, "not-python.exe")],
  });
  await assert.rejects(handle("python:choose"), /Python/);
  assert.deepEqual(await handle("python:info"), info);
  dialog.showOpenDialog = async () => ({ filePaths: [info.path] });
  assert.deepEqual(await handle("python:choose"), info);
  dispose();
  assert.deepEqual(await handle("python:info"), info);

  const first = await run("n = 6\nprint('你好，课程')\nn * 7");
  assert.equal(first.count, 1);
  assert.equal(first.outputs[0].text, "你好，课程\n");
  assert.equal(first.outputs[1].output_type, "execute_result");
  assert.equal(first.outputs[1].execution_count, 1);
  assert.equal(value(first), "42");
  assert.ok(first.elapsedMs >= 0);
  assert.deepEqual(await handle("python:choose"), info);
  assert.equal(value(await run("n + _")), "48");
  assert.equal(
    value(await run("import os\n'NEXUS_KERNEL_SECRET_SENTINEL' in os.environ")),
    "False",
  );
  assert.equal(value(await run("os.write(1, b'raw fd writes')\n42")), "42");
  assert.equal(value(await run("'n' in globals()", "physics")), "False");
  assert.equal((await run("1 + 1;")).outputs.length, 0);
  assert.equal(
    (await run("import sys\nprint('warning', file=sys.stderr)")).outputs[0]
      .name,
    "stderr",
  );
  assert.equal((await run("input()")).outputs[0].ename, "EOFError");
  assert.equal((await run("if True")).outputs[0].ename, "SyntaxError");
  await run("def divide(x):\n    return n / x");
  const error = (await run("divide(0)")).outputs[0];
  assert.equal(error.ename, "ZeroDivisionError");
  assert.match(error.traceback.join("\n"), /return n \/ x/);
  assert.equal(value(await run("divide(2)")), "3.0");
  const limited = await run("print('a' * 500000)");
  assert.ok(limited.outputs[0].text.length <= 120000);
  assert.match(limited.outputs.at(-1).text, /截断/);
  console.log(
    "State, UTF-8, environment, errors, isolation and output limits passed.",
  );

  const deps = await run(
    "import importlib.util\nall(importlib.util.find_spec(p) for p in ('numpy', 'pandas', 'matplotlib'))",
  );
  if (value(deps) === "True") {
    const table = await run(
      "import numpy as np, pandas as pd\npd.DataFrame({'成绩': np.arange(60)})",
    );
    const data =
      table.outputs.at(-1).data?.["application/vnd.nexus.table+json"];
    assert.ok(data, JSON.stringify(table));
    assert.equal(data.total, 60);
    assert.equal(data.rows.length, 50);
    assert.deepEqual(data.rows[1], ["1", "1"]);
    const plot = await run(
      "import matplotlib.pyplot as plt\nplt.plot([1, 3, 2]);",
    );
    assert.ok(
      plot.outputs.at(-1).data?.["image/png"]?.startsWith("iVBORw0KGgo"),
      JSON.stringify(plot).slice(0, 800),
    );
    assert.equal(value(await run("plt.get_fignums()")), "[]");
    const shown = await run(
      "import warnings\nwarnings.warn('keep me')\nplt.plot([-2, 3])\nplt.title('趋势')\nplt.xlabel('日期')\nplt.ylabel('学习时间')\nplt.show()",
    );
    assert.ok(shown.outputs.some((o) => o.data?.["image/png"]));
    const warnings = shown.outputs
      .filter((o) => o.name === "stderr")
      .map((o) => o.text)
      .join("");
    assert.match(warnings, /keep me/);
    assert.doesNotMatch(warnings, /FigureCanvasAgg is non-interactive/);
    if (
      process.platform === "win32" &&
      fs.existsSync(path.join(process.env.SystemRoot, "Fonts", "msyh.ttc"))
    ) {
      assert.doesNotMatch(warnings, /Glyph .+ missing from font/);
    }
    console.log("NumPy, pandas and inline PNGs passed.");
  } else {
    console.log(
      "Skipped optional checks for NumPy, pandas and Matplotlib (not installed).",
    );
  }

  const pending = assert.rejects(run("import time\ntime.sleep(4)"), /停止/);
  await assert.rejects(run("n"), /等待/);
  await new Promise((resolve) => setTimeout(resolve, 180));
  await stop();
  await pending;
  assert.equal((await run("1")).count, 1);
  await handle("python:reset", { bookId: "math" });
  assert.equal((await run("1")).count, 1);
  await handle("python:close", { bookId: "math" });
  await assert.rejects(run("x".repeat(512001)), /拆分/);
  dispose();
  assert.equal((await run("2 + 2", "physics")).count, 1);
  console.log("Stop, reset, close, reload and reuse passed.");
}

check()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    dispose();
    if (
      path.dirname(profile) === base &&
      path.basename(profile).startsWith("kernel-")
    ) {
      fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
    }
  });
