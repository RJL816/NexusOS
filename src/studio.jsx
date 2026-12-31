import { useState, useRef, useEffect } from "react";
import { S, uid, item, create, patch, toast, list, show } from "./model";
import { B, Empty, SelectDoc, Actions } from "./ui";
import { generate } from "./work";
import { summary } from "./runSummary";
const escape = (t) =>
  t.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const templates = ["点击计数", "番茄计时", "待办清单", "实验对比图"];
function matchTemplate(prompt) {
  if (/柱状|条形|实验|图表/.test(prompt)) return 3;
  if (/计时|番茄|倒计时/.test(prompt)) return 1;
  if (/任务|待办|清单/.test(prompt)) return 2;
  if (/计数|点击/.test(prompt)) return 0;
  return -1;
}
function chart(study) {
  const rows = summary(study.runs, study.base, study.low);
  const max = Math.max(...rows.map((r) => Math.abs(r.mean)), Number.MIN_VALUE);
  const bars = rows
    .map(
      (r, k) =>
        "<details " +
        (k === 0 ? "open" : "") +
        "><summary><span>" +
        escape(r.name) +
        "</span><b>" +
        escape(r.stats.split(" ± ")[0]) +
        '</b></summary><i style="width:' +
        (Math.abs(r.mean) / max) * 100 +
        '%"></i><p>' +
        r.n +
        " 次运行　" +
        escape(r.stats) +
        "　" +
        escape(r.deltaText) +
        "</p></details>",
    )
    .join("\n");
  return (
    '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>' +
    escape(study.name) +
    "</title>\n<style>\n*{box-sizing:border-box}body{font:14px system-ui;margin:0;background:#f3f6fa;color:#1f293b;padding:clamp(12px,6vw,40px)}main{max-width:640px;margin:auto;padding:24px;border-radius:22px;background:#fff;box-shadow:0 6px 22px #3048620c}h1{font-size:clamp(18px,4.3vw,25px)}details{padding:12px 0;border-top:1px solid #edf0f5}summary{display:flex;justify-content:space-between;gap:8px;cursor:pointer}i{display:block;margin-top:9px;height:8px;border-radius:6px;background:#8faed9}details:first-of-type i{background:#147ce5}p,small{font-size:12px;color:#5a708c}p{margin-bottom:0}\n</style>\n<main><small>" +
    escape(study.metric || "Accuracy") +
    (study.low ? " ↓" : " ↑") +
    "　·　" +
    study.runs.length +
    " 次运行</small><h1>" +
    escape(study.name) +
    "</h1>" +
    bars +
    "<p>点击方法查看详情。条长表示均值绝对值。</p></main></html>"
  );
}
function template(prompt, mode) {
  const title = escape(prompt.slice(0, 40) || "Hello, Nexus");
  return (
    '<!doctype html>\n<html lang="zh-CN"><meta charset="utf-8">\n<title>' +
    title +
    "</title>\n<style>\n*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#e0ece9;color:#164439;font:16px system-ui}\nmain{width:min(90vw,460px);padding:clamp(14px,6vw,32px);background:white;border-radius:24px;box-shadow:0 10px 50px #2567571a}\nh1{font-size:clamp(20px,5vw,30px);font-weight:500;letter-spacing:-1px;overflow-wrap:anywhere}\nbutton,input{font:inherit;border:0;padding:10px 16px;border-radius:10px;background:#eff6f3;max-width:90%}button{cursor:pointer;color:white;background:#057258}li{cursor:pointer;padding:6px}\n</style>\n<main><small>NEXUS　/　STUDIO</small><h1>" +
    title +
    "</h1>\n" +
    [
      '<p id="count">0</p><button onclick="count.textContent++">点击计数</button>',
      '<h2 id="clock">25:00</h2><button onclick="run(this)">开始</button>\n<script>\nlet left=1500, timer\nfunction run(btn){\n if(timer){clearInterval(timer);timer=null;btn.textContent="继续";return}\n btn.textContent="暂停"\n timer=setInterval(()=>{left--;clock.textContent=Math.floor(left/60)+":"+String(left%60).padStart(2,"0");if(!left){clearInterval(timer);timer=null;left=1500;btn.textContent="重新开始"}},1000)\n}\n</script>',
      '<form><input required placeholder="新任务"> <button>添加</button></form>\n<ul></ul>\n<script>\ndocument.querySelector("form").onsubmit=e=>{\n e.preventDefault()\n let input=e.target.elements[0],li=document.createElement("li")\n li.textContent=input.value\n li.onclick=()=>li.remove()\n document.querySelector("ul").append(li)\n input.value=""\n}\n</script>',
    ][mode] +
    "\n</main></html>"
  );
}
const policy =
  "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; form-action 'none'; base-uri 'none'\">";
