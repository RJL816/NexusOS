const test = require("node:test");
const assert = require("node:assert/strict");
const model = import("../src/dockMath.mjs");
test("Pinned apps are optional, unique and independent of running windows", async () => {
  const { pinsFor, groups, defaultPins, reorder } = await model;
  assert.deepEqual(pinsFor({ dockPins: null }), defaultPins);
  assert.deepEqual(pinsFor({ dockPins: [] }), []);
  assert.deepEqual(groups({ dockPins: [], dockFavorites: true }, []).all, [
    "files",
    "launch",
    "favorites",
    "bin",
  ]);
  const cfg = {
    dockPins: [
      "paper",
      "paper",
      "launch",
      "preview",
      "bin",
      "__proto__",
      "files",
      "insight",
      "unknown",
      null,
    ],
  };
  assert.deepEqual(pinsFor(cfg), ["paper", "insight"]);
  const pins = reorder(pinsFor(cfg), "insight", -3);
  assert.deepEqual(pins, ["insight", "paper"]);
  assert.deepEqual(reorder(pins, "paper", null), ["insight"]);
  assert.deepEqual(reorder(pins, "launch", 1), pins);
  assert.deepEqual(reorder(pins, "notes", 9), ["insight", "paper", "notes"]);
  assert.deepEqual(
    groups(cfg, [
      "paper",
      "files",
      "notes",
      "preview",
      "notes",
      "lecture",
      "bin",
    ]),
    {
      pinned: ["paper", "insight"],
      other: ["notes", "lecture", "preview"],
      all: [
        "files",
        "launch",
        "paper",
        "insight",
        "notes",
        "lecture",
        "preview",
        "bin",
      ],
    },
  );
});
test("The size budget includes both dividers, live apps and the last Trash slot", async () => {
  const { dockSize, MIN_SIZE, MAX_SIZE } = await model;
  for (const width of [720, 800, 840, 1024, 1120, 1279, 1440, 1920, 2560])
    for (const apps of [3, 10, 14, 16, 17, 18])
      for (const separate of [false, true])
        for (const preference of [
          undefined,
          null,
          "bad",
          -99,
          32,
          48,
          59,
          64,
          200,
        ]) {
          const m = dockSize(width, apps, separate, preference);
          assert.equal(m.scroll, false);
          assert.ok(
            m.total <= width - 24 && m.size <= MAX_SIZE && m.size >= 28,
          );
          assert.equal(
            m.total,
            12 + apps * m.pitch + (separate ? 2 : 1) * m.divider,
          );
        }
  assert.equal(dockSize(430, 17, true, 60).scroll, true);
  assert.equal(dockSize(1800, 14, false, 1).size, MIN_SIZE);
  assert.equal(dockSize(2000, 14, false, 500).size, MAX_SIZE);
});
test("The lens stays anchored, has no overlaps and fits even at screen edges", async () => {
  const { dockSize, lensLayout } = await model;
  for (const width of [720, 840, 1023, 1280, 1440, 1920])
    for (const count of [6, 14, 17, 18]) {
      const { size, pitch, divider, total } = dockSize(
        width,
        count,
        count === 17,
        54,
      );
      let x = 6;
      const entries = [];
      const add = (width, divider = false) => {
        entries.push({ width, center: x + width / 2, divider });
        x += width;
      };
      for (let i = 0; i < count; i++) {
        if (i === count - 1 || (count === 17 && i === 13)) add(divider, true);
        add(pitch);
      }
      const room = (width - total) / 2 - 10;
      for (let pos = -10; pos < total + 10; pos += 2.25) {
        const { result, left, right } = lensLayout(
          entries,
          pos,
          pitch,
          size * 0.48,
          room,
        );
        assert.ok(
          left >= 0 &&
            right >= 0 &&
            left <= room + 0.001 &&
            right <= room + 0.001,
        );
        let end = 6 - left;
        entries.forEach((slot, i) => {
          const { move, add } = result[i];
          const x = slot.center + move - (slot.width + add) / 2;
          assert.ok(Math.abs(end - x) < 1e-6);
          assert.ok(add >= 0 && add <= size * 0.48);
          if (slot.divider) assert.equal(add, 0);
          end = x + slot.width + add;
          if (!slot.divider) {
            assert.ok(x <= slot.center - 2.999);
            assert.ok(end >= slot.center + 2.999);
          }
          if (Math.abs(pos - slot.center) < slot.width / 2)
            assert.ok(pos >= x - 0.001 && pos <= end + 0.001);
        });
        assert.ok(Math.abs(end - (total + right - 6)) < 1e-6);
      }
      assert.ok(
        lensLayout(entries, undefined, pitch, size * 0.48, room).result.every(
          (p) => !p.add && !p.move,
        ),
      );
    }
});

test("Each material, application icon and translucent symbol resolves within the local vector atlas", async () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const read = (name) =>
    fs.readFileSync(path.resolve(__dirname, "../src", name), "utf8");
  const svg = read("artwork.svg");
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const symbols = new Set(ids);
  assert.equal(symbols.size, ids.length, "Duplicate SVG symbol");
  for (const [, ref] of svg.matchAll(/(?:href="#|url\(#)([\w-]+)/g))
    assert.ok(symbols.has(ref), "Missing SVG reference: " + ref);
  const { launcherIds } = await model;
  for (const app of [
    ...launcherIds,
    "launch",
    "preview",
    "search",
    "favorites",
    "bin-full",
  ]) {
    if (app === "tasks") continue; // Calendar is drawn from today's date.
    assert.ok(symbols.has(app), app);
    if (!["bin-full", "bin", "favorites"].includes(app))
      assert.ok(symbols.has("etched-" + app), "etched-" + app);
  }
});
