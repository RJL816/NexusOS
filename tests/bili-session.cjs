// Exercise the real browser and course webviews with a local-only test site.
// No personal browser, login flow, Bilibili account, or external network is used.
const { _electron } = require("playwright-core");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");
const http = require("node:http");
const { once } = require("node:events");

const workspace = path.resolve(__dirname, "..");
const profile = path.join(
  workspace,
  ".tests",
  "session-" + Date.now() + "-" + process.pid,
);
const production = process.argv.includes("--packaged");
const partition = "persist:nexus-browser";
const browser = '[data-app="browser"] webview';
const player = '[data-app="lecture"] .lecSurface webview';
const hits = [];
const server = http.createServer((req, res) => {
  const signed = (req.headers.cookie || "").includes("nexus_test=local");
  hits.push([req.url, signed]);
  if (req.url === "/signin") {
    res.setHeader(
      "Set-Cookie",
      "nexus_test=local; Path=/; Max-Age=3600; HttpOnly; SameSite=Lax",
    );
  }
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(
    "<!doctype html><title>" +
      req.url.slice(1) +
      "</title>" +
      (req.url === "/signin"
        ? '<script>localStorage.setItem("nexus_test","saved")</script>'
        : "") +
      "<div>Local-only fixture</div>" +
      "<input id='fixture' autocomplete='off' style='position:fixed;left:10%;top:15%;width:80%;height:55%'>",
  );
});

