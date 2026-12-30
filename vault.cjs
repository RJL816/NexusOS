const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");

// Keep the request destination and key lookup inseparable. No provider IDs,
// model names, or fields imported from a workspace can select another key.
function address(input) {
  if (typeof input !== "string" || !/^https?:\/\//i.test(input.trim()))
    throw Error("请输入完整的 API 地址");
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    throw Error("请输入完整的 API 地址");
  }
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    url.username ||
    url.password ||
    /[?#\\\u0000-\u001f]/.test(input) ||
    /^https?:\/\/[^/]*@/i.test(input.trim())
  )
    throw Error("仅支持 HTTPS 或本机 HTTP，地址不能包含凭据或参数");
  url.pathname =
    url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "") +
    "/chat/completions";
  return url.href;
}

function createVault(profile, safeStorage) {
  const dir = path.join(profile, "model-keys");
  const session = new Map();
  const file = (url) =>
    path.join(dir, createHash("sha256").update(url).digest("hex") + ".bin");

  function available() {
    try {
      return (
        safeStorage.isEncryptionAvailable() &&
        (process.platform !== "linux" ||
          !["basic_text", "unknown"].includes(
            safeStorage.getSelectedStorageBackend(),
          ))
      );
    } catch {
      return false;
    }
  }

  function read(url) {
    if (session.has(url)) return session.get(url);
    const name = file(url);
    if (!fs.existsSync(name)) return "";
    if (available()) {
      try {
        const [endpoint, key] = JSON.parse(
          safeStorage.decryptString(fs.readFileSync(name)),
        );
        if (endpoint === url && typeof key === "string" && key) return key;
      } catch {
        /* The file may belong to a different OS account. */
      }
    }
    throw Error("无法解密此地址的 API Key，请重新填写或忘记密钥");
  }

  function store(url, key, remember) {
    const name = file(url);
    if (!remember) {
      // Only remove a disk key on an explicit change to session mode or Forget.
      fs.rmSync(name, { force: true });
      if (key) session.set(url, key);
      else session.delete(url);
      return;
    }
    if (!available()) throw Error("系统加密不可用，请选择「仅本次」");
    const encrypted = safeStorage.encryptString(JSON.stringify([url, key]));
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const tmp = name + "." + randomUUID();
    try {
      fs.writeFileSync(tmp, encrypted, {
        flag: "wx",
        mode: 0o600,
        flush: true,
      });
      fs.renameSync(tmp, name);
      session.delete(url);
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  }

  // Only this result crosses IPC. Never serialize exceptions from the OS or a
  // cipher implementation, which could include local paths or input values.
  function command(data) {
    let url;
    try {
      url = address(data?.url);
    } catch (err) {
      return { error: err.message };
    }
    const secure = available();
    try {
      switch (data.action) {
        case "status": {
          const key = read(url);
          return {
            secure,
            mode: session.has(url) ? "session" : key ? "saved" : "empty",
          };
        }
        case "forget":
          store(url, "", false);
          return { secure, mode: "empty" };
        case "save":
        case "scope": {
          const key = data.action === "scope" ? read(url) : data.key;
          if (
            typeof data.remember !== "boolean" ||
            typeof key !== "string" ||
            !/^[\x21-\x7e]{1,8192}$/.test(key.trim())
          )
            return { error: "请检查 API Key，不要包含空格或换行" };
          if (data.remember && !secure)
            return { error: "系统加密不可用，请选择「仅本次」" };
          store(url, key.trim(), data.remember);
          return { secure, mode: data.remember ? "saved" : "session" };
        }
        default:
          return { error: "未知密钥操作" };
      }
    } catch {
      return data.action === "status"
        ? {
            secure,
            mode: "locked",
            error: "此密钥无法解密，请重新填写或忘记密钥",
          }
        : { error: "密钥更新失败，请检查系统加密和存储权限" };
    }
  }

  function forRequest(input) {
    try {
      const url = address(input);
      const key = read(url);
      if (
        !key &&
        ["api.deepseek.com", "open.bigmodel.cn"].includes(new URL(url).hostname)
      )
        return { error: "请在「设置 → AI 模型」中填写 API Key" };
      return { url, key };
    } catch (err) {
      return { error: err.message };
    }
  }
  return { command, forRequest };
}

module.exports = { createVault };
