import { projectAttachment } from "./sourceLinks";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Plus,
  Search,
  Network,
  Route,
  FilePenLine,
  Microscope,
  CircleHelp,
  NotebookPen,
  BookOpen,
  Quote,
  FileText,
  FlaskConical,
  SquareTerminal,
  CheckSquare,
  PanelRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Link2,
  Link2Off,
  X,
  Pencil,
  Trash2,
  Download,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import {
  S,
  active,
  patch,
  item,
  uid,
  day,
  toast,
  ask,
  trashed,
  openProjectFile,
  windowPatch,
} from "./model";
import { openProjectPaper } from "./Insight";
import { saveAs } from "./storage";
import { projectGraph, connectionPath } from "./graphData.mjs";
import "./projectGraph.css";

const kinds = {
  project: ["课题", Network, "#197be0"],
  question: ["研究问题", CircleHelp, "#865adc"],
  note: ["笔记", NotebookPen, "#ce8716"],
  paper: ["论文", BookOpen, "#2278de"],
  evidence: ["文献证据", Quote, "#de5679"],
  method: ["方法", Microscope, "#008e83"],
  run: ["实验记录", FlaskConical, "#17814b"],
  book: ["实验本", SquareTerminal, "#5460dc"],
  file: ["资料", FileText, "#57728d"],
  task: ["任务", CheckSquare, "#db6e30"],
};
const relationTypes = [
  "关联",
  "支持",
  "质疑",
  "验证",
  "对照",
  "引用",
  "依赖",
  "启发",
  "补充",
];
const positions = [
  [50, 11],
  [82, 17],
  [85, 50],
  [82, 83],
  [50, 89],
  [18, 83],
  [15, 50],
  [18, 17],
];
// Each direct node gets two non-overlapping positions for a second hop
// on wide displays. A shared neighbour is drawn only once.
const inner = [
  [50, 27],
  [71, 27],
  [71, 50],
  [71, 73],
  [50, 73],
  [29, 73],
  [29, 50],
  [29, 27],
];
const outer = [
  [
    [50, 7],
    [30, 7],
  ],
  [
    [90, 7],
    [70, 7],
  ],
  [
    [90, 50],
    [90, 28],
  ],
  [
    [90, 93],
    [90, 72],
  ],
  [
    [50, 93],
    [70, 93],
  ],
  [
    [10, 93],
    [30, 93],
  ],
  [
    [10, 50],
    [10, 72],
  ],
  [
    [10, 7],
    [10, 28],
  ],
];
const layouts = [
  [],
  [2],
  [6, 2],
  [0, 3, 5],
  [0, 2, 4, 6],
  [0, 2, 3, 5, 6],
  [0, 1, 3, 4, 5, 7],
  [0, 1, 2, 3, 5, 6, 7],
  [0, 1, 2, 3, 4, 5, 6, 7],
];
const coords = ([x, y]) => ({ left: x + "%", top: y + "%" });
const color = (n) => ({ "--node": kinds[n.kind][2] });
function Glyph({ n, size = 16 }) {
  const Icon = kinds[n.kind][1];
  return (
    <span className="kgGlyph" style={color(n)}>
      <Icon size={size} />
    </span>
  );
}

function graphAction(i, n, set) {
  const src = n.source;
  const locate = (tab, key) =>
    windowPatch("research", {
      projectTab: tab,
      destination: { tab, key, stamp: uid() },
    });
  if (n.kind === "evidence") {
    const file = item(src.source);
    if (src.paperRef)
      return [
        "查看原文 · 第 " + src.page + " 页",
        () => openProjectPaper(i.id, src.paperRef, src.page),
      ];
    if (file?.type === "paper" && !trashed(file))
      return [
        "查看原文 · 第 " + src.page + " 页",
        () => {
          patch(file.id, { page: src.page });
          openProjectFile(i.id, file.id);
        },
      ];
    return ["查看文献证据", () => locate("evidence", src.id)];
  }
  if (n.id.startsWith("p:"))
    return ["在 PaperInsight 阅读", () => openProjectPaper(i.id, src)];
  if (n.id.startsWith("f:"))
    return ["打开" + kinds[n.kind][0], () => projectAttachment(i, src)];
  if (n.kind === "run" && src.book)
    return [
      "定位实验记录",
      () => windowPatch("research", { projectTab: "lab", focusRun: src.id }),
    ];
  if (n.kind === "run") return ["查看原始数据", () => locate("raw", src.id)];
  if (n.kind === "method")
    return ["对比实验结果", () => locate("results", n.id)];
  if (n.id === "notes" || n.id.startsWith("line:"))
    return ["编辑研究笔记", () => set(2)];
  if (n.kind === "task")
    return ["打开项目概览", () => locate("home", n.id.slice(2))];
  if (n.kind === "project") return ["打开项目概览", () => set(4)];
}

