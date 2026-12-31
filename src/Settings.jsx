import { useState, useEffect, useRef, useLayoutEffect } from "react";
import { DockPreferences } from "./Dock";
import {
  S,
  config,
  active,
  overlay,
  clearWorkHistory,
  windowPatch,
  toast,
} from "./model";
import { Icon, B, I } from "./ui";
import { pick, backup, restore } from "./storage";
import { ProviderSettings } from "./providers";
import { UpdatePanel } from "./UpdatePanel";

const pages = ["桌面与外观", "AI 模型", "数据与应用", "关于"];
const settingsIndex = [
  ["壁纸", 0, ".wallpapers", "背景 桌布 海岸 自定义"],
  ["深色窗口", 0, '[aria-label="深色窗口"]', "夜间 外观 深色模式 暗色"],
  ["透明图标", 0, '[aria-label="透明图标"]', "外观"],
  ["程序坞大小", 0, '[aria-label="程序坞大小"]', "Dock 图标 自动 调整"],
  ["放大图标", 0, '[aria-label="放大图标"]', "Dock 程序坞 悬停"],
  ["自动隐藏程序坞", 0, '[aria-label="自动隐藏程序坞"]', "Dock"],
  ["在程序坞显示收藏", 0, '[aria-label="在程序坞显示收藏"]', "Dock"],
  ["日历组件", 0, '[aria-label="显示日历组件"]', "日程 小组件"],
  ["模拟时钟", 0, '[aria-label="显示模拟时钟"]', "时间 小组件"],
  [
    "最近工作位置",
    0,
    '[aria-label="记住工作位置"]',
    "记住 记录 隐私 历史 科研 继续工作",
  ],
  ["隐藏桌面文件", 0, '[aria-label="隐藏桌面文件"]', "图标"],
  ["单击打开桌面文件", 0, '[aria-label="单击打开桌面文件"]', "双击"],
  ["模型与服务商", 1, ".services", "AI 模型 OpenAI 接口 地址 端点"],
  ["API 密钥保存", 1, ".vault", "key 凭据 本地 密码"],
  ["流式显示回答", 1, ".modelPane .pref input[type=checkbox]", "流式输出"],
  ["导出和恢复备份", 2, ".backupGroup", "本地 数据 迁移 还原 工作区"],
  ["关联桌面应用", 2, ".linkedApps", "PaperInsight Research OS 文献库 论文"],
  ["版本和更新", 3, ".osUpdates", "Nexus OS 检查 升级 软件 关于"],
  ["键盘快捷键", 3, ".shortcutPref", "按键 帮助"],
];
const categories = ["Palette", "AudioLines", "Database", "Info"];
function SettingsSidebar({ page, go, search }) {
  const [query, setQuery] = useState("");
  const [index, move] = useState(0);
  const term = query.trim().toLowerCase();
  const matches = term
    ? settingsIndex.filter(([title, p, selector, aliases]) => {
        if (!window.desktop && selector === ".linkedApps") return false;
        const full = [title, pages[p], aliases].join(" ").toLowerCase();
        return term.split(/\s+/).every((w) => full.includes(w));
      })
    : [];
  const choose = ([, p, selector]) => {
    setQuery("");
    move(0);
    go(p, selector);
  };
  const clear = () => {
    setQuery("");
    move(0);
    search.current.focus();
  };
  const handle = (e) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape" && query) {
      e.stopPropagation();
      e.preventDefault();
      clear();
      return;
    }
    if (!matches.length) return;
    const n = matches.length;
    if (e.key === "Enter") {
      e.preventDefault();
      choose(matches[index]);
      return;
    }
    if (!["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const to = (index + (e.key === "ArrowDown" ? 1 : -1) + n) % n;
    move(to);
    document
      .getElementById("pref-option-" + to)
      ?.scrollIntoView({ block: "nearest" });
  };
  return (
    <aside className="side settingsSide">
      <div className="line searchPreference">
        <I n="Search" size={15} />
        <input
          type="text"
          role="combobox"
          autoComplete="off"
          aria-label="搜索设置"
          ref={search}
          value={query}
          placeholder="搜索设置"
          aria-controls={term ? "pref-match" : undefined}
          aria-expanded={!!term}
          aria-activedescendant={
            matches[index] ? "pref-option-" + index : undefined
          }
          onChange={(e) => {
            setQuery(e.target.value);
            move(0);
          }}
          onKeyDown={handle}
        />
        {query && <B n="X" fn={clear} t="清除搜索" />}
      </div>
      {!term ? (
        pages.map((t, k) => (
          <B
            key={k}
            n={categories[k]}
            c={page === k ? "sel" : ""}
            aria-current={page === k ? "page" : undefined}
            fn={() => go(k)}
          >
            {t}
          </B>
        ))
      ) : (
        <div
          className="scroll settingsHits"
          id="pref-match"
          role="listbox"
          aria-label="匹配的设置"
        >
          {matches.map((entry, i) => (
            <button
              type="button"
              role="option"
              key={entry[0]}
              id={"pref-option-" + i}
              aria-selected={i === index}
              onClick={() => choose(entry)}
              onPointerMove={() => move(i)}
            >
              <span>{entry[0]}</span>
              <small>{pages[entry[1]]}</small>
            </button>
          ))}
          {!matches.length && <div className="hint">没有匹配的设置</div>}
        </div>
      )}
    </aside>
  );
}

