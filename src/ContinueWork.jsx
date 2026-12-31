import { ArrowUpRight, History } from "lucide-react";
import {
  S,
  currentProject,
  item,
  trashed,
  names,
  resumeFile,
  overlay,
} from "./model";
import { FIcon } from "./ui";
import { Rim, gleam } from "./glass";
import { projectSections, lastPage } from "./workTrail";
import { clock } from "./videoLinks";
import "./continueWork.css";

function subtitle(file, record) {
  if (file.type === "research")
    return "科研项目 · " + (projectSections[record.tab] || "项目概览");
  if (file.type === "paper")
    return (
      (file.format === "pptx" ? "课件" : "PDF") +
      " · 第 " +
      (file.page || 1) +
      " 页"
    );
  if (file.type === "lecture")
    return [
      "B 站",
      file.part > 1 ? "P" + file.part : "",
      clock(file.position || 0),
      file.duration ? clock(file.duration) : "",
    ]
      .filter(Boolean)
      .join(" · ");
  if (file.type === "notebook")
    return [
      currentProject(file.id, record.project)?.name || "Python",
      file.cells.length + " 个单元",
    ].join(" · ");
  const parent = item(file.parent);
  return [names[file.type], parent?.name].filter(Boolean).join(" · ");
}
function visibleEntries() {
  const entries = [];
  const used = new Set();
  for (const r of S.trail) {
    const f = item(r.id);
    if (!f || f.type !== r.kind || trashed(f)) continue;
    // Treat a resumed lecture, note and exercise as one desk, even when
    // the editor was the last pane to receive focus.
    const note =
      f.type === "notes" ? f : f.type === "notebook" ? item(f.sourceId) : null;
    const video = item(note?.lectureId);
    const linked =
      !r.project &&
      video?.type === "lecture" &&
      video.sourceId === note.id &&
      !trashed(video) &&
      S.trail.some((o) => o.id === video.id);
    const file = linked ? video : f;
    if (used.has(file.id)) continue;
    used.add(file.id);
    const paper = r.paper && file.papers?.find((p) => p.key === r.paper);
    entries.push(
      paper
        ? {
            file: { ...file, type: "insight", name: paper.title },
            meta:
              "原库 · 第 " +
              (lastPage(file.id, paper.key) || 1) +
              " 页 · " +
              file.name,
          }
        : { file, meta: subtitle(file, r) },
    );
    if (entries.length === 3) break;
  }
  return entries;
}
export function ContinueWork() {
  if (!S.cfg.rememberWork || !S.cfg.continueWidget) return null;
  const entries = visibleEntries();
  if (!entries.length) return null;
  return (
    <section
      className="resumeTray glass"
      aria-label="继续工作"
      onPointerMove={gleam}
    >
      <Rim />
      <div className="resumeTitle">
        <History size={15} />
        <strong>继续工作</strong>
        <button title="查看最近打开" onClick={() => overlay("search")}>
          最近打开 <ArrowUpRight size={13} />
        </button>
      </div>
      {entries.map(({ file, meta }) => (
        <button
          key={file.id}
          className="resumeEntry"
          onClick={() => resumeFile(file.id)}
          title={file.name + " · " + meta}
        >
          <FIcon i={file} size={34} />
          <span className="flex">
            <b className="ell">{file.name}</b>
            <small className="ell">{meta}</small>
          </span>
          <ArrowUpRight size={16} />
        </button>
      ))}
    </section>
  );
}