async function exercise(origin, first) {
  const app = await _electron.launch({
    ...(production
      ? {
          executablePath: path.join(
            workspace,
            "release",
            "win-unpacked",
            "Nexus OS.exe",
          ),
        }
      : {}),
    args: [
      production ? "--user-data-dir=" + profile : ".",
      "--force-device-scale-factor=1",
      "--disable-background-timer-throttling",
      "--disable-renderer-backgrounding",
      "--disable-backgrounding-occluded-windows",
    ],
    cwd: workspace,
    env: { ...process.env, NEXUS_TEST_DIR: profile },
    timeout: 22000,
  });
  try {
    const page = await app.firstWindow();
    const location = await app.evaluate(
      ({ app, session, BrowserWindow }, { origin, partition }) => {
        const w = BrowserWindow.getAllWindows()[0];
        w.setOpacity(0);
        w.setSkipTaskbar(true);
        w.showInactive();
        const guest = session.fromPartition(partition);
        // Preserve the guest/host isolation boundary and stay local.
        guest.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (r, cb) => {
          if (r.url.startsWith(origin + "/")) return cb({});
          if (r.url.startsWith("https://player.bilibili.com/"))
            return cb({ redirectURL: origin + "/player" });
          if (r.url.startsWith("https://www.bilibili.com/video/"))
            return cb({ redirectURL: origin + "/original" });
          cb({ cancel: true });
        });
        return [
          app.isPackaged,
          app.getPath("userData").toLowerCase(),
          guest.isPersistent(),
          guest === session.defaultSession,
        ];
      },
      { origin, partition },
    );
    assert.deepEqual(location, [
      production,
      profile.toLowerCase(),
      true,
      false,
    ]);
    if (production) console.log("Testing isolated production application");
    page.setDefaultTimeout(12000);
    const q = (s) => page.locator(s);
    const dock = (name) => q('.dock [aria-label="' + name + '"]').click();
    const waitForGuest = async (s, title) => {
      await page.waitForFunction(
        ({ s, title }) => {
          try {
            return document.querySelector(s)?.getTitle() === title;
          } catch {
            return false;
          }
        },
        { s, title },
      );
      const el = q(s);
      assert.equal(await el.getAttribute("partition"), partition);
      const result = await el.evaluate((w) =>
        w.executeJavaScript(
          '[localStorage.getItem("nexus_test"), typeof window.desktop, typeof require, typeof window.onModelData]',
        ),
      );
      assert.deepEqual(result, [
        "saved",
        "undefined",
        "undefined",
        "undefined",
      ]);
    };
    await dock("浏览器");
    const input = q(
      '[data-app="browser"] input[placeholder="搜索网页或输入网址"]',
    );
    const route = first ? "signin" : "reopen";
    await input.fill(origin + "/" + route);
    await input.press("Enter");
    await waitForGuest(browser, route);
    assert.deepEqual(
      hits.find(([url]) => url === "/" + route),
      ["/" + route, !first],
    );

    await dock("学习中心");
    await q(".learnHub").getByText("B 站课程").first().click();
    if (first) {
      await q(".lecField input").fill("BV1o4411M71o");
      await q(".lecJoin .lecBlue").click();
    } else {
      await q(".lecRecent").first().click();
    }
    await waitForGuest(player, "player");
    const toggle = q('[data-app="lecture"] .siteToggle');
    const draft = q('[data-app="lecture"] .lecCapture textarea');
    const before = await q(browser).evaluate((w) => w.getZoomFactor());
    await draft.fill("切换到原站时保留的测试草稿");
    await toggle.click();
    await waitForGuest(player, "original");
    assert.deepEqual(
      hits.find(([u]) => u === "/original"),
      ["/original", true],
    );
    // Electron's site zoom setting normally affects all views of a host.
    // Keep the lesson's responsive scaling local to its own element.
    const checkOriginal = async () => {
      await page.waitForFunction(async (selector) => {
        const el = document.querySelector(selector);
        if (!el) return false;
        const parent = el.parentElement.getBoundingClientRect();
        const area = el.getBoundingClientRect();
        const innerWidth = await el.executeJavaScript("window.innerWidth");
        return (
          Math.abs(area.width - parent.width) <= 2 &&
          Math.abs(area.height - parent.height) <= 2 &&
          innerWidth >= 1080
        );
      }, player);
      assert.equal(await q(browser).evaluate((w) => w.getZoomFactor()), before);
      assert.equal(await q(player).evaluate((w) => w.getZoomFactor()), 1);
    };
    await checkOriginal();
    await app.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0].setSize(920, 690);
    });
    await page.waitForFunction(() => window.innerWidth <= 920);
    await checkOriginal();
    await toggle.click();
    await waitForGuest(player, "player");
    assert.equal(await draft.inputValue(), "切换到原站时保留的测试草稿");
    assert.equal(await q(browser).evaluate((w) => w.getZoomFactor()), before);
    console.log(
      "PASS original page shares session, scales locally after resize, keeps the draft",
    );
    const views = hits.filter(([u]) => u === "/player");
    assert.ok(views.length > 0 && views.every(([, signed]) => signed));
    const isolated = await app.evaluate(async ({ session }, origin) => {
      const result = await session.defaultSession.fetch(origin + "/desktop");
      return result.ok;
    }, origin);
    assert.equal(isolated, true);
    assert.deepEqual(
      hits.find(([u]) => u === "/desktop"),
      ["/desktop", false],
    );
    assert.equal(
      await page.evaluate(() => localStorage.getItem("nexus_test")),
      null,
    );
    assert.equal(await page.evaluate(() => typeof window.desktop), "function");
    console.log(
      "PASS",
      first ? "initial launch" : "full restart",
      "guest state shared by browser and course, host session isolated, no Node or desktop bridge in guests",
    );
    if (first) {
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0].setSize(1440, 900);
      });
      await page.keyboard.press("Control+Alt+ArrowLeft");
      await dock("浏览器");
      await page.keyboard.press("Control+Alt+ArrowRight");
      await q('.win.front[data-app="browser"][data-layout="right"]').waitFor();
      await q('.win[data-app="lecture"][data-layout="left"]').waitFor();

      // The host can stay blurred across all three clicks. Do not focus a
      // view from the test: only a click inside each real guest may do that.
      const typeIn = async (selector, keyCode, expected) => {
        const box = await q(selector).boundingBox();
        await page.mouse.click(
          box.x + box.width * 0.3,
          box.y + box.height * 0.4,
        );
        await page.waitForFunction(async (s) => {
          const el = document.querySelector(s);
          return (
            !!el.closest(".win.front") &&
            (await el.executeJavaScript(
              "document.activeElement.id === 'fixture'",
            ))
          );
        }, selector);
        // The hidden host's CDP keyboard cannot target a guest. Resolve the
        // real foreground guest after the click, then send only the character.
        const id = await q(".win.front webview").evaluate((el) =>
          el.getWebContentsId(),
        );
        await app.evaluate(
          ({ webContents }, [id, keyCode]) => {
            webContents.fromId(id).sendInputEvent({ type: "char", keyCode });
          },
          [id, keyCode],
        );
        await page.waitForFunction(
          async ([s, value]) => {
            const el = document.querySelector(s);
            return (
              (await el.executeJavaScript("document.activeElement.value")) ===
              value
            );
          },
          [selector, expected],
        );
      };
      await typeIn(player, "x", "x");
      await typeIn(browser, "y", "y");
      await typeIn(player, "x", "xx");
      assert.equal(
        await q(browser).evaluate((el) =>
          el.executeJavaScript("document.querySelector('#fixture').value"),
        ),
        "y",
      );
      assert.equal(await draft.inputValue(), "切换到原站时保留的测试草稿");
      console.log(
        "PASS native clicks between course and browser guests retain input focus and draft",
      );
    }
  } finally {
    await app.close();
  }
}

async function run() {
  fs.mkdirSync(path.dirname(profile), { recursive: true });
  fs.mkdirSync(profile);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  try {
    await exercise(origin, true);
    hits.length = 0;
    await exercise(origin, false);
  } finally {
    server.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
