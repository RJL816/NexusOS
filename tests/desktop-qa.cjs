const launch = require("./launch.cjs");
const fs = require("node:fs");
const assert = require("node:assert/strict");
// All interactions run in launch.cjs's disposable profile.
launch(async (p, shot, resize, app) => {
  const results = [],
    errors = [];
  p.on("pageerror", (e) => errors.push(e.stack || e.message));
  const q = (s) => p.locator(s),
    w = (id) => q('[data-app="' + id + '"]'),
    dock = (n) => q('.dock [aria-label="' + n + '"]').click();
  const key = (k) => p.keyboard.press(k),
    front = () => q(".win.front").getAttribute("data-app");
  const settled = () => p.waitForTimeout(350);
  const active = () =>
    p.evaluate(() => [
      document.activeElement.closest(".win")?.dataset.app,
      document.activeElement.tagName,
      document.activeElement.className,
    ]);
  const run = async (name, fn) => {
    let r;
    try {
      await p.reload();
      await q(".dock").waitFor();
      await resize(1360, 820);
      const detail = await fn();
      r = { name, pass: true, detail };
    } catch (e) {
      r = { name, pass: false, error: e.message.slice(0, 550) };
    }
    console.log(JSON.stringify(r));
    results.push(r);
    fs.writeFileSync(
      ".tests/desktop-qa.json",
      JSON.stringify({ results, errors }, null, 2),
    );
  };
  const drag = async (l, dx, dy) => {
    const rect = await l.boundingBox();
    const x = rect.x + rect.width / 2,
      y = rect.y + rect.height / 2;
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + dx, y + dy, { steps: 6 });
    await p.mouse.up();
    await p.waitForTimeout(120);
  };
  p.setDefaultTimeout(3800);
  await run("Notes editor focus after closing search", async () => {
    await key("Control+n");
    const el = w("notes").locator("textarea");
    await el.fill("first");
    await key("Control+k");
    await q(".search input").fill("search");
    await key("Escape");
    await p.keyboard.type("2");
    assert.equal(
      await el.inputValue(),
      "first2",
      JSON.stringify(await active()),
    );
  });
  await run("AI shortcut refocuses existing composer", async () => {
    await key("Control+j");
    const el = q(".composer textarea");
    await el.fill("one");
    await key("Control+n");
    const note = w("notes").locator("textarea");
    await note.fill("note");
    await key("Control+j");
    assert.equal(await front(), "ai");
    await p.keyboard.type("2");
    assert.equal(
      await el.inputValue(),
      "one2",
      JSON.stringify({ focus: await active(), note: await note.inputValue() }),
    );
  });
  await run(
    "Ordinary title clicks do not leave keyboard input in covered windows",
    async () => {
      await dock("文件");
      await key("Control+n");
      const note = w("notes").locator("textarea");
      await note.fill("original");
      const bar = w("files").locator(".title");
      await bar.click({ position: { x: 230, y: 4 } });
      assert.equal(await front(), "files");
      await p.keyboard.type("hidden");
      assert.equal(
        await note.inputValue(),
        "original",
        JSON.stringify({
          focus: await active(),
          note: await note.inputValue(),
        }),
      );
    },
  );
  await run("Search Ctrl+W should not dismiss the background app", async () => {
    await dock("文件");
    await key("Control+k");
    await q(".search input").fill("unknown");
    await key("Control+w");
    assert.equal(await w("files").count(), 1);
  });
  await run("Dock and titlebar drag/resize", async () => {
    await dock("文件");
    await settled();
    const el = w("files"),
      before = await el.boundingBox();
    await drag(el.locator(".title"), -95, -18);
    const moved = await el.boundingBox();
    assert.ok(moved.x < before.x - 75);
    await drag(el.locator(".resizer"), -65, -67);
    const after = await el.boundingBox();
    assert.ok(
      after.width < moved.width - 45 && after.height < moved.height - 50,
    );
    await el.locator(".title").dblclick();
    await settled();
    assert.equal((await el.boundingBox()).width, 1360);
    await el.locator(".title").dblclick();
    await settled();
    assert.deepEqual(await el.boundingBox(), after);
    await dock("文件");
    assert.ok(await el.isHidden());
    await dock("文件");
    await settled();
    assert.deepEqual(await el.boundingBox(), after);
    return { before, moved, after };
  });
  await run("Ctrl+Shift+D restores only previously shown apps", async () => {
    await dock("文件");
    await dock("文件");
    await dock("设置");
    await key("Control+Shift+d");
    await key("Control+Shift+d");
    assert.ok(
      (await w("files").isHidden()) && (await w("settings").isVisible()),
    );
  });
  await run(
    "Control center show desktop restores only previously shown apps",
    async () => {
      await dock("文件");
      await dock("文件");
      await dock("设置");
      await q('header [aria-label="控制中心"]').click();
      await q(".controls").getByText("显示桌面").click();
      await key("Control+Shift+d");
      assert.ok(
        (await w("files").isHidden()) && (await w("settings").isVisible()),
      );
    },
  );
  await run("Small desktop and overview", async () => {
    await resize(840, 560);
    const desktop = await q(".dock button").evaluateAll((ns) =>
      ns.map((n) => [
        n.ariaLabel,
        n.getBoundingClientRect().x,
        n.getBoundingClientRect().right,
      ]),
    );
    await shot("desktop-qa-small");
    for (const n of desktop) {
      assert.ok(n[1] > 0 && n[2] < 840);
      if (!["回收站", "启动台"].includes(n[0])) await dock(n[0]);
    }
    await q('header [aria-label="窗口总览"]').click();
    await p.waitForTimeout(300);
    await shot("desktop-qa-overview");
    const own = await q(".overviewHit").evaluateAll((nodes) =>
      nodes.map((node) => {
        const r = node.getBoundingClientRect();
        return [
          node.getAttribute("aria-label"),
          document
            .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
            ?.closest("button") === node,
        ];
      }),
    );
    assert.ok(own.length >= 10 && own.every((x) => x[1]), JSON.stringify(own));
    await q('[aria-label="切换到文件"]').click();
    assert.equal(await front(), "files");
    return own;
  });
  await run("Tiled panes stay split after host resize", async () => {
    await dock("文件");
    await key("Control+Alt+ArrowLeft");
    await dock("笔记");
    await key("Control+Alt+ArrowRight");
    await resize(840, 560);
    const left = await w("files").boundingBox(),
      right = await w("notes").boundingBox();
    await shot("desktop-qa-tiles");
    assert.ok(
      left.x + left.width <= right.x + 1,
      JSON.stringify({ left, right }),
    );
  });
  await run("Small right-tiled pane resizes within viewport", async () => {
    await resize(840, 560);
    await dock("文件");
    await key("Control+Alt+ArrowRight");
    await settled();
    const before = await w("files").boundingBox();
    await drag(w("files").locator(".resizer"), -10, -15);
    const after = await w("files").boundingBox();
    assert.ok(
      Math.abs(after.width - before.width) < 40,
      JSON.stringify({ before, after }),
    );
  });
  await run("Control center sliders survive reload", async () => {
    await q('header [aria-label="控制中心"]').click();
    await q(".controls").getByText("透明图标").click();
    const opacity = q(".controls input[type=range]");
    await opacity.press("End");
    await key("Escape");
    await p.waitForTimeout(120);
    await p.reload();
    await q(".desktop.clear").waitFor();
    await q('header [aria-label="控制中心"]').click();
    assert.equal(await opacity.inputValue(), "100");
  });
  await run(
    "Search overlay keeps keyboard navigation inside overlay",
    async () => {
      await key("Control+k");
      await q(".search input").fill("q4790151");
      await key("Tab");
      await key("Tab");
      const inside = await p.evaluate(
        () => !!document.activeElement.closest(".shield"),
      );
      assert.ok(inside, JSON.stringify(await active()));
    },
  );
  await run("Dock restore and overview preserve editor draft", async () => {
    await key("Control+n");
    const text = w("notes").locator("textarea");
    await text.fill("desktop draft");
    await dock("笔记");
    await dock("文件");
    await q('header [aria-label="窗口总览"]').click();
    await settled();
    await q('[aria-label="切换到笔记"]').click();
    assert.equal(await text.inputValue(), "desktop draft");
    assert.equal(await front(), "notes");
  });
  await run(
    "Clicking Dock icon for current app twice preserves its document",
    async () => {
      await key("Control+n");
      await w("notes").locator("textarea").fill("sticky");
      await dock("笔记");
      await dock("笔记");
      assert.equal(await w("notes").locator("textarea").inputValue(), "sticky");
    },
  );
  await run(
    "Overview keyboard escape restores minimized windows correctly",
    async () => {
      await dock("设置");
      await dock("设置");
      await dock("工具箱");
      await key("Control+ArrowUp");
      await q(".overview").waitFor();
      await key("Escape");
      assert.equal(await front(), "tools");
      assert.ok(await w("settings").isHidden());
    },
  );
  await run(
    "On small screens all visible Dock icon centers are hittable",
    async () => {
      await resize(840, 560);
      const notes = q('.dock [aria-label="笔记"]');
      await notes.hover();
      await settled();
      const blocked = await q(".dock button").evaluateAll((ns) =>
        ns
          .map((n) => {
            const r = n.querySelector(".icon").getBoundingClientRect();
            const hit = document
              .elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
              ?.closest("button");
            return [n.ariaLabel, hit?.ariaLabel];
          })
          .filter(([a, b]) => a !== b),
      );
      assert.deepEqual(blocked, []);
    },
  );
  if (results.some((x) => !x.pass) || errors.length) process.exitCode = 1;
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
