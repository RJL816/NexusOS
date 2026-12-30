const { createHash } = require("node:crypto");
const { createReadStream } = require("node:fs");

async function verify(path, sha512) {
  const hash = createHash("sha512");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  if (hash.digest("base64") !== sha512) throw Error("Invalid installer");
}
function createUpdates(client, currentVersion, notify) {
  let value = { status: client ? "idle" : "disabled", currentVersion },
    expected,
    path;
  const state = () => value;
  const emit = (status, extra = {}) => {
    value = { status, currentVersion, ...extra };
    notify(value);
    return value;
  };
  const error = (message) => emit("error", { message });
  if (!client) return { state, check: state, download: state, install: state };
  Object.assign(client, {
    autoDownload: false,
    autoInstallOnAppQuit: false,
    allowDowngrade: false,
    allowPrerelease: false,
    disableWebInstaller: true,
    logger: null,
  });
  client.on("error", () => {
    if (value.status === "installing") error("安装程序未能启动，请重新检查。");
  });
  client.on("download-progress", ({ percent }) => {
    if (
      value.status === "downloading" &&
      Number.isFinite(percent) &&
      Math.floor(percent) > value.percent
    )
      emit("downloading", {
        version: value.version,
        percent: Math.min(100, Math.floor(percent)),
      });
  });
  return {
    state,
    async check() {
      if (!["idle", "current", "error"].includes(value.status)) return value;
      emit("checking");
      try {
        const result = await client.checkForUpdates();
        if (!result) throw Error();
        if (!result.isUpdateAvailable) return emit("current");
        const { version, files } = result.updateInfo;
        const file = files?.[0];
        if (
          !/^\d+\.\d+\.\d+$/.test(version) ||
          files?.length !== 1 ||
          file?.url !== "NexusOS-Setup-" + version + ".exe" ||
          typeof file.sha512 !== "string" ||
          Buffer.from(file.sha512, "base64").length !== 64
        )
          return error("版本或安装包信息有误，已停止更新。");
        expected = file.sha512;
        return emit("available", { version });
      } catch {
        return error("暂时无法从 GitHub 获取更新，请稍后重试。");
      }
    },
    async download() {
      if (value.status !== "available") return value;
      const { version } = value;
      emit("downloading", { version, percent: 0 });
      try {
        [path] = await client.downloadUpdate();
        await verify(path, expected);
        return emit("downloaded", { version });
      } catch {
        return error("下载或校验失败，请重新检查更新。");
      }
    },
    async install() {
      if (value.status !== "downloaded") return value;
      emit("installing", { version: value.version });
      try {
        await verify(path, expected);
        client.quitAndInstall(true, true);
        return value;
      } catch {
        return error("安装包校验或启动失败，请重新检查更新。");
      }
    },
  };
}
module.exports = { createUpdates, verify };
