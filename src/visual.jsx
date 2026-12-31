import { openSource } from "./sourceLinks";
import { useState, useRef, useEffect, useMemo } from "react";
import {
  S,
  openFile,
  create,
  patch,
  uid,
  item,
  toast,
  content,
  live,
  rename,
  trashed,
} from "./model";
import { download, pick, ingest } from "./storage";
import { summary } from "./runSummary";
import "./workUX.css";
import {
  I,
  B,
  Icon,
  SelectDoc,
  documentPickerEvents,
  Actions,
  Empty,
  newDoc,
  attach,
} from "./ui";
import { drag } from "./main";
import { HandoutReader, isSlides } from "./handoutReader";
import { openInsight } from "./Insight";
import { PairButton } from "./handout";
const colors = ["#fff0b8", "#ffcfde", "#d6e6ff", "#c7f6e9", "#eadbff"];
function linkedStudy(node) {
  const study = node && item(node.source);
  return study?.type === "research" && !trashed(study) && study.runs?.length
    ? study
    : null;
}
function StudyCard({ study }) {
  const rows = summary(study.runs, study.base, study.low),
    winner = rows[0];
  const max = Math.max(Number.MIN_VALUE, ...rows.map((r) => Math.abs(r.mean)));
  const base = rows.find((r) => r.deltaText === "基线");
  const visible = rows.slice(0, 4);
  if (base && !visible.includes(base)) visible[3] = base;
  return (
    <div className="studySnapshot">
      <b className="ell" title={study.name}>
        {study.name}
      </b>
      <div className="snapshotHeadline">
        <strong>{winner.stats.split(" ± ")[0]}</strong>
        <small className="ell">
          {study.metric || "Accuracy"} {study.low ? "↓" : "↑"}
        </small>
      </div>
      <div className="ell" title={winner.name}>
        {winner.name} · {winner.n} 次 ·{" "}
        {winner === base ? "基线领先" : "较基线 " + winner.deltaText}
      </div>
      <section>
        {visible.map((r) => (
          <div
            key={r.name}
            title={r.name + "　" + r.stats + "　" + r.deltaText}
          >
            <span className="ell">{r.name}</span>
            <div>
              <i style={{ width: (Math.abs(r.mean) / max) * 100 + "%" }} />
            </div>
            <span>{r.stats.split(" ± ")[0]}</span>
          </div>
        ))}
      </section>
      <button onClick={() => openFile(study.id)}>
        查看全部 {rows.length} 种方法 <I n="ArrowUpRight" size={13} />
      </button>
    </div>
  );
}
export function Board({ i, w }) {
  return (
    <div className="col full">
      {i ? (
        <Canvas key={i.id} w={w} i={i} />
      ) : (
        <Empty
          id="board"
          action={
            <B c="primary" fn={() => create("board")}>
              创建画布
            </B>
          }
        >
          开始整理想法
        </Empty>
      )}
    </div>
  );
}
function Canvas({ i, w }) {
  const [from, link] = useState(null),
    [sel, select] = useState(() =>
      linkedStudy(i.nodes?.at(-1)) ? i.nodes.at(-1).id : "",
    ),
    [detail, expand] = useState(""),
    [color, pick] = useState(0),
    surface = useRef(),
    undo = useRef([]),
    redo = useRef([]);
  // Frame-local positions keep pointer movement out of workspace autosaves.
  const [motion, setMotion] = useState(null);
  const references = useMemo(
    () =>
      live()
        .filter((f) => !["folder", "board"].includes(f.type))
        .map((f) => (
          <option key={f.id} value={f.id}>
            {f.name}
          </option>
        )),
    [S.items],
  );
  const {
      view = { x: 0, y: 0, z: 1 },
      nodes = [],
      edges = [],
    } = motion ? { ...i, ...motion } : i,
    { x, y, z } = view;
  const nodeById = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const change = (v) => patch(i.id, v);
  function moveCanvas(e, node) {
    let next = null;
    drag(
      e,
      (a, b) => {
        if (!next && a * a + b * b < 4) return;
        if (!next && node) remember();
        next = node
          ? {
              nodes: nodes.map((f) =>
                f.id === node.id ? { ...f, x: f.x + a / z, y: f.y + b / z } : f,
              ),
            }
          : { view: { x: x + a, y: y + b, z } };
        setMotion(next);
      },
      (commit) => {
        setMotion(null);
        if (next && commit && item(i.id) === i) change(next);
      },
    );
  }
  const lastNode = nodes.at(-1),
    selected = nodes.find((n) => n.id === sel);
  const previous = useRef(lastNode?.id);
  useEffect(() => {
    if (lastNode?.id !== previous.current && lastNode?.source)
      select(lastNode.id);
    previous.current = lastNode?.id;
  }, [lastNode?.id]);
  function inquire() {
    const study = linkedStudy(selected);
    if (!selected) return attach(i);
    if (study && detail !== selected.id) return attach(study);
    if (!selected.text.trim()) return toast("请先写下便签内容");
    attach(null, selected.text);
  }
  const dimensions = (node) => (linkedStudy(node) ? [238, 250] : [216, 145]);
  function remember() {
    undo.current.push({ nodes, edges, view });
    if (undo.current.length > 60) undo.current.shift();
    redo.current = [];
  }
  useEffect(() => {
    const capture = (e) => {
      if (e.detail === i.id) remember();
    };
    window.addEventListener("nexus-before-card", capture);
    return () => window.removeEventListener("nexus-before-card", capture);
  }, [i]);
  function step(a, b) {
    while (
      a.current.length &&
      a.current.at(-1).nodes === nodes &&
      a.current.at(-1).edges === edges
    )
      a.current.pop();
    if (!a.current.length) return;
    b.current.push({ nodes, edges, view });
    change(a.current.pop());
    link(null);
    select("");
  }
  function zoom(
    v,
    cx = surface.current.clientWidth / 2,
    cy = surface.current.clientHeight / 2,
  ) {
    const scale = Math.min(3, Math.max(0.2, v));
    change({
      view: {
        z: scale,
        x: cx - ((cx - x) * scale) / z,
        y: cy - ((cy - y) * scale) / z,
      },
    });
  }
  function insert(cx, cy, source) {
    const id = uid();
    remember();
    change({
      nodes: [
        ...nodes,
        {
          id,
          x: (cx - x) / z - 105,
          y: (cy - y) / z - 60,
          text: source ? content(source).slice(0, 450) : "",
          color,
          source: source?.id,
        },
      ],
    });
    select(id);
    requestAnimationFrame(() => document.getElementById("card" + id)?.focus());
  }
  const center = (source) =>
    insert(
      surface.current.clientWidth / 2 + (nodes.length % 4) * 12,
      surface.current.clientHeight / 2 + (nodes.length % 4) * 12,
      source,
    );
  function edit(n, v) {
    change({ nodes: nodes.map((f) => (f.id === n.id ? { ...n, ...v } : f)) });
  }
  function fit() {
    if (!nodes.length) return change({ view: { x: 0, y: 0, z: 1 } });
    const left = Math.min(...nodes.map((n) => n.x)),
      top = Math.min(...nodes.map((n) => n.y)),
      right = Math.max(...nodes.map((n) => n.x + dimensions(n)[0])),
      bottom = Math.max(...nodes.map((n) => n.y + dimensions(n)[1])),
      { clientWidth: a, clientHeight: b } = surface.current,
      scale = Math.min(1, (a - 60) / (right - left), (b - 60) / (bottom - top));
    change({
      view: {
        x: a / 2 - (scale * (right + left)) / 2,
        y: b / 2 - (scale * (bottom + top)) / 2,
        z: scale,
      },
    });
  }
  function connect(id) {
    if (!from) return link(id);
    if (from !== id) {
      remember();
      const has = edges.find((e) => e.includes(from) && e.includes(id));
      change({
        edges: has ? edges.filter((e) => e !== has) : [...edges, [from, id]],
      });
    }
    link(null);
  }
  return (
    <>
      <div className="bar">
        <SelectDoc w={w} />
        <B n="StickyNote" c="primary" fn={() => center()}>
          便签
        </B>
        <select
          className="docPick"
          data-reference-picker=""
          aria-label="引用资料"
          {...documentPickerEvents}
          value=""
          onChange={(e) => center(item(e.target.value))}
        >
          <option value="" disabled>
            引用资料
          </option>
          {references}
        </select>
        <div className="flex" />
        <B n="Undo2" t="撤销" fn={() => step(undo, redo)} />
        <B n="Redo2" t="重做" fn={() => step(redo, undo)} />
        <B n="Pencil" t="重命名" fn={() => rename(i)} />
        <B n="Download" t="导出" fn={() => download(i)} />
        <B n="Sparkles" t="询问 AI" c={selected ? "askCard" : ""} fn={inquire}>
          {selected && <span>问这张卡片</span>}
        </B>
      </div>
      <div
        className="canvas flex"
        ref={surface}
        style={{
          backgroundPosition: x + "px " + y + "px",
          backgroundSize: 22 * z + "px " + 22 * z + "px",
        }}
        onPointerDown={(e) => {
          select("");
          link(null);
          moveCanvas(e);
        }}
        onDoubleClick={(e) =>
          insert(e.nativeEvent.offsetX, e.nativeEvent.offsetY)
        }
        onWheel={(e) => {
          if (e.target.tagName === "TEXTAREA") return;
          let r = surface.current.getBoundingClientRect();
          zoom(
            z * Math.exp(-e.deltaY * 0.0015),
            e.clientX - r.left,
            e.clientY - r.top,
          );
        }}
      >
        <div
          className="plane"
          style={{
            transform: "translate(" + x + "px," + y + "px) scale(" + z + ")",
          }}
        >
          <svg
            width="1"
            height="1"
            style={{ overflow: "visible", pointerEvents: "none" }}
          >
            {edges.map(([a, b]) => {
              const n = nodeById.get(a),
                m = nodeById.get(b);
              return (
                n &&
                m && (
                  <line
                    key={a + b}
                    x1={n.x + dimensions(n)[0] / 2}
                    y1={n.y + dimensions(n)[1] / 2}
                    x2={m.x + dimensions(m)[0] / 2}
                    y2={m.y + dimensions(m)[1] / 2}
                    stroke="#8394cd"
                    strokeWidth="2.5"
                  />
                )
              );
            })}
          </svg>
          {nodes.map((n) => {
            const study = linkedStudy(n);
            return (
              <div
                key={n.id}
                className={
                  "card " +
                  (study ? "studyCard " : "") +
                  (from === n.id || sel === n.id ? "picked" : "")
                }
                style={{ left: n.x, top: n.y, background: colors[n.color] }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  select(n.id);
                  if (!e.target.closest("button,textarea")) {
                    moveCanvas(e, n);
                  }
                }}
                onDoubleClick={(e) => e.stopPropagation()}
              >
                <div className="line">
                  <I n="GripHorizontal" />
                  {study && (
                    <span className="cardSource">
                      {detail === n.id ? "摘录" : "实时实验"}
                    </span>
                  )}
                  <div className="flex" />
                  {study && (
                    <B
                      t={detail === n.id ? "查看实时对比" : "查看摘录"}
                      n={detail === n.id ? "FlaskConical" : "FileText"}
                      fn={() => expand(detail === n.id ? "" : n.id)}
                    />
                  )}
                  {(n.source || n.sourceLocation) && (
                    <B
                      t="打开来源"
                      n="ExternalLink"
                      fn={() => {
                        if (n.sourceLocation)
                          return openSource(n.sourceLocation);
                        if (n.sourcePage)
                          patch(n.source, { page: n.sourcePage });
                        openFile(n.source);
                      }}
                    />
                  )}
                  <B n="Link2" t="连接或断开" fn={() => connect(n.id)} />
                  <B
                    n="X"
                    t="删除便签"
                    fn={() => {
                      remember();
                      change({
                        nodes: nodes.filter((f) => f !== n),
                        edges: edges.filter((e) => !e.includes(n.id)),
                      });
                      link(null);
                    }}
                  />
                </div>
                {study && detail !== n.id ? (
                  <StudyCard study={study} />
                ) : (
                  <textarea
                    id={"card" + n.id}
                    onBlur={(e) => {
                      delete e.currentTarget.dataset.editing;
                    }}
                    placeholder="写下想法…"
                    value={n.text}
                    onChange={(e) => {
                      if (!e.currentTarget.dataset.editing) {
                        remember();
                        e.currentTarget.dataset.editing = "yes";
                      }
                      edit(n, { text: e.target.value });
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
        <div
          className="canvasbar line"
          onDoubleClick={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          {colors.map((c, k) => (
            <button
              key={k}
              aria-label={"颜色 " + k}
              style={{ background: c }}
              className={color === k ? "ring" : ""}
              onClick={() => {
                pick(k);
                let n = nodes.find((n) => n.id === sel);
                if (n) {
                  remember();
                  edit(n, { color: k });
                }
              }}
            />
          ))}
          <B n="Minus" t="缩小" fn={() => zoom(z / 1.2)} />
          <span>{Math.round(z * 100)}%</span>
          <B n="Plus" t="放大" fn={() => zoom(z * 1.2)} />
          <B n="Scan" t="适应画布" fn={fit} />
        </div>
        {from && <span className="linktip">点击另一张便签的连接图标</span>}
      </div>
    </>
  );
}
export function Paper({ w, i }) {
  const narrow = w.w < 780;
  return (
    <div className="col full">
      <div className="bar handoutTop">
        <SelectDoc w={w} />
        <div className="flex" />
        {window.desktop && !isSlides(i) && (
          <B
            c="piButton"
            n="BookOpen"
            t={i ? "将当前 PDF 导入 PaperInsight" : "打开 PaperInsight"}
            fn={() => openInsight(i)}
          >
            <span>PaperInsight</span>
          </B>
        )}
        {i && (
          <>
            <PairButton i={i} />
            <Actions i={i} />
          </>
        )}
      </div>
      {i ? (
        <HandoutReader key={i.id} i={i} narrow={narrow} />
      ) : (
        <Empty
          id="paper"
          action={
            <div className="line">
              <B c="primary" fn={() => newDoc("paper")}>
                导入 PDF
              </B>
              <B
                n="FileText"
                fn={() => pick((files) => ingest(files, "", true), ".pptx")}
              >
                导入 PPTX
              </B>
            </div>
          }
        >
          阅读课件与论文
          {window.desktop && (
            <div className="piIntro">
              <button onClick={() => openInsight()}>
                <Icon id="insight" size={32} />
                <div>
                  PaperInsight 精读<small>文献库、双语对照、笔记与生词</small>
                </div>
              </button>
            </div>
          )}
        </Empty>
      )}
    </div>
  );
}
