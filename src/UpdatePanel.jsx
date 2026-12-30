import { useEffect, useState } from "react";
import { DownloadCloud, ArrowUpRight, RefreshCw } from "lucide-react";
import { ask, toast, S, show, saveBeforeRestart } from "./model";
import { version } from "../package.json";
import "./updates.css";

export function UpdateSignal() {
  const [offer, set] = useState(null);
  useEffect(
    () =>
      window.onNexusUpdate?.((s) => {
        if (
          s.status !== "available" ||
          S.wins.some((w) => w.id === "settings" && w.page === 3 && !w.min)
        )
          set(null);
        else set(s.version);
      }),
    [],
  );
  useEffect(() => {
    if (offer) {
      const timer = setTimeout(() => set(null), 15000);
      return () => clearTimeout(timer);
    }
  }, [offer]);
  if (!offer) return null;
  return (
    <div className="osOffer" role="status">
      <DownloadCloud size={19} /> Nexus OS {offer} 可用
      <button
        onClick={() => {
          set(null);
          show("settings", "", { page: 3 });
        }}
      >
        查看更新
      </button>
      <button aria-label="稍后提醒" onClick={() => set(null)}>
        ×
      </button>
    </div>
  );
}
export function UpdatePanel() {
  const [s, set] = useState({ status: "disabled", currentVersion: version });
  useEffect(() => {
    let live = true;
    window
      .desktop?.("update:state")
      .then((v) => {
        if (live && v) set(v);
      })
      .catch(() => {});
    const off = window.onNexusUpdate?.(set);
    return () => {
      live = false;
      off?.();
    };
  }, []);
  const { status, version: next, percent } = s;
  const [action, label, info] = {
    disabled: [null, null, "开发环境未启用在线更新"],
    idle: ["check", "检查更新", "启动后自动检查正式版"],
    checking: [null, null, "正在检查更新…"],
    current: ["check", "重新检查", "已是最新版本"],
    available: ["download", "下载更新", "新版本 " + next + " 可用"],
    downloading: [null, null, "正在下载 " + next + " · " + percent + "%"],
    downloaded: ["install", "重启并安装", "版本 " + next + " 已下载并校验"],
    installing: [null, null, "正在准备重启…"],
    error: ["check", "重试", s.message],
  }[status];
  async function run() {
    if (action === "install") {
      if (
        !(await ask(
          "重启安装 Nexus OS " + next + "？",
          null,
          "将先保存工作区。Python 变量会清空，正在进行的任务会中断。",
        ))
      )
        return;
      if (!S.ready || S.failure || document.querySelector(".nbCell.running"))
        return toast("请等工作区保存和 Python 运行完成后再试");
      try {
        await saveBeforeRestart();
      } catch {
        return toast("无法保存工作区，已取消安装");
      }
    }
    try {
      await window.desktop("update:" + action);
    } catch {
      toast("更新服务暂时不可用");
    }
  }
  return (
    <div className="pref osUpdates">
      <div className="line">
        <div className="flex">
          <b>版本 {s.currentVersion}</b>
          <div role="status">{info}</div>
        </div>
        {action && (
          <button className="btn primary" onClick={run}>
            {action === "check" ? (
              <RefreshCw size={14} />
            ) : (
              <DownloadCloud size={15} />
            )}
            {label}
          </button>
        )}
      </div>
      {status === "downloading" && <progress max="100" value={percent} />}
      {window.desktop && (
        <button
          className="osRelease"
          onClick={() => window.desktop("update:releases")}
        >
          在 GitHub 查看更新说明 <ArrowUpRight size={14} />
        </button>
      )}
    </div>
  );
}
