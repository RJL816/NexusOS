const assert = require("node:assert/strict");
const launch = require("./launch.cjs");
launch(async (p, shot, resize) => {
  const q = (sel) => p.locator(sel),
    errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const session = await p.context().newCDPSession(p);
  await session.send("Performance.enable");
  const measure = async () =>
    Object.fromEntries(
      (await session.send("Performance.getMetrics")).metrics.map((row) => [
        row.name,
        row.value,
      ]),
    );
  for (const [w, h] of [
    [1440, 900],
    [1470, 930],
    [840, 560],
  ]) {
    await resize(w, h);
    await p.mouse.move(60, 134);
    await p.waitForTimeout(440);
    const points = await q(".dock [data-dock-id]").evaluateAll((icons) =>
      icons.map((el) => {
        const b = el.getBoundingClientRect();
        return {
          id: el.dataset.dockId,
          x: Math.floor(b.x + b.width / 2),
          y: Math.floor(b.y + b.height / 2),
        };
      }),
    );
    const first = points[0],
      last = points.at(-1);
    await p.evaluate(() => {
      const dock = document.querySelector(".dock");
      let id, then;
      const report = { deltas: [], frames: 0, mutations: 0, long: 0 };
      const observer = new MutationObserver((changes) => {
        report.mutations += changes.length;
      });
      observer.observe(dock, {
        subtree: true,
        attributes: true,
        attributeFilter: ["style"],
      });
      function frame(t) {
        if (then) {
          const dt = t - then;
          report.deltas.push(dt);
          if (dt > 50) report.long++;
        }
        report.frames++;
        then = t;
        id = requestAnimationFrame(frame);
      }
      id = requestAnimationFrame(frame);
      window.endDockSampling = () => {
        cancelAnimationFrame(id);
        observer.disconnect();
        const times = report.deltas.sort((a, b) => a - b);
        return {
          frames: report.frames,
          mutations: report.mutations,
          medianMs: times[Math.floor(times.length * 0.5)],
          p95Ms: times[Math.floor(times.length * 0.95)],
          gapsOver50Ms: report.long,
        };
      };
    });
    const start = await measure();
    await p.mouse.move(first.x, first.y);
    await p.mouse.move(last.x, last.y, { steps: 56 });
    await p.mouse.move(first.x, first.y, { steps: 56 });
    const report = await p.evaluate(() => window.endDockSampling());
    const finish = await measure();
    for (const field of [
      "LayoutCount",
      "RecalcStyleCount",
      "LayoutDuration",
      "RecalcStyleDuration",
    ])
      report[field] = +(finish[field] - start[field]).toFixed(4);
    console.log("Dock sweep", w, JSON.stringify(report));
    assert.ok(report.frames > 1);
    for (const { x, y, id } of points) {
      await p.mouse.move(x, y);
      const hit = await p.evaluate(
        ([x, y]) =>
          document.elementFromPoint(x, y)?.closest("[data-dock-id]")?.dataset
            .dockId,
        [x, y],
      );
      assert.equal(hit, id, "moving pointer at " + w + " px missed " + id);
    }
    // Cross the entire Dock in one event, even after the opposite end has
    // reached full magnification. Check actual DOM hits before it can settle.
    for (const target of [points.at(-2), first, last, points[1]]) {
      await p.mouse.move(target.x, target.y);
      await p.waitForTimeout(300);
      const misses = await p.evaluate((anchors) => {
        return anchors.filter(({ x, y, id }) =>
          [x - 1, x, x + 1].some(
            (a) =>
              document.elementFromPoint(a, y)?.closest("[data-dock-id]")
                ?.dataset.dockId !== id,
          ),
        );
      }, points);
      assert.deepEqual(
        misses,
        [],
        "resting centers with " + target.id + " enlarged",
      );
    }
    await p.mouse.move(60, 134);
    await p.waitForTimeout(600);
    const idle = await q(".dock").evaluate(async (dock) => {
      let mutations = 0;
      const observer = new MutationObserver(
        (changes) => (mutations += changes.length),
      );
      observer.observe(dock, {
        subtree: true,
        attributes: true,
        attributeFilter: ["style"],
      });
      await new Promise((resolve) => setTimeout(resolve, 325));
      observer.disconnect();
      return {
        mutations,
        animated: dock
          .getAnimations({ subtree: true })
          .filter((a) => a.playState === "running").length,
        transforms: [...dock.children].filter((el) => el.style.transform)
          .length,
      };
    });
    assert.deepEqual(idle, { mutations: 0, animated: 0, transforms: 0 });
    console.log("PASS", w, "rapid target hits and no Dock activity while idle");
  }
  assert.deepEqual(errors, []);
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
