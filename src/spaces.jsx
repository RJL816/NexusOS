import { useRef, useState, useEffect } from "react";
import {
  S,
  apps,
  ui,
  config,
  active,
  dockIdentity,
  item,
  uid,
  ask,
  show,
  toast,
  currentSpace,
  trashed,
} from "./model";
import { Icon } from "./ui";
import {
  classroom,
  settings as classSettings,
  pairPlayer,
  fittedPairWidth,
  changeLayout,
} from "./classLayout";
import { Plus, X, PenLine, Save, RotateCcw } from "lucide-react";
import "./spaces.css";

export function spaces() {
  const ids = new Set(["home"]);
  const extra = (Array.isArray(S.cfg.desktops) ? S.cfg.desktops : []).filter(
    (d) => {
      if (
        !d ||
        typeof d.id !== "string" ||
        !d.id ||
        ids.has(d.id) ||
        typeof d.name !== "string"
      )
        return false;
      ids.add(d.id);
      return true;
    },
  );
  return [
    {
      id: "home",
      name: typeof S.cfg.homeLabel === "string" ? S.cfg.homeLabel : "桌面 1",
    },
    ...extra.slice(0, 15),
  ];
}
function storeList(list) {
  config({ homeLabel: list[0].name, desktops: list.slice(1) });
}
export function switchSpace(id, overview = false) {
  if (!spaces().some((d) => d.id === id)) return;
  ui({
    space: id,
    overlay: overview ? "overview" : "",
    switcher: null,
    returnIcon: null,
  });
}
export function moveTo(id, destination) {
  if (!spaces().some((d) => d.id === destination)) return;
  const w = S.wins.find((w) => w.id === id);
  if (!w || (w.space || "home") === destination) return;
  ui({
    wins: [
      ...S.wins.filter((v) => v.id !== id),
      { ...w, space: destination, wasMin: undefined },
    ],
  });
}
export function stepSpace(dir, move = false) {
  const list = spaces();
  if (list.length < 2) {
    if (S.overlay !== "overview") ui({ overlay: "overview" });
    return;
  }
  const current = list.findIndex((d) => d.id === S.space);
  const next = list[(current + dir + list.length) % list.length];
  if (move && active()) moveTo(active(), next.id);
  switchSpace(next.id, S.overlay === "overview");
}
export function addSpace(keep = false, move) {
  const list = spaces();
  if (list.length >= 16) return toast("最多创建 16 个桌面");
  let n = list.length + 1;
  while (list.some((d) => d.name === "桌面 " + n)) n++;
  const id = uid();
  storeList([...list, { id, name: "桌面 " + n }]);
  if (move) moveTo(move, id);
  switchSpace(id, keep);
}
async function removeSpace(d) {
  const all = spaces(),
    target = all[all.findIndex((x) => x.id === d.id) - 1];
  if (!target) return;
  const any = S.wins.some((w) => w.space === d.id);
  if (
    (any || S.cfg.layouts?.[d.id]) &&
    !(await ask(
      "移除「" + d.name + "」？",
      null,
      "打开的窗口会移到「" + target.name + "」。此桌面的布局记录会被移除。",
    ))
  ) {
    ui({ overlay: "overview" });
    return;
  }
  const layouts = { ...S.cfg.layouts };
  delete layouts[d.id];
  ui({
    space: S.space === d.id ? target.id : S.space,
    wins: S.wins.map((w) =>
      w.space === d.id ? { ...w, space: target.id } : w,
    ),
    overlay: "overview",
  });
  config({ desktops: all.slice(1).filter((x) => x.id !== d.id), layouts });
}
async function editName(d) {
  const next = await ask("桌面名称", d.name);
  if (next)
    storeList(
      spaces().map((x) =>
        x.id === d.id ? { ...x, name: next.slice(0, 24) } : x,
      ),
    );
  ui({ overlay: "overview" });
}
export const ratio = () =>
  Math.min(0.7, Math.max(0.3, S.ratios?.[S.space] || 0.5));
export const dividerX = () =>
  Math.max(
    Math.min(360, innerWidth / 2),
    Math.min(
      fittedPairWidth() ?? Math.round(innerWidth * ratio()),
      innerWidth - 360,
    ),
  );