export function Settings({ w }) {
  const page = w.page || 0,
    c = S.cfg,
    [links, set] = useState({});
  useEffect(() => {
    if (window.desktop) window.desktop("links").then(set);
  }, []);
  const search = useRef(null),
    pane = useRef(null),
    pending = useRef(null),
    past = useRef([]),
    future = useRef([]);
  const last = useRef(page),
    scrolls = useRef([0, 0, 0, 0]);
  const [, redraw] = useState(0);
  const [location, refresh] = useState(0);
  const narrow = w.w < 590;
  const go = (dest, selector = null) => {
    pending.current = selector;
    windowPatch("settings", {
      page: dest,
      ...(narrow ? { compactSidebar: false } : {}),
    });
    refresh((v) => v + 1);
  };
  const step = (back) => {
    const from = back ? past : future;
    if (!from.current.length) return;
    (back ? future : past).current.push(page);
    const dest = from.current.pop();
    last.current = dest;
    go(dest);
  };
  useLayoutEffect(() => {
    if (last.current !== page) {
      past.current = [...past.current.slice(-24), last.current];
      future.current = [];
      last.current = page;
      redraw((v) => v + 1);
    }
    const root = pane.current;
    const selector =
      w.dockPanel && page === 0 ? ".dockPreferences" : pending.current;
    if (!selector) {
      root.scrollTop = scrolls.current[page];
      return;
    }
    pending.current = null;
    const el = root.querySelector(selector);
    const target = el?.closest(".pref") || el;
    if (target) {
      root
        .querySelectorAll("[data-found]")
        .forEach((el) => delete el.dataset.found);
      target.scrollIntoView({ block: "center" });
      target.dataset.found = "";
      target.setAttribute("tabindex", "-1");
      target.focus({ preventScroll: true });
    }
    scrolls.current[page] = root.scrollTop;
    if (w.dockPanel) windowPatch("settings", { dockPanel: false });
    if (target)
      setTimeout(() => {
        delete target.dataset.found;
      }, 1850);
  }, [page, location, w.dockPanel]);
  useEffect(() => {
    function shortcut(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        active() !== "settings" ||
        S.dialog ||
        S.overlay
      )
        return;
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === "KeyF") {
        e.preventDefault();
        if (!search.current?.offsetWidth)
          windowPatch(
            "settings",
            narrow ? { compactSidebar: true } : { noSidebar: false },
          );
        requestAnimationFrame(() => {
          search.current?.focus();
          search.current?.select();
        });
      } else if (
        e.altKey &&
        ["ArrowLeft", "ArrowRight"].includes(e.key) &&
        !e.ctrlKey &&
        !e.metaKey
      ) {
        e.preventDefault();
        step(e.key === "ArrowLeft");
      }
    }
    document.addEventListener("keydown", shortcut);
    return () => document.removeEventListener("keydown", shortcut);
  });
  const toggleCfg = (field, title) => (
    <div className="pref line">
      <span className="flex">{title}</span>
      <button
        aria-label={title}
        aria-pressed={!!c[field]}
        className={"switch " + (c[field] ? "on" : "")}
        onClick={() => config({ [field]: !c[field] })}
      />
    </div>
  );
  return (
    <div className="split systemPreferences" data-page={page}>
      <SettingsSidebar page={page} search={search} go={go} />
      <div className="flex col prefPage">
        <div className="line preferenceBar">
          <B
            n="ChevronLeft"
            t="返回上一页 (Alt + ←)"
            disabled={!past.current.length}
            fn={() => step(true)}
          />
          <B
            n="ChevronRight"
            t="前进 (Alt + →)"
            disabled={!future.current.length}
            fn={() => step(false)}
          />
          <b className="ell flex">{pages[page]}</b>
          {(w.noSidebar || narrow) && (
            <B
              t="搜索设置 (Ctrl + F)"
              n="Search"
              fn={() => {
                windowPatch(
                  "settings",
                  narrow ? { compactSidebar: true } : { noSidebar: false },
                );
                requestAnimationFrame(() => search.current?.focus());
              }}
            />
          )}
        </div>
        <div
          className="flex scroll pad prefs"
          ref={pane}
          onScroll={(e) => {
            scrolls.current[page] = e.currentTarget.scrollTop;
          }}
        >
          {page === 0 ? (
            <>
              <div className="line wallpaperHeader">
                <h5 className="flex">壁纸</h5>
                <B
                  n="ImagePlus"
                  fn={() =>
                    pick(
                      ([file]) => {
                        const reader = new FileReader();
                        reader.onload = () =>
                          config({ wall: 3, custom: reader.result });
                        reader.readAsDataURL(file);
                      },
                      "image/png,image/jpeg,image/webp",
                      false,
                    )
                  }
                >
                  自定义壁纸
                </B>
              </div>
              <div className="line wallpapers">
                {[
                  [4, "金色海岸"],
                  [5, "波光"],
                  [0, "暮色山湖"],
                  [1, "紫夜"],
                  [2, "青岚"],
                ].map(([k, t]) => (
                  <button
                    key={k}
                    aria-pressed={c.wall === k}
                    className="flex"
                    onClick={() => config({ wall: k })}
                  >
                    <div
                      className={
                        "wallpic wall" + k + (c.wall === k ? " selected" : "")
                      }
                    />
                    {t}
                  </button>
                ))}
              </div>
              {toggleCfg("dark", "深色窗口")}
              {toggleCfg("clear", "透明图标")}
              <DockPreferences />
              <h3>桌面与最近使用</h3>
              {toggleCfg("widgets", "显示日历组件")}
              {toggleCfg("clock", "显示模拟时钟")}
              {c.rememberWork &&
                toggleCfg("continueWidget", "显示继续工作组件")}
              <div className="pref line">
                <span className="flex">记住最近打开的资料与科研位置</span>
                <button
                  aria-label="记住工作位置"
                  aria-pressed={!!c.rememberWork}
                  className={"switch " + (c.rememberWork ? "on" : "")}
                  onClick={() => {
                    if (c.rememberWork) clearWorkHistory();
                    config({ rememberWork: !c.rememberWork });
                  }}
                />
              </div>
              {c.rememberWork && (
                <div className="pref line">
                  <small className="flex">
                    仅在当前设备保存。关闭记忆会清除最近工作位置。
                  </small>
                  <B
                    fn={() => {
                      clearWorkHistory();
                      toast("最近工作位置已清空");
                    }}
                  >
                    清空记录
                  </B>
                </div>
              )}
              {toggleCfg("hideFiles", "隐藏桌面文件")}
              {toggleCfg("singleClick", "单击打开桌面文件")}
            </>
          ) : page === 1 ? (
            <ProviderSettings />
          ) : page === 2 ? (
            <>
              <h3>本地数据</h3>
              <section className="pref backupGroup">
                <p>
                  工作区包含 {S.items.length}{" "}
                  个项目。备份含资料、聊天和设置，请妥善保管。
                </p>
                <div className="line">
                  <B
                    n="Download"
                    c="primary"
                    fn={() => backup().catch((e) => toast(e.message))}
                  >
                    导出备份
                  </B>
                  <B n="Upload" fn={() => pick(restore, ".zip", false)}>
                    恢复备份
                  </B>
                </div>
              </section>
              {window.desktop && (
                <>
                  <h3 className="linkedApps">关联桌面应用</h3>
                  <p className="hint">
                    内嵌 PaperInsight
                    使用独立文献库，需要关联包含本地服务的完整程序目录。原库可从独立版打开。
                  </p>
                  {["research", "paper"].map((id, k) => (
                    <div className="pref line" key={id}>
                      <Icon id={id} size={36} />
                      <div className="flex">
                        <b>{k ? "PaperInsight" : "Research OS"}</b>
                        <div className="ell hint" title={links[id]}>
                          {links[id] || "未关联"}
                        </div>
                      </div>
                      <B
                        fn={async () => {
                          await window.desktop("link", id);
                          set(await window.desktop("links"));
                        }}
                      >
                        选择程序
                      </B>
                    </div>
                  ))}
                </>
              )}
            </>
          ) : (
            <>
              <div className="osIdentity">
                <img width="76" height="76" src="./nexus.png" alt="" />
                <h2>Nexus OS</h2>
              </div>
              <UpdatePanel />
              <h3>操作与帮助</h3>
              <button
                className="line pref shortcutPref"
                onClick={() => overlay("keyGuide")}
              >
                <I n="Keyboard" />
                <span className="flex">键盘快捷键</span>
                <small>Ctrl Shift /</small>
                <I n="ChevronRight" size={14} />
              </button>
              <p className="aboutTips">
                点按绿色按钮进入全屏。右键点按绿点，或将指针停在上面，可以平铺和排列窗口。拖动边栏分隔线调整宽度，双击恢复默认。
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
