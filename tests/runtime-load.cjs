// Missing optional scripts must not prevent Electron from opening the workspace.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const base = path.resolve(".tests");
fs.mkdirSync(base, { recursive: true });
const dir = fs.mkdtempSync(path.join(base, "absent-runtime-"));
for (const name of ["environments.cjs", "kernel.cjs"])
  fs.copyFileSync(path.resolve(name), path.join(dir, name));
const { createKernel } = require(path.join(dir, "kernel.cjs"));
const { handle, dispose } = createKernel({ app: { getPath: () => dir } });
(async () => {
  const python = await handle("python:info");
  assert.ok(python.available);
  await assert.rejects(
    handle("python:rebuild", {
      bookId: "replay-" + require("node:crypto").randomUUID(),
      lock: { python: python.version, pins: {}, unresolved: [] },
    }),
    /rebuild\.py/,
  );
  await assert.rejects(
    handle("python:run", { bookId: "sample", code: "print(78)" }),
    /kernel\.py/,
  );
  console.log(
    "PASS missing runtime scripts do not break startup and are reported on demand",
  );
})().finally(dispose);
