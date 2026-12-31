import React, { useRef, useState, useEffect } from "react";
import { S, ask, show, item, trashed, toast, windowPatch } from "./model";
import { blob } from "./storage";
import { original, Icon } from "./ui";
import {
  ExternalLink,
  ChevronLeft,
  RefreshCw,
  BookOpen,
  FolderOpen,
  LoaderCircle,
  RotateCw,
} from "lucide-react";
import "./insight.css";

import { CompanionReader } from "./CompanionReader";
import { projectSections, lastPage } from "./workTrail";

function OriginalReader({ paperRef, project, width }) {
  const [state, set] = useState({});
  useEffect(() => {
    let active = true;
    async function load() {
      const result = await window.desktop("paper:resolve", paperRef);
      if (!active) return;
      if (!result?.ok) throw Error(result?.error || "原库 PDF 无法读取");
      set({
        file: new Blob([result.bytes], { type: "application/pdf" }),
        title: result.paper.title,
      });
    }
    load().catch((e) => {
      if (active) set({ error: e.message });
    });
    return () => {
      active = false;
    };
  }, [paperRef.key]);
  return (
    <div className="piOriginal">
      {state.file ? (
        <CompanionReader
          project={project}
          paperRef={paperRef}
          width={width}
          file={state.file}
          title={state.title}
        />
      ) : (
        <p role="status">{state.error || "正在读取原库 PDF…"}</p>
      )}
    </div>
  );
}

export async function openInsight(pdf) {
  if (
    pdf &&
    !(await ask(
      "将这份 PDF 复制到 PaperInsight？",
      null,
      "仅复制「" +
        pdf.name +
        "」到 Nexus 内的独立文献库，原文件保留。PaperInsight 可能向 Crossref 或 arXiv 查询题名等元数据。",
    ))
  )
    return;
  show("insight", "", {
    pdfId: pdf?.id || "",
    request: Date.now(),
    projectId: "",
    paperRef: null,
  });
}

export function openProjectPaper(projectId, ref, page) {
  const origin = S.wins.find(
    (w) => w.id === "research" && w.file === projectId,
  );
  if (ref && page == null && S.cfg.rememberWork !== false)
    page = lastPage(projectId, ref.key);
  show("insight", "", {
    projectId,
    returnTab: origin?.projectTab || "papers",
    returnAnchor: origin?.graphAnchor,
    returnFocus: origin?.inquiryFocus,
    paperRef: ref ? { id: ref.id, key: ref.key, page } : null,
    pdfId: "",
    request: Date.now(),
  });
}

