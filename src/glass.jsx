import { startShare } from "./ShareSheet";
import { useEffect, useRef, useId, useState } from "react";
import {
  S,
  item,
  remove,
  openFile,
  close,
  apps,
  show,
  config,
  active,
  dockIdentity,
  showDockApp,
  windowPatch,
  ui,
  overlay,
} from "./model";
import { I, B, Icon, attach } from "./ui";
// A signed distance field shifts background samples only around the curved rim.
function lens(w, h, r) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d"),
    im = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = x + 0.5 - w / 2,
        dy = y + 0.5 - h / 2;
      const u = Math.max(Math.abs(dx) - w / 2 + r, 0),
        v = Math.max(Math.abs(dy) - h / 2 + r, 0);
      const d = Math.hypot(u, v),
        edge = Math.max(0, 1 - Math.abs(r - d) / 11);
      const f = (edge ** 1.6 * 122) / Math.max(1, d),
        i = (y * w + x) * 4;
      im.data[i] = 128 - Math.sign(dx) * u * f;
      im.data[i + 1] = 128 - Math.sign(dy) * v * f;
      im.data[i + 3] = 255;
    }
  ctx.putImageData(im, 0, 0);
  return c.toDataURL();
}
export function Rim() {
  const id = "rim" + useId().replaceAll(/[^a-z0-9]/gi, ""),
    ref = useRef(),
    [map, set] = useState("");
  useEffect(() => {
    const el = ref.current.parentElement;
    const obs = new ResizeObserver(() => {
      if (el.clientWidth > 1)
        set(
          lens(
            el.clientWidth,
            el.clientHeight,
            parseFloat(getComputedStyle(el).borderRadius) || 23,
          ),
        );
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <span
      className="rim"
      ref={ref}
      style={map ? { backdropFilter: "url(#" + id + ") saturate(145%)" } : {}}
    >
      <svg width="0" height="0">
        <defs>
          <filter
            id={id}
            colorInterpolationFilters="sRGB"
            x="0%"
            y="0%"
            width="100%"
            height="100%"
          >
            {map && (
              <feImage href={map} preserveAspectRatio="none" result="map" />
            )}
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale="26"
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>
    </span>
  );
}
export function gleam(e) {
  const el = e.currentTarget,
    r = el.getBoundingClientRect();
  el.style.setProperty("--mx", e.clientX - r.left + "px");
  el.style.setProperty("--my", e.clientY - r.top + "px");
}
const dropActions = {
  research: "关联科研项目",
  notes: "摘录到笔记",
  tasks: "加入日程",
  board: "放到画布",
  ai: "附加到提问",
  bin: "移到回收站",
};
export function Dock({ icons }) {
  const ref = useRef();
  function drop(e, id) {
    delete e.currentTarget.dataset.dropping;
    const f = item(e.dataTransfer.getData("application/x-nexus"));
    if (!f) return;
    e.preventDefault();
    e.stopPropagation();
    if (id === "bin") remove(f);
    else if (id === "ai" && f.type !== "folder") attach(f);
    else if (
      ["research", "notes", "tasks", "board"].includes(id) &&
      !["folder", id].includes(f.type) &&
      !f.catalog
    )
      startShare(id, f.id);
    else openFile(f.id);
  }
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  function magnify(e) {
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() =>
      paintDock({ clientX, clientY }),
    );
  }
  function paintDock(e) {
    const el = ref.current;
    if (!el) return;
    if (
      innerWidth < 825 ||
      S.cfg.still ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const nodes = [...el.children].filter((i) => i.tagName === "BUTTON");
    const pos = nodes.map(
      (n) =>
        n.getBoundingClientRect().right -
        n.querySelector(".icon").offsetWidth / 2,
    );
    gleam({ ...e, currentTarget: el });
    const amount = pos.map((x) => Math.exp(-(((e.clientX - x) / 62) ** 2)));
    const total = amount.reduce((a, b) => a + b, 0);
    let left = -total / 2;
    nodes.forEach((n, k) => {
      const u = amount[k];
      n.style.setProperty("--rise", u);
      n.style.setProperty("--dx", (left + u * 0.5) * 18 + "px");
      left += u;
    });
    el.style.setProperty("--spread", total * 9 + "px");
  }
  function reset(e) {
    cancelAnimationFrame(frame.current);
    for (const n of ref.current.children) {
      n.style.removeProperty("--rise");
      n.style.removeProperty("--dx");
    }
    ref.current.style.removeProperty("--spread");
  }
  return (
    <nav
      className="dock glass"
      ref={ref}
      onPointerMove={magnify}
      onPointerLeave={reset}
      onClick={reset}
    >
      <Rim />
      {icons.map((id) => {
        const open = S.wins.find((w) => dockIdentity(w) === id);
        return (
          <button
            key={id}
            className={
              (open ? "running " : "") +
              (["ai", "bin"].includes(id) ? "sep" : "")
            }
            aria-label={apps[id][0]}
            onPointerDown={
              id === "research"
                ? () => {
                    void import("./research").catch(() => {});
                  }
                : undefined
            }
            onDragOver={(e) => {
              e.preventDefault();
              if (e.dataTransfer.types.includes("application/x-nexus")) {
                e.currentTarget.dataset.dropping = "true";
                if (id !== "bin" && e.dataTransfer.effectAllowed === "all")
                  e.dataTransfer.dropEffect = "link";
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget))
                delete e.currentTarget.dataset.dropping;
            }}
            onDrop={(e) => drop(e, id)}
            onContextMenu={(e) => {
              e.preventDefault();
              const r = e.currentTarget.getBoundingClientRect();
              ui({
                overlay: "dockmenu",
                dockTarget: id,
                px: Math.min(innerWidth - 225, Math.max(8, r.left - 75)),
                py: r.top - 157,
              });
            }}
            onClick={() => {
              if (open && active() === open.id) {
                ui({ overlay: "" });
                windowPatch(open.id, { min: true });
              } else showDockApp(id);
            }}
          >
            <Icon id={id} size="var(--dock)" />
            <span className="tip">{apps[id][0]}</span>
            <span className="tip dockDropHint">
              {dropActions[id] || "打开资料"}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
export function Controls({ desktop }) {
  return (
    <div className="controls surface" onPointerMove={gleam}>
      <div className="line controlHead">
        <b className="flex">控制中心</b>
        <B
          n="Settings"
          t="打开设置"
          fn={() => show("settings", "", { page: 0 })}
        />
      </div>
      <section className="toggles">
        {[
          ["dark", "Moon", "深色模式"],
          ["clear", "Blend", "透明图标"],
          ["widgets", "CalendarDays", "桌面组件"],
          ["clock", "Clock", "桌面时钟"],
        ].map(([key, n, t]) => (
          <button
            key={key}
            className={"line " + (S.cfg[key] ? "enabled" : "")}
            aria-pressed={!!S.cfg[key]}
            onClick={() => config({ [key]: !S.cfg[key] })}
          >
            <span>
              <I n={n} size={18} />
            </span>
            <div>
              {t}
              <small>{S.cfg[key] ? "已开启" : "已关闭"}</small>
            </div>
          </button>
        ))}
      </section>
      <div className="controlrow">
        <label htmlFor="clarity">玻璃透明度</label>
        <output>{S.cfg.glass ?? 62}%</output>
        <div className="clarityTrack">
          <input
            id="clarity"
            style={{ "--fill": (S.cfg.glass ?? 62) + "%" }}
            aria-label="玻璃透明度"
            type="range"
            min="0"
            max="100"
            value={S.cfg.glass ?? 62}
            onChange={(e) => config({ glass: +e.target.value })}
          />
          <I n="Sun" size={17} />
        </div>
      </div>
      <div className="quickRow">
        {[
          ["Wallpaper", "更换壁纸", () => show("settings", "", { page: 0 })],
          ["PanelsTopLeft", "显示桌面", desktop],
          ["Timer", "专注计时", () => overlay("focus")],
          ["CalendarCheck", "今日待办", () => overlay("agenda")],
        ].map(([n, t, fn]) => (
          <button key={n} onClick={fn}>
            <span>
              <I n={n} size={21} />
            </span>
            {t}
          </button>
        ))}
      </div>
      {window.desktop && (
        <div className="line host">
          <B
            n="Minus"
            fn={() => {
              ui({ overlay: "" });
              window.desktop("min");
            }}
          >
            最小化
          </B>
          <B
            n="Maximize"
            fn={() => {
              ui({ overlay: "" });
              window.desktop("max");
            }}
          >
            最大化
          </B>
          <B n="Power" fn={() => window.desktop("close")}>
            退出
          </B>
        </div>
      )}
    </div>
  );
}
export function Lights({ w, zoom, close }) {
  const expanded = S.appFull === w.id;
  return (
    <div className="lights">
      {["关闭", "最小化", expanded ? "退出全屏" : "进入全屏"].map((t, k) => (
        <button
          title={
            k === 2
              ? expanded
                ? "退出全屏 · Esc"
                : "应用全屏 · 按住 Alt 点击最大化或还原"
              : t
          }
          aria-label={t}
          key={k}
          onDoubleClick={(e) => e.stopPropagation()}
          onClick={[close, () => windowPatch(w.id, { min: true }), zoom][k]}
        >
          <I
            n={["X", "Minus", expanded ? "Minimize2" : "Maximize2"][k]}
            size={10}
            strokeWidth={2.6}
          />
        </button>
      ))}
    </div>
  );
}
