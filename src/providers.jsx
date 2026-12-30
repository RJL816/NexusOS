import { useState, useEffect, useRef } from "react";
import { LockKeyhole, KeyRound } from "lucide-react";
import { S, show, config, ask, toast } from "./model";
import { generate, presets, address, modelKey } from "./provider";
import { I, B } from "./ui";
import "./vault.css";

function canonical(value) {
  try {
    return address(value);
  } catch {
    return "";
  }
}
const presetFor = (url) =>
  presets.find((p) => p.base && canonical(p.base) === url) || presets.at(-1);

// Keep only non-secret settings in the workspace. Reconstruct each entry from
// known fields so an imported profile cannot override request or key options.
function profiles(cfg) {
  const all = new Map();
  if (Array.isArray(cfg.modelProfiles)) {
    for (const p of cfg.modelProfiles) {
      const url = canonical(p?.endpoint);
      if (url && typeof p.model === "string")
        all.set(url, {
          endpoint: p.endpoint,
          model: p.model,
          streaming: p.streaming !== false,
        });
    }
  }
  const url = canonical(cfg.endpoint);
  if (url) {
    all.delete(url);
    all.set(url, {
      endpoint: cfg.endpoint,
      model: cfg.model,
      streaming: cfg.streaming !== false,
    });
  }
  return all;
}

