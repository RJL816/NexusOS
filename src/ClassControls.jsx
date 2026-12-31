import { focusStep, plainStudyKey, stepKey } from "./studyNavigation";
import { useRef, useState, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  Columns3,
  PanelsLeftBottom,
  ArrowLeftRight,
  RotateCcw,
  X,
  PanelsTopLeft,
  Ratio,
  Check,
} from "lucide-react";
import { S, ui, active } from "./model";
import {
  settings,
  changeLayout,
  presets,
  paneNames,
  paneIds,
  exchange,
  resetLayout,
  floatClass,
  rejoinClass,
  classroom,
  setPreset,
} from "./classLayout";
import "./classControls.css";
function LayoutIcon({ preset }) {
  const shapes = {
    left: [
      [1, 1, 16, 23],
      [20, 1, 13, 10],
      [20, 14, 13, 10],
    ],
    right: [
      [17, 1, 16, 23],
      [1, 1, 13, 10],
      [1, 14, 13, 10],
    ],
    top: [
      [1, 1, 32, 10],
      [1, 14, 14.5, 10],
      [18.5, 14, 14.5, 10],
    ],
    bottom: [
      [1, 14, 32, 10],
      [1, 1, 14.5, 10],
      [18.5, 1, 14.5, 10],
    ],
    columns: [
      [1, 1, 10, 23],
      [13.7, 1, 8.3, 23],
      [24.7, 1, 8.3, 23],
    ],
  };
  return (
    <svg viewBox="0 0 34 25" aria-hidden="true">
      {shapes[preset].map(([x, y, width, height], i) => (
        <rect
          key={i}
          {...{ x, y, width, height }}
          rx="2.4"
          fill="currentColor"
          opacity={i === 0 ? 1 : 0.5}
        />
      ))}
    </svg>
  );
}
export function ClassControl({ enabled, enter, exit }) {
  const anchor = useRef(),
    panel = useRef();
  const [pos, set] = useState(null);
  const layout = enabled && classroom();
  const floating = layout?.floating;
  const p = layout?.placement || settings(),
    [lead, first, last] = p.order;
  const adaptive = !floating && p.auto;
  const editors = p.order.filter((id) => id !== "lecture");
  const large = innerWidth >= 1116;
  const close = () => set(null);
  useEffect(() => {
    if (!pos) return;
    if (!enabled || active() !== "lecture" || S.overlay || S.dialog) {
      close();
      return;
    }
    function outside(e) {
      if (
        !panel.current?.contains(e.target) &&
        !anchor.current?.contains(e.target)
      )
        close();
    }
    function keys(e) {
      if (!plainStudyKey(e) || !panel.current) return;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        close();
        anchor.current?.focus();
        return;
      }
      const step = stepKey(e, "both", true);
      if (step && focusStep(panel.current, step)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", keys, true);
    window.addEventListener("resize", close);
    window.addEventListener("blur", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", keys, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("blur", close);
    };
  }, [pos, enabled, S.overlay, S.dialog, active()]);
  function toggle(e) {
    if (!enabled) {
      enter();
      return;
    }
    if (pos) return close();
    const box = anchor.current.getBoundingClientRect();
    set({
      left: Math.max(10, Math.min(box.right - 324, innerWidth - 336)),
      top: Math.max(40, Math.min(box.bottom + 6, innerHeight - 414)),
    });
    if (!e.detail)
      requestAnimationFrame(() =>
        (
          panel.current?.querySelector("button[aria-pressed=true]:enabled") ||
          panel.current?.querySelector(".classAuto")
        )?.focus(),
      );
  }
  const action =
    (fn, retile = false) =>
    () => {
      if (retile) rejoinClass();
      fn();
      close();
      anchor.current?.focus({ preventScroll: true });
    };
  return (
    <>
      <button
        className="classLayoutTrigger"
        title={enabled ? "调整三窗布局" : "三窗课堂 · Alt + 5"}
        aria-label={enabled ? "调整三窗布局" : "三窗课堂"}
        aria-keyshortcuts="Alt+5"
        aria-haspopup={enabled ? "dialog" : undefined}
        aria-controls={pos ? "study-class-layout" : undefined}
        aria-expanded={!!pos}
        onKeyDown={(e) => {
          if (
            !enabled ||
            pos ||
            !plainStudyKey(e) ||
            !["ArrowUp", "ArrowDown"].includes(e.key)
          )
            return;
          e.preventDefault();
          e.stopPropagation();
          toggle(e);
        }}
        onClick={toggle}
        ref={anchor}
      >
        <PanelsLeftBottom />
        <span>{enabled ? "布局" : "三窗"}</span>
      </button>
      {pos &&
        createPortal(
          <div
            className="classPopover"
            id="study-class-layout"
            role="dialog"
            aria-label="三窗布局"
            ref={panel}
            style={pos}
          >
            <div className="classHeading">
              <strong>三窗布局</strong>
              <button title="关闭布局面板" onClick={action(() => {})}>
                <X size={14} />
              </button>
            </div>
            <button
              className="classAuto"
              title="按原始画幅平铺，拖动分隔线可改为手动"
              aria-pressed={!!adaptive}
              onClick={action(
                () =>
                  changeLayout(
                    adaptive ? { ...p, auto: false } : { auto: true },
                  ),
                true,
              )}
            >
              <Ratio />
              自动适配视频比例
              {adaptive && <Check className="classChecked" />}
            </button>
            <div className="classPresets">
              {Object.entries(presets).map(([id, name]) => (
                <button
                  key={id}
                  title={
                    id === "columns" && !large
                      ? "窗口宽度至少需要 1116 像素"
                      : name
                  }
                  disabled={id === "columns" && !large}
                  data-preset={id}
                  aria-pressed={
                    !floating &&
                    !adaptive &&
                    (p.preset === "columns" && !large ? "left" : p.preset) ===
                      id
                  }
                  onClick={action(() => setPreset(id), true)}
                >
                  <LayoutIcon preset={id} />
                  {id === "columns" ? "三列" : name.slice(-2)}
                </button>
              ))}
            </div>
            <div className="classOrder">
              主窗
              <div>
                {paneIds.map((id) => (
                  <button
                    aria-pressed={lead === id}
                    key={id}
                    onClick={action(() => exchange(lead, id), true)}
                  >
                    {paneNames[id]}
                  </button>
                ))}
              </div>
            </div>
            <button
              className="classSwap"
              onClick={action(
                () =>
                  adaptive
                    ? changeLayout({
                        order: ["lecture", editors[1], editors[0]],
                      })
                    : exchange(first, last),
                true,
              )}
            >
              <ArrowLeftRight />
              {adaptive
                ? "交换笔记与代码"
                : "交换" + paneNames[first] + "与" + paneNames[last]}
            </button>
            <button
              className="classFree"
              onClick={action(floating ? rejoinClass : floatClass)}
              disabled={
                !floating && Object.keys(layout?.frames || {}).length < 3
              }
            >
              <PanelsTopLeft />
              {floating ? "返回平铺" : "自由摆放"}
            </button>
            <button className="classReset" onClick={action(resetLayout, true)}>
              <RotateCcw />
              恢复默认布局
            </button>
            <small>
              {floating
                ? "拖动标题栏移动窗口，拖动边缘调整大小"
                : "拖动分隔线调整大小，拖动标题栏交换位置"}
            </small>
            <button className="classLeave" onClick={action(exit)}>
              <Columns3 />
              退出三窗<kbd>Alt 5</kbd>
            </button>
          </div>,
          document.querySelector(".desktop"),
        )}
    </>
  );
}
export function ClassHandles({ layout, drag }) {
  const target = layout.frames[S.classDrop];
  return (
    <>
      {target && (
        <div
          className="classTarget"
          style={{
            left: target.x,
            top: target.y + 35,
            width: target.width,
            height: target.height,
          }}
        >
          交换位置
        </div>
      )}
      {layout.bars.map(({ key, axis, pos, size, min, max, offset, length }) => {
        const vertical = axis === "x";
        const percent = (n) => Math.round((n * 100) / size);
        const set = (n, temp) =>
          changeLayout(
            {
              ...layout.placement,
              auto: false,
              [key]: Math.max(min, Math.min(max, n)) / size,
            },
            temp,
          );
        const center = () =>
          set(key === "a" ? size / 3 : key === "b" ? (2 * size) / 3 : size / 2);
        return (
          <div
            className="classDivider"
            key={key}
            data-axis={axis}
            role="separator"
            tabIndex={0}
            aria-label={vertical ? "调整课堂分栏宽度" : "调整课堂分栏高度"}
            title="拖动调整大小 · 双击等分"
            aria-orientation={vertical ? "vertical" : "horizontal"}
            aria-valuenow={percent(pos)}
            aria-valuemin={percent(min)}
            aria-valuemax={percent(max)}
            style={
              vertical
                ? { left: pos - 3, top: 35 + offset, width: 12, height: length }
                : {
                    left: 3 + offset,
                    top: 35 + pos - 6,
                    width: length,
                    height: 12,
                  }
            }
            onDoubleClick={center}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.focus({ preventScroll: true });
              drag(
                e,
                (dx, dy) => set(pos + (vertical ? dx : dy), true),
                (commit) => {
                  if (commit && S.classPreview) changeLayout(S.classPreview);
                  else ui({ classPreview: null });
                },
              );
            }}
            onKeyDown={(e) => {
              const keys = vertical
                ? ["ArrowLeft", "ArrowRight"]
                : ["ArrowUp", "ArrowDown"];
              if (!keys.includes(e.key) && e.key !== "Home") return;
              e.preventDefault();
              e.stopPropagation();
              if (e.key === "Home") center();
              else
                set(
                  pos + (e.shiftKey ? 42 : 12) * (e.key === keys[0] ? -1 : 1),
                );
            }}
          >
            <span />
          </div>
        );
      })}
    </>
  );
}