// PaperInsight 1.1 uses tabs, not reader URLs. Navigate its normal UI,
// matching only the validated row id. Never pick a same-title neighbour.
async function locatePaper({ id, title, page }) {
  const delay = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (fn, n = 80) => {
    while (n-- > 0) {
      const el = fn();
      if (el) return el;
      await delay(90);
    }
  };
  const nav = await until(() =>
    document.querySelector("header nav a[href*=library]"),
  );
  if (!nav) return false;
  nav.click();
  const box = await until(() =>
    document.querySelector("main input[type=search]"),
  );
  if (!box) return false;
  if (!id) return true;
  const row = () => document.querySelector('tr[data-paper-id="' + id + '"]');
  if (!(await until(row, 6))) {
    const buttons = [...document.querySelectorAll("main button")];
    buttons.find((b) => b.textContent.trim() === "清除筛选")?.click();
    buttons.find((b) => b.textContent.trim().startsWith("所有文献"))?.click();
    await delay(80);
    box.value = title;
    box.form?.requestSubmit();
  }
  const target = await until(row);
  if (!target) return false;
  target.click();
  if (Number.isSafeInteger(page) && page > 0) {
    const input = await until(() => {
      const x = document.querySelector('input[aria-label="跳转页码"]');
      return x && Number(x.max) >= page && document.querySelector("canvas")
        ? x
        : null;
    }, 115);
    if (input) {
      await delay(350);
      input.value = String(page);
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
    }
  }
  return true;
}
export function Insight({ w }) {
  const web = useRef(null),
    [state, set] = useState({ busy: true }),
    [retry, again] = useState(0),
    [ready, rendered] = useState(false),
    [source, remember] = useState("");
  const [error, fail] = useState("");
  const [serial, version] = useState(0);
  const project = item(w.projectId);
  const fromProject = project?.type === "research" && !trashed(project);
  const standalone = String(w.paperRef?.key).startsWith("original:");
  useEffect(
    () => () => {
      window.desktop?.("paper:stop").catch(() => {});
    },
    [],
  );
  useEffect(() => {
    if (standalone) return;
    if (!window.desktop) {
      set({ busy: false, error: "请使用 Nexus 桌面版启动本地 PaperInsight。" });
      return;
    }
    let cancelled = false;
    async function load() {
      const src = w.pdfId && item(w.pdfId);
      if (w.projectId) {
        const result = await window.desktop(
          w.paperRef ? "paper:resolve" : "paper:start",
          w.paperRef,
        );
        if (cancelled) return;
        if (!result?.ok) throw Error(result?.error || "无法打开文献库");
        const target = result.paper
          ? {
              id: result.paper.id,
              title: result.paper.title,
              page: w.paperRef.page,
            }
          : {};
        if (
          state.url &&
          web.current &&
          ready &&
          new URL(state.url).origin === new URL(result.url).origin
        ) {
          if (
            !(await web.current.executeJavaScript(
              "(" +
                locatePaper.toString() +
                ")(" +
                JSON.stringify(target) +
                ")",
            ))
          )
            toast("请在文献库选择论文");
          return;
        }
        fail("");
        rendered(false);
        version((n) => n + 1);
        set({ ...result, target });
        return;
      }
      if (!src && state.url && !retry) return;
      set({ busy: true, importing: !!src });
      rendered(false);
      fail("");
      const r = await window.desktop("paper:start");
      if (cancelled) return;
      if (!r?.ok) throw Error(r?.error || "无法启动本地论文服务。");
      let url = r.url;
      if (src) {
        if (src.type !== "paper" || src.format === "pptx" || trashed(src))
          throw Error("原 PDF 不可用，请重新选择文件。");
        const f = await blob(src.id);
        if (!f || f.size > 100 * 1024 * 1024)
          throw Error("请选择可用且小于 100 MB 的 PDF。");
        const bytes = await f.arrayBuffer();
        if (cancelled) return;
        const result = await window.desktop("paper:import", {
          name:
            src.name.replace(/[\\/\r\n]/g, "-").replace(/\.pdf$/i, "") + ".pdf",
          bytes,
        });
        if (cancelled) return;
        if (!result.ok) throw Error(result.error || "导入未完成。");
        url = result.url;
        remember(src.id);
        toast(
          result.reused ? "这篇论文已在文献库中" : "已加入 PaperInsight 文献库",
        );
        windowPatch("insight", { pdfId: "" });
      }
      if (!cancelled) {
        version((n) => n + 1);
        set({ ...r, url });
      }
    }
    load().catch((e) => {
      if (!cancelled) set({ error: e.message });
    });
    return () => {
      cancelled = true;
    };
  }, [w.request, retry]);
  useEffect(() => {
    const view = web.current;
    if (!view) return;
    let loaded = false;
    const ok = async () => {
      loaded = true;
      if (state.target && !view.__openedProject) {
        view.__openedProject = true;
        try {
          if (
            !(await view.executeJavaScript(
              "(" +
                locatePaper.toString() +
                ")(" +
                JSON.stringify(state.target) +
                ")",
            ))
          )
            toast("请在文献库选择论文");
        } catch {
          if (web.current === view) toast("请在文献库选择论文");
        }
      }
      if (web.current !== view) return;
      rendered(true);
      fail("");
    };
    const bad = (e) => {
      if (e.isMainFrame !== false && e.errorCode !== -3)
        fail("未能连接本机论文服务，请重试。");
    };
    view.addEventListener("dom-ready", ok);
    view.addEventListener("did-fail-load", bad);
    view.addEventListener("render-process-gone", bad);
    const resize = () => {
      const el = view.parentElement;
      const host = el?.parentElement;
      if (!host?.clientWidth) return;
      const scale = Math.min(1, Math.max(0.72, host.clientWidth / 1010));
      const layout = Math.max(920, host.clientWidth / scale);
      Object.assign(view.style, {
        width: layout + "px",
        height: 100 / scale + "%",
        transformOrigin: "top left",
        transform: "scale(" + scale + ")",
      });
      el.style.setProperty("--insight-width", layout * scale + "px");
    };
    const observer = new ResizeObserver(resize);
    observer.observe(view.parentElement.parentElement);
    resize();
    const timer = setTimeout(() => {
      if (!loaded) bad({});
    }, 24000);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
      view.removeEventListener("dom-ready", ok);
      view.removeEventListener("did-fail-load", bad);
      view.removeEventListener("render-process-gone", bad);
    };
  }, [state.url, serial]);
  const back = () => {
    if (fromProject)
      return show("research", project.id, {
        projectTab: w.returnTab || "papers",
        graphAnchor: w.returnAnchor,
        inquiryFocus: w.returnFocus,
      });
    const f = item(source);
    if (f && !trashed(f)) show("paper", source);
    else show("paper");
  };
  const err = error || state.error;
  return (
    <div className="insightRoot">
      <div className="insightBar">
        <button
          title={fromProject ? "返回科研项目" : "返回论文阅读"}
          onClick={back}
        >
          <ChevronLeft />
          <span>
            {fromProject
              ? projectSections[w.returnTab] || "科研项目"
              : "论文阅读"}
          </span>
        </button>
        <b>PaperInsight</b>
        <small
          title={
            standalone
              ? "从独立版当前库直接读取"
              : state.libraryPath || "存放在 Nexus 本机数据目录"
          }
        >
          {standalone ? "原库 PDF" : "独立文献库"}
        </small>
        <div className="flex" />
        {(standalone || state.url) && (
          <button
            onClick={() => {
              if (standalone) again((n) => n + 1);
              else if (web.current) {
                web.current.reload();
              }
            }}
            title="刷新 PaperInsight"
          >
            <RefreshCw />
          </button>
        )}
        <button
          title="在独立程序打开原文献库"
          onClick={() => original("paper")}
        >
          <ExternalLink />
          <span>独立版</span>
        </button>
      </div>
      {standalone && (
        <OriginalReader
          key={w.request + ":" + retry}
          paperRef={w.paperRef}
          width={w.w}
          project={fromProject ? project : null}
        />
      )}
      <div className="insightViewport" hidden={standalone}>
        <div className="insightHost">
          {state.url && !err && (
            <webview
              ref={web}
              key={serial}
              src={state.url}
              partition="persist:nexus-paper"
            />
          )}
          {(err || !ready) && (
            <div className="insightState">
              <Icon id="insight" size={64} />
              <h2>
                {err
                  ? "暂时无法打开 PaperInsight"
                  : state.importing
                    ? "正在导入论文"
                    : "正在打开 PaperInsight"}
              </h2>
              <p>{err || "使用 Nexus 内的独立文献库，保留原应用的数据。"}</p>
              {err ? (
                <div>
                  <button onClick={() => again((n) => n + 1)}>
                    <RotateCw />
                    重试
                  </button>
                  <button onClick={() => show("settings", "", { page: 2 })}>
                    <FolderOpen />
                    关联桌面应用
                  </button>
                  <button onClick={back}>
                    <BookOpen />
                    {fromProject ? "返回课题" : "普通阅读"}
                  </button>
                </div>
              ) : (
                <LoaderCircle className="courseSpin" />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