function Credential({ url, local, reset, ready }) {
  const [state, setState] = useState({ mode: "loading" });
  const [remember, rememberOnDevice] = useState(true);
  const [editing, setEditing] = useState(false);
  const input = useRef(null);
  const job = useRef({ seq: 0 });
  const { mode, secure, error } = state;
  const hasKey = ["saved", "session", "locked"].includes(mode);

  function apply(action, options) {
    const work = job.current;
    const sequence = ++work.seq;
    work.pending = modelKey(url, action, options).then((result) => {
      if (sequence !== work.seq) return false;
      if (!input.current) {
        if (result.error && action !== "status") toast(result.error);
        return false;
      }
      if (result.mode) {
        setState(result);
        // Clearing a draft must not opt a session-only user back into saving.
        if (
          action !== "status" ||
          mode === "loading" ||
          result.mode !== "empty"
        )
          rememberOnDevice(result.secure && result.mode !== "session");
      } else setState((s) => ({ ...s, error: result.error }));
      setEditing(false);
      if (!result.error && document.activeElement !== input.current)
        input.current.value = "";
      return !result.error;
    });
    return work.pending;
  }

  function flush() {
    const work = job.current;
    clearTimeout(work.timer);
    const save = work.save;
    work.save = null;
    return save ? save() : work.pending;
  }

  useEffect(() => {
    if (!url) return;
    ready.current = flush;
    apply("status");
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      ready.current = null;
      flush();
    };
  }, [url]);

  function edit(e) {
    reset();
    const work = job.current,
      key = e.currentTarget.value;
    ++work.seq;
    setEditing(!!key);
    clearTimeout(work.timer);
    // Blurring, changing provider or closing settings also commits immediately.
    work.save = key ? () => apply("save", { key, remember }) : null;
    if (key) work.timer = setTimeout(flush, 650);
    else apply("status");
  }

  async function scope(next) {
    reset();
    if (editing) await flush();
    if (input.current?.value) {
      await apply("save", { key: input.current.value, remember: next });
    } else if (!hasKey && !editing) {
      rememberOnDevice(next);
    } else await apply("scope", { remember: next });
  }

  async function forget() {
    if (
      !(await ask(
        "忘记此接口的密钥？",
        null,
        "下次连接时需要重新填写 API Key。",
      ))
    )
      return;
    reset();
    if (await apply("forget")) config({ embed: false });
  }

  function message() {
    if (!url) return "请先填写有效地址";
    if (editing) return "等待保存…";
    if (error) return error;
    if (mode === "loading") return "正在读取…";
    if (mode === "saved") return "已加密保存";
    if (mode === "session") return "仅本次运行有效";
    if (!secure)
      return window.desktop
        ? "系统加密不可用，仅本次有效"
        : "浏览器预览仅本次有效";
    return remember ? "自动保存到此设备" : "退出后自动清除";
  }
  return (
    <>
      <label>
        API Key
        <input
          ref={input}
          aria-label="API Key"
          type="password"
          autoComplete="off"
          spellCheck={false}
          disabled={!url || mode === "loading"}
          placeholder={
            hasKey
              ? "输入新密钥以替换"
              : local
                ? "本地服务可留空"
                : "粘贴 API Key"
          }
          onChange={edit}
          onBlur={async (e) => {
            const field = e.currentTarget;
            if ((await flush()) && document.activeElement !== field)
              field.value = "";
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
        />
      </label>
      <div className="vault">
        <div className="vaultScope" role="group" aria-label="密钥保存方式">
          <button
            disabled={!secure || mode === "locked"}
            aria-pressed={!!secure && remember}
            onClick={() => scope(true)}
          >
            本机加密
          </button>
          <button
            disabled={!secure || mode === "locked"}
            aria-pressed={!!url && mode !== "loading" && !remember}
            title="从磁盘移除，退出后清除"
            onClick={() => scope(false)}
          >
            仅本次
          </button>
        </div>
        <span role="status" className={"vaultState" + (error ? " failed" : "")}>
          {secure && remember ? (
            <LockKeyhole size={13} />
          ) : (
            <KeyRound size={13} />
          )}
          {message()}
        </span>
        {hasKey && (
          <button
            className="vaultForget"
            disabled={editing}
            aria-label="忘记密钥"
            onClick={forget}
          >
            <I n="Trash2" size={13} />
            忘记
          </button>
        )}
      </div>
    </>
  );
}

export function ProviderSettings() {
  const c = S.cfg,
    url = canonical(c.endpoint),
    provider = presetFor(url);
  const [status, report] = useState(null),
    run = useRef(null),
    ready = useRef(null);
  const [typed, write] = useState(c.endpoint);
  const [custom, setCustom] = useState(provider.id === "custom");
  const selected = custom ? presets.at(-1) : provider;
  const known = profiles(c);
  const recent = [...known.values()]
    .reverse()
    .filter((p) => presetFor(canonical(p.endpoint)).id === "custom");
  const prior = useRef(null);
  function reset() {
    run.current?.abort();
    run.current = null;
    report(null);
  }
  useEffect(() => () => run.current?.abort(), []);
  function choose(p, entry) {
    if (p === selected && !entry) return;
    reset();
    setCustom(p.id === "custom");
    const next =
      entry ?? (p.id === "custom" ? recent[0] : known.get(canonical(p.base)));
    const endpoint = next?.endpoint ?? p.base;
    write(endpoint);
    config({
      endpoint,
      model: next?.model ?? p.models[0] ?? "",
      streaming: next?.streaming ?? true,
      embed: false,
      modelProfiles: [...known.values()],
    });
  }
  async function probe() {
    if (run.current) return reset();
    const ctrl = new AbortController();
    run.current = ctrl;
    report({ message: "正在测试…", state: "loading" });
    const now = performance.now();
    try {
      if (ready.current && !(await ready.current()))
        throw Error("请先检查密钥保存状态");
      await generate([{ role: "user", content: "只回答 OK" }], {
        signal: ctrl.signal,
        onText: () => {},
      });
      if (!ctrl.signal.aborted)
        report({
          message: "连接成功 · " + Math.round(performance.now() - now) + " ms",
          state: "ok",
        });
    } catch (e) {
      if (!ctrl.signal.aborted) report({ message: e.message, state: "error" });
    } finally {
      if (run.current === ctrl) run.current = null;
    }
  }
  return (
    <>
      <h2>AI 模型</h2>
      <div className="modelPane">
        <div className="services">
          {presets.map((p) => (
            <button
              key={p.id}
              aria-pressed={selected === p}
              onClick={() => choose(p)}
            >
              {p.name}
            </button>
          ))}
        </div>
        <div className="providerFields">
          <div className="vaultAddress">
            <label>
              API 地址
              <input
                aria-label="API 地址"
                placeholder="https://example.com/v1"
                value={typed}
                autoComplete="off"
                spellCheck={false}
                onFocus={() => {
                  prior.current = [...known.values()];
                }}
                onChange={(e) => {
                  reset();
                  const raw = e.target.value;
                  write(raw);
                  let valid = "";
                  if (raw) {
                    try {
                      address(raw);
                      valid = raw.trim();
                    } catch (e) {
                      report({ message: e.message, state: "error" });
                    }
                  }
                  const restored = known.get(canonical(valid));
                  config({
                    endpoint: valid,
                    embed: false,
                    modelProfiles: prior.current || [...known.values()],
                    ...(restored
                      ? { model: restored.model, streaming: restored.streaming }
                      : {}),
                  });
                  setCustom(true);
                }}
              />
            </label>
            {custom && recent.length > 0 && (
              <select
                aria-label="切换自定义接口"
                value="recent"
                onChange={(e) =>
                  choose(
                    presets.at(-1),
                    known.get(canonical(e.target.value)) || {
                      endpoint: "",
                      model: "",
                    },
                  )
                }
              >
                <option value="recent" disabled>
                  最近使用
                </option>
                {recent.map((p) => (
                  <option key={p.endpoint} value={p.endpoint}>
                    {canonical(p.endpoint) === url ? "✓ " : ""}
                    {p.endpoint}
                  </option>
                ))}
                <option value="">＋ 新建自定义接口</option>
              </select>
            )}
          </div>
          <label>
            模型名称
            <input
              list="modelNames"
              aria-label="模型名称"
              placeholder="输入或选择模型"
              value={c.model}
              onChange={(e) => {
                reset();
                config({ model: e.target.value });
              }}
            />
          </label>
          <datalist id="modelNames">
            {selected.models.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <Credential
            key={url}
            url={url}
            local={provider.id === "local"}
            reset={reset}
            ready={ready}
          />
        </div>
        <div className="line pref">
          <span className="flex">在助手和编程工坊中使用模型</span>
          <button
            disabled={!url || !c.model.trim()}
            aria-label="启用模型"
            role="switch"
            aria-checked={!!c.embed}
            className={"switch " + (c.embed ? "on" : "")}
            onClick={() => config({ embed: !c.embed })}
          />
        </div>
        <div className="line pref">
          <span className="flex">流式显示回答</span>
          <input
            aria-label="流式输出"
            type="checkbox"
            checked={c.streaming !== false}
            onChange={(e) => {
              reset();
              config({ streaming: e.target.checked });
            }}
          />
        </div>
        <p>
          密钥按接口地址隔离，不随备份导出。测试可能产生费用。启用后，对话和主动附加的资料会发送至所选服务。
        </p>
        <div className="line modelActions">
          <B
            disabled={!url || !c.model.trim()}
            fn={probe}
            n={run.current ? "Square" : "Gauge"}
          >
            {run.current ? "取消测试" : "测试连接"}
          </B>
          <span className="flex" />
          <B c="primary" fn={() => show("ai")} n="MessageCircle">
            打开助手
          </B>
        </div>
        {status && (
          <div role="status" className={"probe " + status.state}>
            {status.message}
          </div>
        )}
      </div>
    </>
  );
}