// A local view avoids overlapping labels on large collections. All neighbours
// are reachable via pagination, and the index searches the complete graph.
function MapView({ graph, current, adjacent, visit, page, turn }) {
  const [view, move] = useState({ x: 0, y: 0, z: 1 });
  const [hot, hover] = useState("");
  const map = useRef(null);
  const drag = useRef(null);
  const [wide, expand] = useState(false);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      expand(width >= 1100 && height >= 820);
    });
    observer.observe(map.current);
    return () => observer.disconnect();
  }, []);
  const pages = Math.max(1, Math.ceil(adjacent.length / 8));
  const start = Math.min(page, pages - 1);
  const ring = adjacent.slice(start * 8, start * 8 + 8);
  const slots = layouts[ring.length];
  const second = new Map();
  if (wide)
    ring.forEach((id, k) => {
      let j = 0;
      for (const child of graph.neighbours.get(id).keys()) {
        if (
          child === current.id ||
          child === "project" ||
          graph.neighbours.get(current.id).has(child) ||
          second.has(child)
        )
          continue;
        second.set(child, outer[slots[k]][j++]);
        if (j === 2) break;
      }
    });
  const placed = new Map([
    [current.id, [50, 50]],
    ...ring.map((id, k) => [id, (second.size ? inner : positions)[slots[k]]]),
    ...second,
  ]);
  const lines = [];
  for (const [key, a] of placed) {
    const links = graph.neighbours.get(key);
    for (const [other, b] of placed) {
      if (
        other === current.id ||
        (key !== current.id && other <= key) ||
        !links.has(other)
      )
        continue;
      const related = links.get(other);
      const edge = related.find((e) => e.id) || related[0];
      lines.push({
        edge,
        a,
        b,
        spoke: key === current.id,
        active: hot === key || hot === other,
      });
    }
  }
  return (
    <div
      ref={map}
      className={second.size ? "kgMap kgWide" : "kgMap"}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary || e.target.closest("button"))
          return;
        drag.current = {
          id: e.pointerId,
          x: e.clientX - view.x,
          y: e.clientY - view.y,
        };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (
          start?.id !== e.pointerId ||
          !e.currentTarget.hasPointerCapture(e.pointerId)
        )
          return;
        const x = e.clientX - start.x,
          y = e.clientY - start.y;
        move((v) => ({ ...v, x, y }));
      }}
      onLostPointerCapture={() => {
        drag.current = null;
      }}
      onDoubleClick={(e) => {
        if (!e.target.closest("button")) move({ x: 0, y: 0, z: 1 });
      }}
    >
      <div
        className="kgPlane"
        style={{
          transform:
            "translate(" +
            view.x +
            "px," +
            view.y +
            "px) scale(" +
            view.z +
            ")",
        }}
      >
        <svg className="kgEdges" aria-hidden="true">
          {lines.map(({ edge, a, b, spoke, active }) => (
            <line
              key={JSON.stringify([a, b])}
              x1={a[0] + "%"}
              y1={a[1] + "%"}
              x2={b[0] + "%"}
              y2={b[1] + "%"}
              stroke={
                active ? "var(--blue)" : edge.id ? "#9565e4" : "currentColor"
              }
              strokeWidth={active ? 2 : 1.3}
              strokeDasharray={spoke ? undefined : "4 5"}
              opacity={edge.id || active ? 1 : spoke ? 0.48 : 0.3}
            />
          ))}
        </svg>
        {lines.map(
          ({ edge, a, b, spoke, active }) =>
            (spoke || active) && (
              <span
                key={JSON.stringify([a, b])}
                className="kgRelation"
                style={{
                  ...coords([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
                  color: edge.id
                    ? "#8953c8"
                    : active
                      ? "var(--blue)"
                      : undefined,
                }}
              >
                {edge.label}
              </span>
            ),
        )}
        {[...placed].map(([id, xy]) => {
          const n = graph.nodes.get(id);
          const center = id === current.id;
          return (
            <button
              key={id}
              type="button"
              className={second.has(id) ? "kgNode kgSecondary" : "kgNode"}
              style={{ ...coords(xy), ...color(n) }}
              title={
                n.name +
                (center
                  ? ""
                  : " · " + graph.neighbours.get(id).size + " 个关联")
              }
              aria-current={center ? "true" : undefined}
              aria-label={kinds[n.kind][0] + " · " + n.name}
              onFocus={() => hover(id)}
              onBlur={() => hover("")}
              onMouseEnter={() => hover(id)}
              onMouseLeave={() => hover("")}
              onClick={() => visit(id)}
            >
              <Glyph n={n} size={center ? 26 : 20} />
              <span className="kgCaption">{n.name}</span>
            </button>
          );
        })}
      </div>
      <div className="kgZoom">
        <button
          aria-label="缩小图谱"
          disabled={view.z < 0.7}
          onClick={() => move({ ...view, z: view.z - 0.2 })}
        >
          <ZoomOut size={15} />
        </button>
        <button
          aria-label="复位图谱"
          title="复位图谱，或双击画布空白处"
          onClick={() => move({ x: 0, y: 0, z: 1 })}
        >
          <span>{Math.round(view.z * 100)}%</span>
        </button>
        <button
          aria-label="放大图谱"
          disabled={view.z > 1.7}
          onClick={() => move({ ...view, z: view.z + 0.2 })}
        >
          <ZoomIn size={15} />
        </button>
      </div>
      {pages > 1 && (
        <div className="kgPage">
          <button
            aria-label="上一组节点"
            disabled={!start}
            onClick={() => turn(start - 1)}
          >
            <ChevronLeft size={15} />
          </button>
          {start + 1} / {pages}
          <button
            aria-label="下一组节点"
            disabled={start === pages - 1}
            onClick={() => turn(start + 1)}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}
    </div>
  );
}

function Picker({ discuss, graph, current, linking, tracing, select, close }) {
  const [text, edit] = useState(""),
    [target, trace] = useState(""),
    [kind, filter] = useState(""),
    [relation, choose] = useState("关联"),
    [limit, more] = useState(40);
  const all = [...graph.nodes.values()].filter((n) =>
    tracing ? n !== current && n.kind !== "project" : !linking || n !== current,
  );
  const route = useMemo(
    () => connectionPath(graph, current.id, target),
    [graph, current, target],
  );
  const matches = all.filter(
    (n) =>
      (!kind || kind === n.kind) &&
      (!text.trim() ||
        [n.name, n.text]
          .join(" ")
          .toLowerCase()
          .includes(text.trim().toLowerCase())),
  );
  const query = useRef(null);
  function keys(e) {
    if (
      e.nativeEvent.isComposing ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey
    )
      return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      if (target) trace("");
      else close();
      return;
    }
    if (target) return;
    const field = e.target === query.current;
    const row = e.target.closest(".kgRow");
    if (
      (!field && !row) ||
      !["ArrowDown", "ArrowUp", "Home", "End", "Enter"].includes(e.key)
    )
      return;
    if (field && (e.key === "Home" || e.key === "End")) return;
    if (e.key === "Enter") {
      if (field && text.trim() && matches.length) {
        e.preventDefault();
        // Only an explicit choice may create a link.
        const first = e.currentTarget.querySelector(".kgRow");
        if (linking) first?.focus();
        else first?.click();
      }
      return;
    }
    e.preventDefault();
    const rows = [...e.currentTarget.querySelectorAll(".kgRow")];
    const currentRow = rows.indexOf(row);
    const index =
      e.key === "Home"
        ? 0
        : e.key === "End" || (field && e.key === "ArrowUp")
          ? rows.length - 1
          : currentRow + (e.key === "ArrowDown" ? 1 : -1);
    if (index < 0) query.current?.focus();
    else rows[index]?.focus();
  }
  return (
    <aside
      className="kgRail kgPicker"
      id="graph-inspector"
      onKeyDown={keys}
      aria-label="选择图谱节点"
    >
      <div className="kgActions">
        <strong className="flex">
          {linking ? "建立关联" : tracing ? "查找关联路径" : "搜索全部节点"}
        </strong>
        <button aria-label="关闭节点列表" onClick={close}>
          <X size={16} />
        </button>
      </div>
      {target ? (
        <div className="kgRoute">
          <div className="kgCount">
            {route.length
              ? "最短路径 · " + (route.length - 1) + " 步"
              : "没有找到直接或间接的关联"}
          </div>
          {(route.length ? route : [current.id, target]).map((id, j) => {
            const node = graph.nodes.get(id);
            if (!node) return null;
            const before = route[j - 1];
            return (
              <div key={id}>
                {before && (
                  <div className="kgStep">
                    {graph.neighbours
                      .get(before)
                      .get(id)
                      .map((e, k) => (
                        <div key={k}>
                          {e.from === before ? "↓" : "↑"} {e.label}
                          {e.id ? " · 手动" : ""}
                        </div>
                      ))}
                  </div>
                )}
                <button className="kgRow" onClick={() => select(id)}>
                  <Glyph n={node} />
                  <span className="flex">
                    {node.name}
                    <small>{kinds[node.kind][0]}</small>
                  </span>
                </button>
              </div>
            );
          })}
          <p className="kgTip">
            仅追踪已有关系，排除课题节点。箭头保留原始方向。
          </p>
          <div className="kgActions">
            {route.length > 0 && (
              <button className="kgAsk" onClick={() => discuss(route, true)}>
                <Sparkles size={15} />
                分析这条路径
              </button>
            )}
            <button onClick={() => trace("")}>
              <ChevronLeft size={14} />
              换个目标
            </button>
          </div>
        </div>
      ) : (
        <>
          {tracing && (
            <div className="kgFrom">
              <b className="ell" title={current.name}>
                从「{current.name}」出发
              </b>
              选择想追溯的目标节点
            </div>
          )}
          {linking && (
            <label className="kgFrom">
              <b className="ell" title={current.name}>
                {current.name}
              </b>
              <select
                aria-label="关联类型"
                value={relation}
                onChange={(e) => choose(e.target.value)}
              >
                {relationTypes.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>{" "}
              ↓ 选择目标
            </label>
          )}
          <div className="kgFilter">
            <input
              autoFocus
              ref={query}
              type="search"
              placeholder="名称或内容"
              aria-label="搜索图谱"
              value={text}
              onChange={(e) => {
                edit(e.target.value);
                more(40);
                e.target.closest(".kgRail").scrollTop = 0;
              }}
            />
            <select
              aria-label="节点类型"
              value={kind}
              onChange={(e) => {
                filter(e.target.value);
                more(40);
                e.target.closest(".kgRail").scrollTop = 0;
              }}
            >
              <option value="">全部</option>
              {[...new Set(all.map((n) => n.kind))].map((k) => (
                <option key={k} value={k}>
                  {kinds[k][0]}
                </option>
              ))}
            </select>
          </div>
          <div className="kgCount" role="status">
            {matches.length
              ? "找到 " + matches.length + " 个节点"
              : "没有匹配的节点"}
            {!!matches.length && <span>↑ ↓ 选择　↵ 确认</span>}
          </div>
          {matches.slice(0, limit).map((n) => (
            <button
              className="kgRow"
              key={n.id}
              onClick={() => (tracing ? trace(n.id) : select(n.id, relation))}
            >
              <Glyph n={n} />
              <span className="flex">
                {n.name}
                <small>
                  {kinds[n.kind][0]}
                  {n.kind === "run" && " · " + n.text.split("\n")[0]}
                </small>
              </span>
            </button>
          ))}
          {matches.length > limit && (
            <button onClick={() => more(limit + 40)}>加载更多</button>
          )}
        </>
      )}
    </aside>
  );
}

export function ProjectGraph({ project: i, set, anchor, onCite, inspect }) {
  const graph = useMemo(
    () =>
      projectGraph(
        i,
        (i.refs || []).map(item).filter((f) => f && !trashed(f)),
      ),
    [i, S.items],
  );
  const { nodes, neighbours, edges } = graph;
  const [stack, go] = useState(() =>
      anchor && anchor !== "project" && nodes.has(anchor)
        ? ["project", anchor]
        : ["project"],
    ),
    [mode, change] = useState(""),
    [compact, setCompact] = useState(false),
    [wide, setWide] = useState(true),
    [details, showDetails] = useState(!!inspect),
    [page, turn] = useState(0);
  const host = useRef(null);
  const inspector = useRef(null);
  const visible = !!mode || (compact ? details : wide);
  useEffect(() => {
    const el = host.current;
    const observer = new ResizeObserver(([entry]) => {
      setCompact(entry.contentRect.width < 790);
    });
    observer.observe(el);
    function find(e) {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        (!e.ctrlKey && !e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        e.key.toLowerCase() !== "f" ||
        active() !== "research" ||
        S.dialog ||
        S.overlay ||
        S.switcher ||
        document.querySelector("dialog[open]")
      )
        return;
      e.preventDefault();
      const input = el.querySelector(".kgFilter input");
      if (input) input.select();
      else change("search");
    }
    window.addEventListener("keydown", find);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", find);
    };
  }, []);
  function focusInspector(selector) {
    requestAnimationFrame(() => {
      if (active() !== "research" || S.dialog || S.overlay) return;
      const focus = host.current?.querySelector(selector);
      if (focus?.offsetHeight) focus.focus({ preventScroll: true });
      else inspector.current?.focus();
    });
  }
  function closePicker() {
    change("");
    focusInspector('[data-inspector="' + mode + '"]');
  }
  function toggleDetails() {
    change("");
    if (compact) showDetails(!visible);
    else setWide(!visible);
    inspector.current?.focus();
  }
  const current = nodes.get(stack.at(-1)) || nodes.get("project");
  const links = neighbours.get(current.id);
  const adjacent = [...links.keys()].sort(
    (a, b) => +links.get(b).some((e) => e.id) - +links.get(a).some((e) => e.id),
  );
  const action = graphAction(i, current, set);
  const questions = i.questions || [],
    saved = i.graphLinks || [];
  const owned = current.id.startsWith("q:");
  function discuss(ids, path = false) {
    const name = current.name.slice(0, 90);
    windowPatch("research", {
      projectTab: "assistant",
      graphAnchor: { project: i.id, id: current.id },
      inquiryFocus: {
        project: i.id,
        ids,
        path,
        label: name,
        q: path
          ? "沿这条路径逐步核对证据，哪些是引用关系，哪些结论还缺验证？"
          : current.kind === "question"
            ? name
            : "围绕「" + name + "」总结现有证据、局限和下一步实验。",
      },
    });
  }
  function navigate(next) {
    windowPatch("research", {
      graphAnchor: { project: i.id, id: next.at(-1) },
    });
    go(next);
    change("");
    turn(0);
    showDetails(false);
  }
  function visit(id) {
    if (id === current.id) {
      if (mode === "search") {
        change("");
        showDetails(true);
        setWide(true);
        return;
      }
      change("");
      if (!compact) return setWide(true);
      return showDetails(!details);
    }
    navigate([...stack.slice(-60), id]);
    if (mode === "search") {
      showDetails(true);
      setWide(true);
    }
  }
  async function question(edit = false) {
    const name = await ask(
      edit ? "修改研究问题" : "新建研究问题",
      edit ? current.name : "",
      !edit && current.kind !== "project"
        ? "同时关联当前节点「" + current.name.slice(0, 50) + "」"
        : "",
    );
    if (!name) return;
    if (edit) {
      patch(i.id, {
        questions: questions.map((q) =>
          q.id === current.source.id ? { ...q, name } : q,
        ),
      });
      return;
    }
    const q = { id: uid(), name, date: day() };
    const id = "q:" + q.id;
    patch(i.id, {
      questions: [q, ...questions],
      ...(current.kind === "project"
        ? {}
        : {
            graphLinks: [
              ...saved,
              { id: uid(), from: id, to: current.id, label: "关联" },
            ],
          }),
    });
    visit(id);
    showDetails(true);
    setWide(true);
  }
  async function remove() {
    if (
      !(await ask(
        "删除研究问题？",
        null,
        "同步移除与此问题的手动连线。原始资料和实验记录将保留。",
      ))
    )
      return;
    patch(i.id, {
      questions: questions.filter((q) => q.id !== current.source.id),
      graphLinks: saved.filter(
        (e) => e.from !== current.id && e.to !== current.id,
      ),
    });
    navigate(["project"]);
  }
  function choose(to, label) {
    if (mode !== "link") {
      visit(to);
      if (mode === "search") focusInspector(".kgRail h3");
      return;
    }
    const from = current.id;
    if (saved.some((e) => e.from === from && e.to === to && e.label === label))
      return toast("这条关联已存在");
    patch(i.id, { graphLinks: [...saved, { id: uid(), from, to, label }] });
    closePicker();
    turn(0);
  }
  function download() {
    const data = {
      project: i.name,
      nodes: [...nodes.values()].map(({ id, kind, name }) => ({
        id,
        kind,
        name,
      })),
      edges,
    };
    saveAs(
      JSON.stringify(data, null, 2),
      i.name + " · 知识图谱.json",
      "application/json",
    );
  }
  const start =
    Math.min(page, Math.max(0, Math.ceil(adjacent.length / 8) - 1)) * 8;
  return (
    <div
      ref={host}
      className={visible ? "kg kgInspect" : "kg"}
      onKeyDown={(e) => {
        if (
          e.key === "Escape" &&
          visible &&
          !e.nativeEvent.isComposing &&
          (mode || compact)
        ) {
          e.preventDefault();
          e.stopPropagation();
          if (mode) closePicker();
          else toggleDetails();
        }
      }}
    >
      <div className="kgHead">
        <div className="flex">
          <h2>知识图谱</h2>
          <small>
            {nodes.size} 个节点 · {edges.length} 条关系
          </small>
        </div>
        <button
          title="后退"
          aria-label="后退"
          disabled={stack.length < 2}
          onClick={() => navigate(stack.slice(0, -1))}
        >
          <ChevronLeft size={18} />
        </button>
        <button
          title="回到课题"
          aria-label="回到课题"
          onClick={() => navigate(["project"])}
        >
          <RotateCcw size={16} />
        </button>
        <button
          title="导出图谱 JSON"
          aria-label="导出图谱 JSON"
          onClick={download}
        >
          <Download size={16} />
        </button>
        <button
          data-inspector="search"
          aria-label="搜索图谱节点"
          title="搜索全部节点  Ctrl + F"
          aria-keyshortcuts="Control+F"
          aria-pressed={mode === "search"}
          onClick={() => change(mode === "search" ? "" : "search")}
        >
          <Search size={16} />
          <span>查找</span>
        </button>
        <button
          className="kgPrimary"
          aria-label="新建问题"
          title="新建问题"
          onClick={() => question()}
        >
          <Plus size={16} />
          <span>新建问题</span>
        </button>
        <button
          ref={inspector}
          className="kgInfo"
          aria-label="节点详情"
          aria-controls="graph-inspector"
          aria-expanded={visible}
          title={visible ? "收起节点面板" : "显示节点详情"}
          onClick={toggleDetails}
        >
          <PanelRight size={17} />
        </button>
      </div>
      <div className="kgBody">
        <MapView
          key={current.id}
          {...{ graph, current, adjacent, visit, page, turn }}
        />
        {mode ? (
          <Picker
            discuss={discuss}
            key={mode}
            graph={graph}
            current={current}
            linking={mode === "link"}
            tracing={mode === "trace"}
            select={choose}
            close={closePicker}
          />
        ) : (
          <aside
            className="kgRail"
            id="graph-inspector"
            key={current.id + "-" + start}
            aria-label="当前节点信息"
          >
            <div className="kgActions">
              <Glyph n={current} />
              <strong className="flex">{kinds[current.kind][0]}</strong>
              <button
                className="kgCloseInfo"
                aria-label="收起节点详情"
                onClick={toggleDetails}
              >
                <X size={15} />
              </button>
              {owned && (
                <>
                  <button title="修改研究问题" onClick={() => question(true)}>
                    <Pencil size={15} />
                  </button>
                  <button title="删除研究问题" onClick={remove}>
                    <Trash2 size={15} />
                  </button>
                </>
              )}
            </div>
            <h3 tabIndex={-1}>{current.name}</h3>
            {current.text && <p>{current.text}</p>}
            <div className="kgActions">
              {action && (
                <button onClick={action[1]}>
                  {action[0]}
                  <ArrowUpRight size={14} />
                </button>
              )}
              {current.kind === "evidence" && (
                <>
                  {action?.[0] !== "查看文献证据" && (
                    <button
                      onClick={() =>
                        windowPatch("research", {
                          projectTab: "evidence",
                          destination: {
                            tab: "evidence",
                            key: current.source.id,
                            stamp: uid(),
                          },
                        })
                      }
                    >
                      <Quote size={14} />
                      编辑解读
                    </button>
                  )}
                  <button onClick={() => onCite(current.source)}>
                    <FilePenLine size={14} />
                    引用到论文
                  </button>
                </>
              )}
              <button
                className="kgAsk"
                onClick={() =>
                  discuss([
                    current.id,
                    ...adjacent.filter((id) => id !== "project").slice(0, 8),
                  ])
                }
              >
                <Sparkles size={15} />
                围绕节点提问
              </button>
              {nodes.size > 1 && (
                <button data-inspector="link" onClick={() => change("link")}>
                  <Link2 size={15} />
                  关联节点
                </button>
              )}
              {current.id !== "project" && nodes.size > 2 && (
                <button data-inspector="trace" onClick={() => change("trace")}>
                  <Route size={15} />
                  查找路径
                </button>
              )}
            </div>
            <div className="kgCount">直接关联 · {adjacent.length}</div>
            {adjacent.slice(start, start + 8).map((id) => {
              const n = nodes.get(id);
              return (
                <div className="kgPair" key={id}>
                  <button className="kgRow flex" onClick={() => visit(id)}>
                    <Glyph n={n} />
                    <span className="flex">
                      {n.name}
                      <small>{kinds[n.kind][0]}</small>
                    </span>
                  </button>
                  {links.get(id).map((edge, k) => (
                    <span
                      key={edge.id || k}
                      className="kgLink"
                      title={
                        nodes.get(edge.from).name +
                        " → " +
                        edge.label +
                        " → " +
                        nodes.get(edge.to).name
                      }
                    >
                      {edge.from === current.id ? "→ " : "← "}
                      {edge.label}
                      {edge.id && (
                        <button
                          title="移除手动关联"
                          onClick={() =>
                            patch(i.id, {
                              graphLinks: saved.filter((e) => e.id !== edge.id),
                            })
                          }
                        >
                          <Link2Off size={14} />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              );
            })}
            {adjacent.length > 8 && (
              <div className="kgActions">
                <button disabled={!start} onClick={() => turn(start / 8 - 1)}>
                  上一组
                </button>
                <button
                  disabled={start + 8 >= adjacent.length}
                  onClick={() => turn(start / 8 + 1)}
                >
                  下一组
                </button>
              </div>
            )}
            {!adjacent.length && (
              <div className="kgTip">
                {current.kind === "project"
                  ? "从一个研究问题开始，关联论文、证据和实验。"
                  : "可关联论文、证据和实验。"}
              </div>
            )}
            {saved.length > 0 && <div className="kgTip kgLegend">手动关联</div>}
          </aside>
        )}
      </div>
    </div>
  );
}
