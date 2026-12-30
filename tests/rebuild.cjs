const assert = require("node:assert/strict"),
  fs = require("node:fs"),
  path = require("node:path");
const { createKernel } = require("../kernel.cjs");
const base = path.resolve(".tests");
fs.mkdirSync(base, { recursive: true });
const profile = fs.mkdtempSync(path.join(base, "rebuild-"));
const { handle, dispose } = createKernel({ app: { getPath: () => profile } });
const run = (bookId, code, rebuilt = false) =>
  handle("python:run", { bookId, code, track: true, rebuilt });
const bookId = "replay-" + require("node:crypto").randomUUID();
(async () => {
  const python = await handle("python:info");
  const source = process.argv.includes("--numpy")
    ? "import numpy as np; print(np.mean([77,79]))"
    : "import json; print(json.loads('78'))";
  const first = await run("source", source);
  console.log(first.provenance, first.outputs);
  assert.match(first.outputs.at(-1).text, /78/);
  const lock = first.provenance.lock;
  assert.deepEqual(lock.unresolved, []);
  if (process.argv.includes("--numpy")) assert.ok(lock.pins.numpy);
  const build = (cfg) => handle("python:rebuild", { bookId, lock: cfg });
  await assert.rejects(build({ ...lock, python: "3.0.1" }), /Python/);
  await assert.rejects(build({ ...lock, pins: { "--option": "1" } }), /依赖/);
  await assert.rejects(
    build({ ...lock, pins: { numpy: "1;command" } }),
    /依赖/,
  );
  await assert.rejects(
    build({ ...lock, pins: { "absent-test-dependency": "1.2" } }),
    /缺少/,
  );
  await assert.rejects(run(bookId, "pass", true), /重建/);
  assert.ok((await build(lock)).ok);
  const rebuilt = await run(bookId, source, true);
  console.log(rebuilt.provenance, rebuilt.outputs);
  assert.deepEqual(rebuilt.outputs, first.outputs);
  const test = await run(
    bookId,
    'import sys,os; print(sys.prefix != sys.base_prefix and sys.prefix == os.environ["VIRTUAL_ENV"])',
    true,
  );
  assert.match(test.outputs[0].text, /True/);
  assert.equal((await handle("python:info")).path, python.path);
  assert.match(
    (await run("source", 'import os;print("VIRTUAL_ENV" not in os.environ)'))
      .outputs[0].text,
    /True/,
  );
  console.log(
    "PASS fresh isolated venv, locked versions, no source environment change, invalid inputs rejected",
  );
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(dispose);