function audit(code) {
  const d = new DOMParser().parseFromString(code, "text/html");
  return [
    [!!d.title, "页面标题"],
    [!!d.body.textContent.trim(), "正文"],
    [!d.querySelector("script[src],link[rel=stylesheet]"), "无外部脚本和样式"],
    [!d.querySelector("img:not([alt])"), "图片替代文本"],
    [
      new Set([...d.querySelectorAll("[id]")].map((n) => n.id)).size ===
        d.querySelectorAll("[id]").length,
      "元素 ID 唯一",
    ],
  ];
}
export function Studio({ w, i }) {
  return (
    <div className="col full">
      <div className="bar">
        <SelectDoc w={w} />
        <div className="flex" />
        {i && <Actions i={i} />}
      </div>
      {i ? (
        <Editor key={i.id} i={i} />
      ) : (
        <Empty
          id="studio"
          action={
            <B c="primary" fn={() => create("studio")}>
              创建网页项目
            </B>
          }
        >
          从一个需求生成网页
        </Empty>
      )}
    </div>
  );
}
function Editor({ i }) {
  const [prompt, set] = useState(""),
    [mode, choose] = useState(-1),
    [project, select] = useState(""),
    [pane, toggle] = useState("source"),
    [busy, wait] = useState(false),
    [preview, run] = useState(null),
    [status, report] = useState(""),
    ref = useRef(),
    code = i.code || "";
  const studies = list("research").filter((s) => s.runs?.length);
  const data = studies.find((s) => s.id === project) || studies[0];
  const selected = mode < 0 ? matchTemplate(prompt) : mode;
  const offline = !S.cfg.embed;
  function version(next) {
    const old = item(i.id);
    patch(i.id, {
      code: next,
      history: old.code
        ? [
            { code: old.code, date: new Date().toLocaleString() },
            ...(old.history || []),
          ].slice(0, 12)
        : old.history || [],
    });
  }
  async function build() {
    wait(true);
    try {
      let next;
      if (S.cfg.embed)
        next = (
          await generate([
            {
              role: "system",
              content:
                "只返回完整可运行的单个 HTML 文件，包含内联 CSS、JavaScript。禁止外部资源和依赖。",
            },
            {
              role: "user",
              content:
                prompt +
                (code ? "\n修改此网页：\n" + code.slice(0, 20000) : ""),
            },
          ])
        )
          .replace(/^.*?\x60\x60\x60(?:html)?\s*/s, "")
          .replace(/\x60\x60\x60\s*$/, "");
      else if (selected === 3 && data) next = chart(data);
      else if (selected < 0 || selected === 3)
        return toast("请选择可用模板，或在设置中启用 AI 模型");
      else next = template(prompt || templates[selected], selected);
      if (!next.trim()) throw Error("未生成代码");
      const current = item(i.id);
      if (!current || current.deleted) return;
      if ((current.code || "") !== code) {
        patch(i.id, {
          history: [
            { code: next, date: "生成结果 " + new Date().toLocaleString() },
            ...(current.history || []),
          ].slice(0, 12),
        });
        toast("已保留手工编辑，生成结果可在历史版本中查看");
        return;
      }
      version(next);
      if (i.name === "未命名网页项目")
        patch(i.id, {
          name:
            offline && selected === 3
              ? data.name + " · 对比图"
              : prompt.slice(0, 20) || templates[selected] || i.name,
        });
      run(null);
      toggle("source");
      report("请检查源码后点击运行");
    } catch (e) {
      toast("生成失败 · " + e.message);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    function recv(e) {
      if (e.source === ref.current?.contentWindow && e.data?.id === preview?.id)
        report(String(e.data.msg).slice(0, 130));
    }
    window.addEventListener("message", recv);
    return () => window.removeEventListener("message", recv);
  }, [preview]);
  function launch() {
    let id = uid();
    toggle("preview");
    report("运行中");
    run({
      id,
      code,
      src:
        policy +
        '<script>function nexusReport(msg){parent.postMessage({id:"' +
        id +
        '",msg},"*")}let bad=false;window.addEventListener("error",e=>{bad=true;nexusReport("运行错误 · "+e.message)});window.addEventListener("load",()=>{if(!bad)nexusReport(document.body.childElementCount?"页面已加载":"页面为空")})</script>' +
        code,
    });
  }
  return (
    <>
      <div className="bar studioPrompt">
        {offline && (
          <select
            aria-label="本地模板"
            value={mode}
            onChange={(e) => choose(+e.target.value)}
          >
            <option value={-1}>
              {selected < 0 ? "选择模板" : "匹配 · " + templates[selected]}
            </option>
            {templates.map((t, k) => (
              <option value={k} key={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        <input
          className="flex"
          placeholder={
            S.cfg.embed ? "描述你想生成或修改的网页…" : "输入标题或模板关键词"
          }
          value={prompt}
          onChange={(e) => set(e.target.value)}
        />
        <B
          n="Sparkles"
          c="primary"
          disabled={
            busy || (offline && (selected < 0 || (selected === 3 && !data)))
          }
          fn={build}
        >
          {busy ? "生成中…" : S.cfg.embed ? "生成代码" : "使用模板"}
        </B>
        <B n="Play" disabled={!code} fn={launch}>
          运行
        </B>
        <B
          n="Square"
          t="停止"
          fn={() => {
            run(null);
            toggle("source");
            report("");
          }}
        />
      </div>
      {offline && selected === 3 && (
        <div className="line studioHint">
          {data ? (
            <>
              <span>实验数据</span>
              <select
                aria-label="实验来源"
                className="flex"
                value={data.id}
                onChange={(e) => select(e.target.value)}
              >
                {studies.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <B fn={() => show("research")}>前往实验对比添加数据</B>
          )}
        </div>
      )}
      {offline && selected < 0 && prompt.trim() && (
        <div className="line studioHint">
          <span className="flex">未匹配到本地模板，请手动选择或连接模型。</span>
          <B fn={() => show("settings", "", { page: 1 })}>配置模型</B>
        </div>
      )}
      <div className="studioSwitch">
        <B c={pane === "source" ? "sel" : ""} fn={() => toggle("source")}>
          代码
        </B>
        <B
          c={pane === "preview" ? "sel" : ""}
          disabled={!preview}
          fn={() => toggle("preview")}
        >
          预览
        </B>
      </div>
      <div className={"split flex studioBody " + pane}>
        <div className="col code flex">
          <div className="bar">
            index.html
            <div className="flex" />
            <B
              n="Save"
              t="保存版本"
              fn={() => {
                version(code);
                toast("已保存版本");
              }}
            />
            <select
              value=""
              onChange={(e) => version(i.history[+e.target.value].code)}
            >
              <option disabled value="">
                历史版本
              </option>
              {i.history?.map((h, k) => (
                <option key={k} value={k}>
                  {h.date}
                </option>
              ))}
            </select>
          </div>
          <textarea
            spellCheck={false}
            value={code}
            className="flex"
            placeholder="输入 HTML、CSS 和 JavaScript…"
            onChange={(e) => patch(i.id, { code: e.target.value })}
          />
        </div>
        <div className="col flex studioPreview">
          {preview ? (
            <iframe
              key={preview.id}
              ref={ref}
              title="预览"
              sandbox="allow-scripts allow-forms"
              className="flex"
              srcDoc={preview.src}
            />
          ) : (
            <Empty id="studio">运行后在此预览</Empty>
          )}
          {preview && (
            <div className="tests">
              {audit(preview.code).map(([ok, t]) => (
                <small key={t} style={{ color: ok ? "#138f7a" : "#ec6645" }}>
                  {ok ? "✓" : "×"} {t}　
                </small>
              ))}
            </div>
          )}
        </div>
      </div>
      <small className="foot">
        {status || "单文件网页 · 可在设置中启用模型生成"}　
        {preview && preview.code !== code ? "源码已更改，请重新运行" : ""}
      </small>
    </>
  );
}
