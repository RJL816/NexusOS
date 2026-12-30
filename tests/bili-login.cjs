const assert = require("node:assert/strict");
const path = require("node:path");
const online = process.argv.includes("--online");
const signin = "https://passport.bilibili.com/login";
const home = "https://www.bilibili.com/";
const blocked = "https://example.invalid/login";

// Local fixtures intercept requests in the isolated browser partition only.
// --online checks only the official login page origin and window preferences.
// It never inspects the login page body, credentials, QR codes, or site data.
require("./launch.cjs")(async (p, _shot, _resize, app) => {
  const dir = await app.evaluate(
    async ({ app, BrowserWindow, session }, online) => {
      const parent = BrowserWindow.getAllWindows()[0];
      const guest = session.fromPartition("persist:nexus-browser");
      const probe = {
        parent,
        guest,
        requests: [],
        blocked: [],
        redirects: [],
        visible: 0,
        failed: false,
        httpError: false,
        cancelBeforeLoad: false,
        responseStatus: null,
      };
      app.loginProbe = probe;
      app.on("browser-window-created", (_event, popup) => {
        if (popup === parent) return;
        probe.popup = popup;
        popup.setOpacity(0);
        popup.setSkipTaskbar(true);
        popup.webContents.setAudioMuted(true);
        popup.on("show", () => probe.visible++);
        if (probe.cancelBeforeLoad) setImmediate(() => popup.close());
        popup.webContents.on("did-navigate", (_evt, _url, status) => {
          probe.responseStatus = status;
        });
        popup.webContents.on("will-navigate", (evt, url) => {
          queueMicrotask(() => {
            if (evt.defaultPrevented) probe.blocked.push(url);
          });
        });
        popup.webContents.on("will-redirect", (evt, url) => {
          queueMicrotask(() => {
            if (evt.defaultPrevented) probe.redirects.push(url);
          });
        });
      });
      if (!online) {
        guest.protocol.handle("https", (req) => {
          const u = new URL(req.url);
          probe.requests.push(u.href);
          if (probe.failed) return Response.error();
          if (probe.httpError)
            return new Response("Temporary error", { status: 503 });
          if (probe.cancelBeforeLoad)
            return new Promise((resolve) =>
              setTimeout(() => resolve(new Response("Late response")), 500),
            );
          if (probe.externalRedirect || u.pathname === "/redirect")
            return Response.redirect("https://example.invalid/login", 302);
          return new Response(
            "<!doctype html><title>Mock login</title><p>Only for automated tests.</p>",
            {
              headers: {
                "Content-Type": "text/html; charset=utf-8",
                "Cache-Control": "no-store",
              },
            },
          );
        });
      }
      return app.getPath("userData");
    },
    online,
  );
  assert.equal(path.dirname(dir), path.resolve(".tests"));
  assert.match(path.basename(dir), /^session-\d+$/);
  async function begin() {
    const ready = app.waitForEvent("window", { timeout: 15000 });
    await p.evaluate(() => {
      window.loginResult = window.desktop("bili:login");
    });
    return ready;
  }
  async function inspect() {
    const info = await app.evaluate(({ app, BrowserWindow, session }) => {
      const { popup, guest, parent } = app.loginProbe;
      const w = popup.webContents;
      const prefs = w.getLastWebPreferences();
      return {
        shared: w.session === guest,
        hostIsolated: w.session !== session.defaultSession,
        parent: popup.getParentWindow() === parent,
        modal: popup.isModal(),
        popupCount: BrowserWindow.getAllWindows().length - 1,
        sandbox: prefs.sandbox,
        contextIsolation: prefs.contextIsolation,
        node: !!prefs.nodeIntegration,
        webview: !!prefs.webviewTag,
        preload: !!prefs.preload,
        webSecurity: prefs.webSecurity,
      };
    });
    assert.deepEqual(info, {
      shared: true,
      hostIsolated: true,
      parent: true,
      modal: true,
      popupCount: 1,
      sandbox: true,
      contextIsolation: true,
      node: false,
      webview: false,
      preload: false,
      webSecurity: true,
    });
  }
  const close = async () =>
    app.evaluate(({ app }) => {
      app.loginProbe.popup.close();
    });
  const result = async () =>
    p.evaluate(() =>
      Promise.race([
        window.loginResult,
        new Promise((resolve) => setTimeout(() => resolve("timeout"), 8500)),
      ]),
    );
  const popup = await begin();
  await popup.waitForURL(signin + "**", {
    waitUntil: "load",
    timeout: 20000,
  });
  await inspect();
  assert.equal(
    await app.evaluate(({ app }) => app.loginProbe.responseStatus),
    200,
  );
  assert.equal(new URL(popup.url()).searchParams.get("gourl"), home);
  if (!online) {
    assert.deepEqual(
      await popup.evaluate(() => [
        typeof window.desktop,
        typeof window.require,
        typeof window.onModelData,
        typeof window.process,
      ]),
      Array(4).fill("undefined"),
    );
    await p.evaluate(() => {
      window.again = window.desktop("bili:login");
    });
    await p.waitForTimeout(120);
    await inspect();
    await popup.evaluate((url) => {
      window.open(url, "_blank");
    }, blocked);
    for (const next of [
      blocked,
      "https://www.bilibili.com.invalid/login",
      "https://www.bilibili.com:9443/",
    ]) {
      await popup.evaluate((url) => {
        location.assign(url);
      }, next);
      await p.waitForTimeout(120);
      assert.ok(popup.url().startsWith(signin));
    }
    await popup.evaluate(() => {
      location.assign("https://passport.bilibili.com/redirect");
    });
    await p.waitForTimeout(220);
    await inspect();
    const events = await app.evaluate(({ app }) => {
      const { requests, redirects, blocked } = app.loginProbe;
      return { requests, redirects, blocked };
    });
    assert.equal(events.blocked.length, 3);
    assert.ok(events.redirects.includes(blocked));
    assert.ok(
      !events.requests.some(
        (s) => s.includes("invalid") || s.includes(":9443"),
      ),
    );
    console.log(
      "PASS shared browser partition, host isolation, singleton, denied navigation, redirect and popup",
    );
  }
  await close();
  assert.deepEqual(await result(), { returned: false, failed: false });
  if (online) {
    console.log(
      "PASS official login page loaded with HTTP 200, isolated and closed without interacting",
    );
    return;
  }
  assert.deepEqual(await p.evaluate(() => window.again), {
    returned: false,
    failed: false,
  });
  const success = await begin();
  await success.waitForURL(signin + "**", { waitUntil: "domcontentloaded" });
  await success.evaluate((home) => {
    location.assign(home);
  }, home);
  assert.deepEqual(await result(), { returned: true, failed: false });
  await app.evaluate(({ app }) => {
    app.loginProbe.cancelBeforeLoad = true;
  });
  await p.evaluate(() => {
    window.loginResult = window.desktop("bili:login");
  });
  assert.deepEqual(await result(), { returned: false, failed: false });
  await app.evaluate(({ app }) => {
    app.loginProbe.cancelBeforeLoad = false;
    app.loginProbe.httpError = true;
  });
  await p.evaluate(() => {
    window.loginResult = window.desktop("bili:login");
  });
  assert.deepEqual(await result(), { returned: false, failed: true });
  await app.evaluate(({ app }) => {
    app.loginProbe.httpError = false;
    app.loginProbe.externalRedirect = true;
  });
  await p.evaluate(() => {
    window.loginResult = window.desktop("bili:login");
  });
  assert.deepEqual(await result(), { returned: false, failed: true });
  await app.evaluate(({ app }) => {
    app.loginProbe.externalRedirect = false;
    app.loginProbe.failed = true;
  });
  await p.evaluate(() => {
    window.loginResult = window.desktop("bili:login");
  });
  assert.deepEqual(await result(), { returned: false, failed: true });
  assert.equal(
    await app.evaluate(
      ({ BrowserWindow }) => BrowserWindow.getAllWindows().length,
    ),
    1,
  );
  console.log(
    "PASS cancel, official return with automatic close, failed loading and cleanup",
  );
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
