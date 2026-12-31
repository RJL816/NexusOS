import { useEffect, useRef, useId, useState } from "react";
import { S, show, config, windowPatch, ui, overlay } from "./model";
import { I, B } from "./ui";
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
// Show the glass change immediately. Avoid saving the whole workspace at every mouse move.
function useClarity() {
  const drag = useRef();
  const stop = (commit) => {
    if (!drag.current) return;
    const next = drag.current.value;
    drag.current = null;
    ui({ glassPreview: null });
    if (commit && (S.cfg.glass ?? 62) !== next) config({ glass: next });
  };
  useEffect(() => {
    const cancel = () => stop(false);
    const release = () => stop(true);
    const key = (e) => {
      if (e.key === "Escape" && drag.current) {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    };
    window.addEventListener("blur", cancel);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("blur", cancel);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
      cancel();
    };
  }, []);
  return {
    value: S.glassPreview ?? S.cfg.glass ?? 62,
    onPointerDown(e) {
      if (e.button === 0 && e.isPrimary)
        drag.current = { value: +e.currentTarget.value };
    },
    onChange(e) {
      const next = +e.currentTarget.value;
      if (drag.current) {
        drag.current.value = next;
        ui({ glassPreview: next });
      } else config({ glass: next });
    },
  };
}
function controlKeys(e) {
  if (
    e.isComposing ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey ||
    e.target.tagName === "INPUT"
  )
    return;
  const group = e.target.closest(".toggles,.quickRow,.host");
  if (!group) return;
  const buttons = [...group.querySelectorAll("button")];
  const to = group.classList.contains("toggles") ? 2 : 1;
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -to, ArrowDown: to }[
    e.key
  ];
  if (!step) return;
  e.preventDefault();
  e.stopPropagation();
  buttons[
    (buttons.indexOf(e.target) + step + buttons.length) % buttons.length
  ].focus();
}
export function Controls({ desktop }) {
  const clarity = useClarity();
  return (
    <div
      className="controls surface"
      role="dialog"
      aria-label="控制中心"
      onKeyDown={controlKeys}
      onPointerMove={gleam}
    >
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
        <output htmlFor="clarity">{clarity.value}%</output>
        <div className="clarityTrack">
          <input
            id="clarity"
            style={{ "--fill": clarity.value + "%" }}
            aria-label="玻璃透明度"
            type="range"
            min="0"
            max="100"
            {...clarity}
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
