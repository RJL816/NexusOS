const { BrowserWindow } = require("electron");

// The account flow stays in Bilibili's own top-level page. Nexus never
// receives passwords, QR codes or cookie values.
function official(url) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      (u.hostname === "bilibili.com" || u.hostname.endsWith(".bilibili.com"))
    );
  } catch {
    return false;
  }
}
let pending;
function login(parent) {
  if (pending && !pending.popup.isDestroyed()) {
    pending.popup.focus();
    return pending.result;
  }
  const popup = new BrowserWindow({
    parent,
    modal: true,
    width: 990,
    height: 705,
    show: false,
    autoHideMenuBar: true,
    title: "登录 B 站 · 完成后关闭此窗口",
    webPreferences: {
      partition: "persist:nexus-browser",
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webviewTag: false,
      webSecurity: true,
    },
  });
  const wc = popup.webContents,
    jar = wc.session.cookies;
  const blocked = (e, url) => {
    if (!official(url)) e.preventDefault();
  };
  wc.on("will-navigate", blocked);
  wc.on("will-redirect", blocked);
  wc.on("page-title-updated", (e) => e.preventDefault());
  wc.setWindowOpenHandler(() => ({ action: "deny" }));
  let returned = false,
    failed = false,
    closing = false;
  popup.once("close", () => {
    closing = true;
    setTimeout(() => {
      if (!popup.isDestroyed()) popup.destroy();
    }, 5000).unref();
  });
  wc.on("did-navigate", (_, url, code) => {
    if (code >= 400) {
      failed = true;
      popup.close();
      return;
    }
    if (
      official(url) &&
      new URL(url).hostname === "www.bilibili.com" &&
      new URL(url).pathname === "/"
    ) {
      returned = true;
      popup.close();
    }
  });
  const result = new Promise((resolve) => {
    popup.once("closed", async () => {
      pending = null;
      try {
        await jar.flushStore();
      } catch {
        failed = true;
      }
      resolve({ returned, failed });
    });
  });
  pending = { popup, result };
  popup.once("ready-to-show", () => {
    if (!popup.isDestroyed()) popup.show();
  });
  popup
    .loadURL(
      "https://passport.bilibili.com/login?gourl=https%3A%2F%2Fwww.bilibili.com%2F",
    )
    .catch((e) => {
      if (closing || e.code === "ERR_ABORTED" || popup.isDestroyed()) return;
      failed = true;
      popup.close();
    });
  return result;
}
module.exports = { login };
