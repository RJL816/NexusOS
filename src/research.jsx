import { useState } from "react";
import { Evidence, Reproduce, sourceName } from "./ResearchTools";
import Papa from "papaparse";
import {
  S,
  create,
  openFile,
  add,
  patch,
  item,
  live,
  uid,
  toast,
  day,
  ask,
  task,
} from "./model";
import { B, Icon, Empty, SelectDoc, Actions, toBoard, original } from "./ui";
import { pick, saveAs } from "./storage";
const fmt = (x) =>
  Math.abs(x) > 0 && Math.abs(x) < 0.001
    ? Number(x.toPrecision(6)).toExponential()
    : Number(x.toFixed(4)).toString();
export function summary(runs, base, low) {
  const groups = Map.groupBy(runs, (r) => r.name);
  const rows = Array.from(groups, ([name, group]) => {
    const mean = group.reduce((a, r) => a + r.value, 0) / group.length;
    const sd =
      group.length > 1
        ? Math.sqrt(
            group.reduce((a, r) => a + (r.value - mean) ** 2, 0) /
              (group.length - 1),
          )
        : null;
    return {
      name,
      n: group.length,
      mean,
      sd,
      stats: fmt(mean) + (sd === null ? "" : " ± " + fmt(sd)),
    };
  });
  const baseline = rows.find((r) => r.name === base) || rows[0];
  return rows
    .map((r) => {
      const d = r.mean - baseline.mean;
      return {
        ...r,
        delta: d,
        deltaText: r === baseline ? "基线" : (d > 0 ? "+" : "") + fmt(d),
        better: d * (low ? -1 : 1) > 0,
      };
    })
    .sort((a, b) => (a.mean - b.mean) * (low ? 1 : -1));
}
export function Research({ w, i }) {
  return (
    <div className="col full">
      <div className="bar">
        <SelectDoc w={w} />
        <div className="flex" />
        {window.desktop && (
          <B
            n="ExternalLink"
            t="打开原 Research OS"
            fn={() => original("research")}
          />
        )}
        {i && <Actions i={i} />}
      </div>
      {i ? (
        <Study key={i.id} i={i} />
      ) : (
        <Empty
          id="research"
          action={
            <B c="primary" fn={() => create("research")}>
              新建课题
            </B>
          }
        >
          比较多次实验结果
        </Empty>
      )}
    </div>
  );
}
function Study({ i }) {
  const [tab, set] = useState(0),
    [name, n] = useState(""),
    [value, v] = useState(""),
    [batch, importing] = useState(null);
  const {
    runs = [],
    refs = [],
    low = false,
    metric = "Accuracy",
    text = "",
    conclusion = "",
  } = i;
  const base = runs.find((r) => r.name === i.base)?.name || runs[0]?.name;
  const rows = summary(runs, base, low),
    range = Math.max(...rows.map((r) => Math.abs(r.mean)), Number.MIN_VALUE);
  const change = (v) => patch(i.id, v);
  const report = [
    "# " + i.name,
    text,
    "## " + metric + "（" + (low ? "越低越好" : "越高越好") + "）",
    "基线为 " +
      (base || "未指定") +
      "。差值为各方法均值减去基线均值，单位与原指标相同。",
    "| 方法 | 次数 | 均值 ± 样本标准差 | 差值 |\n|---|---:|---:|---:|\n" +
      rows
        .map(
          (r) =>
            "| " +
            r.name.replaceAll("|", "\\|") +
            " | " +
            r.n +
            " | " +
            r.stats +
            " | " +
            r.deltaText +
            " |",
        )
        .join("\n"),
    "单次实验仅显示原值。描述性差异不能说明统计显著性。",
    "## 结论与下一步",
    conclusion || "待填写",
    ...(i.evidence?.length
      ? [
          "## 文献证据",
          ...i.evidence.map((r) =>
            [
              "### " + sourceName(r) + " · 第 " + r.page + " 页",
              r.quote && "> " + r.quote.replaceAll("\n", "\n> "),
              r.note && "解读　" + r.note,
            ]
              .filter(Boolean)
              .join("\n\n"),
          ),
        ]
      : []),
    "## 关联资料",
    refs.map((id) => "- " + (item(id)?.name || "已删除")).join("\n"),
  ].join("\n\n");
  async function loadCSV([file]) {
    const csv = Papa.parse(await file.text(), {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: (s) => s.trim(),
    });
    const fields = csv.meta.fields;
    if (fields.length < 2 || !csv.data.length || csv.errors.length)
      return toast("需要带表头、至少两列且行宽一致的 CSV");
    importing({ fields, data: csv.data, k: fields[0], m: fields[1] });
  }
  async function applyCSV() {
    const { k, m, data } = batch;
    const next = data.map((r) => ({
      name: r[k].trim(),
      value: r[m].trim() === "" ? NaN : Number(r[m]),
      date: day(),
      id: uid(),
    }));
    const bad = next.findIndex((r) => !r.name || !Number.isFinite(r.value));
    if (k === m || bad >= 0)
      return toast(
        k === m
          ? "请选择不同的两列"
          : "第 " + (bad + 1) + " 条数据缺少方法或有效数值",
      );
    if (
      runs.length &&
      metric !== m &&
      !(await ask(
        "替换原实验数据？",
        null,
        "指标列不同，将替换该课题的全部实验记录。也可取消并新建课题。",
      ))
    )
      return;
    const all = metric === m ? [...runs, ...next] : next;
    change({ runs: all, metric: m, base: metric === m ? base : next[0].name });
    importing(null);
    set(0);
    toast("已导入 " + next.length + " 条实验记录");
  }
  return (
    <div className="flex split study">
      <div className="flex scroll pad">
        <div className="line researchTabs">
          <div className="labSegments">
            {["结果对比", "原始数据", "研究笔记", "文献证据"].map((t, k) => (
              <B key={k} c={tab === k ? "sel" : ""} fn={() => set(k)}>
                {t}
              </B>
            ))}
          </div>
          <div className="flex" />
          <B n="Upload" fn={() => pick(loadCSV, ".csv", false)}>
            导入 CSV
          </B>
        </div>
        {batch && (
          <div className="pref">
            <p>
              共 {batch.data.length} 条，相同指标追加，不同指标需确认后替换。
            </p>
            <div className="line">
              {["k", "m"].map((f, k) => (
                <label key={f}>
                  {k ? "指标" : "方法"}{" "}
                  <select
                    value={batch[f]}
                    onChange={(e) =>
                      importing({ ...batch, [f]: e.target.value })
                    }
                  >
                    {batch.fields.map((name) => (
                      <option key={name}>{name}</option>
                    ))}
                  </select>
                </label>
              ))}
              <B c="primary" fn={applyCSV}>
                导入
              </B>
              <B fn={() => importing(null)}>取消</B>
            </div>
          </div>
        )}
        <h2>{i.name}</h2>
        {tab === 3 ? (
          <Evidence project={i} />
        ) : tab !== 2 ? (
          <>
            <form
              className="line"
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim() && value.trim())
                  change({
                    runs: [
                      ...runs,
                      {
                        id: uid(),
                        name: name.trim(),
                        value: +value,
                        date: day(),
                      },
                    ],
                  });
                v("");
              }}
            >
              <input
                className="flex"
                required
                value={name}
                list="methods"
                placeholder="方法名，如 Baseline"
                onChange={(e) => n(e.target.value)}
              />
              <datalist id="methods">
                {rows.map((r) => (
                  <option key={r.name}>{r.name}</option>
                ))}
              </datalist>
              <input
                className="flex"
                required
                type="number"
                step="any"
                value={value}
                placeholder={metric}
                onChange={(e) => v(e.target.value)}
              />
              <button className="btn primary">添加记录</button>
            </form>
            {!rows.length ? (
              <p className="hint">
                输入一条数据，或导入 CSV。每行代表一次实验，同名方法自动合并。
              </p>
            ) : tab === 0 ? (
              <>
                <table>
                  <thead>
                    <tr>
                      <th>方法</th>
                      <th>次数</th>
                      <th>均值 ± 标准差</th>
                      <th>与基线差值</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.name}>
                        <td>
                          <b>{r.name}</b>
                          <div className="meter">
                            <div
                              style={{
                                width: (Math.abs(r.mean) / range) * 100 + "%",
                              }}
                            />
                          </div>
                        </td>
                        <td>{r.n}</td>
                        <td>{r.stats}</td>
                        <td
                          className={
                            r.better ? "positive" : r.delta ? "negative" : ""
                          }
                        >
                          {r.deltaText}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <small>
                  按均值排序，条长为均值绝对值。重复实验使用样本标准差，单次仅显示原值。
                </small>
                <Reproduce
                  project={i}
                  base={base}
                  low={low}
                  metric={metric}
                  report={report}
                />
              </>
            ) : (
              <>
                <table>
                  <thead>
                    <tr>
                      <th>方法</th>
                      <th>{metric}</th>
                      <th>记录日期</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((r) => (
                      <tr key={r.id}>
                        <td>{r.name}</td>
                        <td>{r.value}</td>
                        <td>{r.date}</td>
                        <td>
                          <B
                            n="X"
                            t="删除记录"
                            fn={() =>
                              change({ runs: runs.filter((a) => a !== r) })
                            }
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <B
                  n="Download"
                  fn={() =>
                    saveAs(
                      "\ufeff" +
                        Papa.unparse(
                          [
                            ["method", metric],
                            ...runs.map((r) => [r.name, r.value]),
                          ],
                          { escapeFormulae: true },
                        ),
                      i.name + ".csv",
                    )
                  }
                >
                  导出 CSV
                </B>
              </>
            )}
          </>
        ) : (
          <>
            <h4>问题与实验设计</h4>
            <textarea
              value={text}
              onChange={(e) => change({ text: e.target.value })}
              placeholder="数据集、参数、评价协议…"
            />
            <h4>结论与下一步</h4>
            <textarea
              value={conclusion}
              onChange={(e) => change({ conclusion: e.target.value })}
              placeholder="什么假设得到了支持？还有哪些替代解释？"
            />
            <B
              n="CalendarPlus"
              fn={async () => {
                const t = await ask(
                  "添加到今日待办",
                  conclusion.split("\n").at(-1) || "复核 " + i.name,
                );
                if (t) {
                  task(t);
                  toast("已添加到今日待办");
                }
              }}
            >
              加入待办
            </B>
          </>
        )}
      </div>
      <aside className="side">
        <h5>对比设置</h5>
        <label>
          评价指标
          <input
            value={metric}
            onChange={(e) => change({ metric: e.target.value })}
          />
        </label>
        <select
          value={low ? "min" : "max"}
          onChange={(e) => change({ low: e.target.value === "min" })}
        >
          <option value="max">越高越好 ↑</option>
          <option value="min">越低越好 ↓</option>
        </select>
        <label>
          基线方法
          <select
            value={base || ""}
            onChange={(e) => change({ base: e.target.value })}
          >
            {rows.map((r) => (
              <option key={r.name}>{r.name}</option>
            ))}
          </select>
        </label>
        <h5>关联资料</h5>
        <select
          value=""
          onChange={(e) => change({ refs: [...refs, e.target.value] })}
        >
          <option disabled value="">
            添加引用…
          </option>
          {live()
            .filter(
              (f) => f !== i && f.type !== "folder" && !refs.includes(f.id),
            )
            .map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
        </select>
        {refs.map((id) => (
          <div key={id} className="line">
            <button className="flex ell" onClick={() => openFile(id)}>
              {item(id)?.name || "已删除"}
            </button>
            <B
              n="X"
              t="取消关联"
              fn={() => change({ refs: refs.filter((a) => a !== id) })}
            />
          </div>
        ))}
        <div className="flex" />
        <B n="Shapes" fn={() => toBoard(i, report)}>
          发送到画布
        </B>
        <B
          c="primary"
          n="FileText"
          fn={() =>
            openFile(
              add("notes", i.name + " · 实验报告", i.parent, { text: report }),
            )
          }
        >
          生成实验报告
        </B>
      </aside>
    </div>
  );
}