function setRatio(value) {
  const edge = Math.min(0.5, Math.max(0.3, 360 / innerWidth));
  ui({
    ratios: {
      ...S.ratios,
      [S.space]: Math.min(1 - edge, Math.max(edge, value)),
    },
  });
}
export function SplitHandle({ drag }) {
  const pair = S.wins.filter((w) => currentSpace(w) && !w.min).slice(-2);
  if (
    S.overlay ||
    pair.length !== 2 ||
    !pair.every((w) => w.tile && !w.max) ||
    pair[0].tile === pair[1].tile
  )
    return null;
  const left = dividerX();
  function adjust(value) {
    if (pairPlayer() && classSettings().pairAuto)
      changeLayout({ pairAuto: false });
    setRatio(value);
  }
  const min = Math.round(Math.min(50, Math.max(30, 36000 / innerWidth)));
  return (
    <div
      className="spaceGrip"
      role="separator"
      aria-label="调整分屏比例"
      tabIndex={0}
      title="拖动或用左右键调整分屏比例，双击等分"
      aria-orientation="vertical"
      aria-valuenow={Math.round((left / innerWidth) * 100)}
      aria-valuemin={min}
      aria-valuemax={100 - min}
      style={{ left: left - 5, zIndex: 6 + S.wins.length }}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.focus({ preventScroll: true });
        const start = ratio();
        const adaptive = pairPlayer() && classSettings().pairAuto;
        drag(
          e,
          (dx) => adjust((left + dx) / innerWidth),
          (commit) => {
            if (commit) return;
            setRatio(start);
            if (adaptive) changeLayout({ pairAuto: true });
          },
        );
      }}
      onDoubleClick={() => adjust(0.5)}
      onKeyDown={(e) => {
        if (e.ctrlKey) return;
        if (["ArrowLeft", "ArrowRight", "Home"].includes(e.key)) {
          e.preventDefault();
          adjust(
            e.key === "Home"
              ? 0.5
              : left / innerWidth + (e.key === "ArrowLeft" ? -0.04 : 0.04),
          );
        }
      }}
    >
      <span />
    </div>
  );
}
export function saveLayout() {
  const wins = S.wins
    .filter(currentSpace)
    .map(({ id, file, x, y, w, h, max, tile, min, section, page }) => ({
      id,
      file,
      x,
      y,
      w,
      h,
      max,
      tile,
      min,
      section,
      page,
    }));
  if (!wins.length) return toast("先在这个桌面打开窗口");
  const triple = classroom();
  const lesson = triple?.group.find((w) => w.id === "lecture");
  const study = triple
    ? {
        layout: classSettings(),
        wide: !!lesson.wide,
        previous: lesson.lessonLayout,
        floating: !!triple.floating,
      }
    : null;
  config({
    layouts: { ...S.cfg.layouts, [S.space]: { wins, ratio: ratio(), study } },
  });
  toast("布局已保存，下次启动可从窗口总览恢复");
}
export function restoreLayout() {
  const stored = S.cfg.layouts?.[S.space];
  if (!Array.isArray(stored?.wins)) return toast("这个桌面还没有保存的布局");
  let count = 0,
    skipped = 0;
  const destinations = stored.wins.filter(
    (w) =>
      w &&
      Object.hasOwn(apps, w.id) &&
      !["search", "launch", "bin"].includes(w.id) &&
      [w.x, w.y, w.w, w.h].every(Number.isFinite),
  );
  for (const {
    id,
    file,
    x,
    y,
    w,
    h,
    max,
    tile,
    min,
    section,
    page,
  } of destinations) {
    const f = item(file);
    if (
      file &&
      (!f ||
        trashed(f) ||
        (id === "files" ? f.type !== "folder" : f.type !== id)) &&
      !(id === "files" && ["all", "fav", "bin"].includes(file))
    ) {
      skipped++;
      continue;
    }
    const win = S.wins.find((v) => v.id === id);
    if (win && win.file !== file && win.file) {
      skipped++;
      continue;
    }
    show(id, file || "", {
      x,
      y,
      w: Math.max(w, stored.study?.floating ? 300 : 370),
      h: Math.max(h, stored.study?.floating ? 185 : 285),
      max: !!max,
      tile: ["left", "right"].includes(tile) ? tile : null,
      min: !!min,
      ...(id === "notebook" && typeof section === "string" ? { section } : {}),
      ...(id === "settings" && Number.isInteger(page) && page >= 0 && page <= 3
        ? { page }
        : {}),
    });
    count++;
  }
  if (Number.isFinite(stored.ratio)) setRatio(stored.ratio);
  if (stored.study?.layout) {
    // A restored three-pane desk must never replace another open notebook.
    const restored = (id) => {
      const file = destinations.find((w) => w.id === id)?.file;
      const win = S.wins.find(
        (w) => w.id === id && currentSpace(w) && w.file === file,
      );
      return win && item(file)?.type === id && !trashed(item(file))
        ? item(file)
        : null;
    };
    const v = restored("lecture"),
      n = restored("notes"),
      b = restored("notebook");
    if (
      v &&
      n &&
      b &&
      n.lectureId === v.id &&
      v.sourceId === n.id &&
      b.sourceId === n.id
    ) {
      const prev = stored.study.previous;
      ui({
        wins: S.wins.map((w) =>
          w.id === "lecture"
            ? {
                ...w,
                lessonPair: "triple",
                lessonLayout: {
                  max: !!prev?.max,
                  tile: ["left", "right"].includes(prev?.tile)
                    ? prev.tile
                    : null,
                  wide: !!prev?.wide,
                },
                wide: !!stored.study.wide,
                classFloating: !!stored.study.floating,
                classFiles: { notes: n.id, notebook: b.id },
              }
            : w,
        ),
      });
      config({ classLayout: classSettings(stored.study.layout) });
    }
  }
  toast(
    "已恢复 " +
      count +
      " 个窗口" +
      (skipped ? "，跳过 " + skipped + " 个已移除或正在使用的项目" : ""),
  );
}
export function spaceDrag(e, id) {
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("application/x-nexus-win", id);
}
export function Spaces() {
  const list = spaces(),
    current = list.find((d) => d.id === S.space) || list[0],
    scroll = useRef(null);
  const [over, highlight] = useState("");
  useEffect(() => {
    scroll.current
      ?.querySelector(".chosen")
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [S.space]);
  const drop = (id) => ({
    onDragOver: (e) => {
      if (e.dataTransfer.types.includes("application/x-nexus-win")) {
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        highlight(id);
      }
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget)) highlight("");
    },
    onDrop: (e) => {
      const w = e.dataTransfer.getData("application/x-nexus-win");
      highlight("");
      if (!S.wins.some((v) => v.id === w)) return;
      e.stopPropagation();
      e.preventDefault();
      if (id === "new") addSpace(true, w);
      else moveTo(w, id);
    },
  });
  return (
    <section className="spacesRail" aria-label="桌面空间">
      <div
        className="spaceList"
        ref={scroll}
        onWheel={(e) => {
          const strip = e.currentTarget;
          if (
            Math.abs(e.deltaY) > Math.abs(e.deltaX) &&
            strip.scrollWidth > strip.clientWidth
          )
            strip.scrollLeft += e.deltaY;
        }}
      >
        {list.map((d) => {
          const windows = S.wins.filter((w) => (w.space || "home") === d.id);
          return (
            <div
              className={
                "spaceTab" +
                (S.space === d.id ? " chosen" : "") +
                (over === d.id ? " dropping" : "")
              }
              key={d.id}
              {...drop(d.id)}
            >
              <button
                className="spaceMini"
                aria-current={d.id === S.space ? "true" : undefined}
                title={"切换到" + d.name}
                onClick={() => switchSpace(d.id)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  editName(d);
                }}
              >
                <span
                  className={"miniWall wall" + S.cfg.wall}
                  style={
                    S.cfg.wall === 3
                      ? { backgroundImage: 'url("' + S.cfg.custom + '")' }
                      : {}
                  }
                >
                  {windows.slice(-4).map((w) => (
                    <Icon key={w.id} id={dockIdentity(w)} size={21} />
                  ))}
                </span>
                <b className="ell">{d.name}</b>
              </button>
              {d.id !== "home" && (
                <button
                  className="spaceDelete"
                  title={"移除" + d.name}
                  onClick={() => removeSpace(d)}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          );
        })}
        <button
          title="新建桌面"
          className={"spacePlus" + (over === "new" ? " dropping" : "")}
          {...drop("new")}
          onClick={() => addSpace(true)}
        >
          <Plus size={24} />
        </button>
      </div>
      <div className="spaceOps">
        <button title="重命名当前桌面" onClick={() => editName(current)}>
          <PenLine />
        </button>
        <button
          title="保存当前桌面布局"
          onClick={saveLayout}
          disabled={!S.wins.some(currentSpace)}
        >
          <Save />
          <span>记住布局</span>
        </button>
        <button
          title="恢复桌面布局"
          onClick={restoreLayout}
          disabled={!S.cfg.layouts?.[S.space]}
        >
          <RotateCcw />
          <span>恢复</span>
        </button>
      </div>
    </section>
  );
}
