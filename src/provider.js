import { S } from "./model";
export const presets = [
  {
    id: "deepseek",
    name: "DeepSeek",
    base: "https://api.deepseek.com",
    models: ["deepseek-flash", "deepseek-v4-pro", "deepseek-v4-flash"],
  },
  {
    id: "glm",
    name: "智谱 GLM",
    base: "https://open.bigmodel.cn/api/paas/v4",
    models: ["glm-5.2", "glm-4.7-flash", "glm-4.7"],
  },
  {
    id: "local",
    name: "Ollama",
    base: "http://localhost:11434/v1",
    models: ["qwen3:8b", "qwen3:4b", "deepseek-r1:8b"],
  },
  { id: "custom", name: "自定义", base: "", models: [] },
];
export function address(input) {
  if (typeof input !== "string" || !/^https?:\/\//i.test(input.trim()))
    throw Error("请输入完整的 API 地址");
  let url;
  try {
    url = new URL(input.trim());
  } catch {
    throw Error("请输入完整的 API 地址");
  }
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )) ||
    url.username ||
    url.password ||
    /[?#\\\u0000-\u001f]/.test(input) ||
    /^https?:\/\/[^/]*@/i.test(input.trim())
  )
    throw Error("仅支持 HTTPS 或本机 HTTP，地址不能包含凭据或参数");
  url.pathname =
    url.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/, "") +
    "/chat/completions";
  return url.href;
}
// Browser preview has no system key store. Its keys live only in this tab,
// isolated by the same complete URL as on desktop.
const previewKeys = new Map();
export async function modelKey(url, action, data = {}) {
  if (window.desktop) {
    try {
      return await window.desktop("modelKey", { url, action, ...data });
    } catch {
      return { error: "无法访问密钥，请重新打开设置后重试" };
    }
  }
  if (action === "save") previewKeys.set(url, data.key.trim());
  if (action === "forget") previewKeys.delete(url);
  return { mode: previewKeys.has(url) ? "session" : "empty", secure: false };
}
function apiError(status) {
  return Error(
    ({
      400: "请检查模型名，或关闭流式输出后重试",
      401: "API Key 无效或未填写",
      402: "服务余额不足",
      403: "当前密钥无此模型权限",
      404: "找不到接口或模型，请检查地址和模型名",
      429: "请求过于频繁或额度不足，请稍后再试",
    }[status] || "模型服务返回异常") +
      "（HTTP " +
      status +
      "）",
  );
}
// Electron can resolve invoke() before the last webContents.send() event
// reaches this frame. Keep a request-local queue and consume delivered chunks
// exactly once in order, before parsing the unsent tail or removing the listener.
function orderedStream(accept, signal) {
  const waiting = new Map();
  let next = 0,
    check;
  function receive(text, index = next) {
    if (signal?.aborted || index < next || waiting.has(index)) return;
    waiting.set(index, text);
    while (waiting.has(next)) {
      const part = waiting.get(next);
      waiting.delete(next++);
      accept(part);
    }
    check?.();
  }
  function drain(count = 0) {
    if (next >= count) return;
    signal?.throwIfAborted();
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(
        () => finish(Error("回答传输中断，已保留收到的内容，请重试")),
        5000,
      );
      const abort = () => finish(signal.reason || Error("已停止生成"));
      function finish(error) {
        clearTimeout(timeout);
        signal?.removeEventListener("abort", abort);
        check = null;
        if (error) reject(error);
        else resolve();
      }
      check = () => {
        if (next >= count) finish();
      };
      signal?.addEventListener("abort", abort, { once: true });
    });
  }
  return { receive, drain };
}
export async function generate(messages, { signal, onText } = {}) {
  const { endpoint, model, streaming } = S.cfg;
  const url = address(endpoint),
    key = previewKeys.get(url);
  if (!model.trim()) throw Error("请填写模型名称");
  if (
    !window.desktop &&
    !key &&
    ["api.deepseek.com", "open.bigmodel.cn"].includes(new URL(url).hostname)
  )
    throw Error("请在「设置 → AI 模型」中填写 API Key");
  const id = crypto.randomUUID(),
    body = {
      model: model.trim(),
      messages,
      stream: !!onText && streaming !== false,
    };
  let pending = "",
    answer = "",
    failed = false,
    receivedEvents = false,
    finished = false;
  function chunk(part) {
    receivedEvents = true;
    const lines = (pending + part).split(/\r?\n/);
    pending = lines.pop();
    const old = answer.length;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const json = line.slice(5).trim();
      if (json === "[DONE]") {
        finished = true;
        continue;
      }
      if (!json) continue;
      try {
        const msg = JSON.parse(json);
        if (msg.error) failed = true;
        if (msg.choices?.[0]?.finish_reason) finished = true;
        const text = msg.choices?.[0]?.delta?.content;
        if (typeof text === "string") answer += text;
      } catch {
        failed = true;
      }
    }
    if (answer.length !== old && !signal?.aborted) onText?.(answer);
  }
  signal?.throwIfAborted();
  if (window.desktop) {
    const stream = orderedStream(chunk, signal);
    const off = window.onModelData(id, stream.receive);
    const stop = () => window.desktop("stopModel", id);
    signal?.addEventListener("abort", stop, { once: true });
    try {
      const res = await window.desktop("model", { url, id, body });
      signal?.throwIfAborted();
      await stream.drain(res.sent);
      signal?.throwIfAborted();
      if (res.error) {
        if (res.tail) chunk(res.tail);
        throw Error(res.error);
      }
      if (res.status) throw apiError(res.status);
      if (res.json) answer = res.json.choices?.[0]?.message?.content || "";
      else chunk((res.tail || "") + "\n");
    } finally {
      off();
      signal?.removeEventListener("abort", stop);
    }
  } else {
    const r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(key ? { Authorization: "Bearer " + key } : {}),
      },
      redirect: "error",
      credentials: "omit",
      body: JSON.stringify(body),
      signal: AbortSignal.any([
        AbortSignal.timeout(120000),
        ...(signal ? [signal] : []),
      ]),
    });
    if (!r.ok) throw apiError(r.status);
    if (r.headers.get("content-type")?.includes("text/event-stream")) {
      for await (const s of r.body.pipeThrough(new TextDecoderStream()))
        chunk(s);
      chunk("\n");
    } else answer = (await r.json()).choices?.[0]?.message?.content || "";
  }
  if (receivedEvents && !finished)
    throw Error("回答传输中断，已保留收到的内容，请重试");
  if (failed) throw Error("流式响应异常，可关闭流式输出后重试");
  if (typeof answer !== "string" || !answer.trim())
    throw Error("模型未返回文本，请确认接口兼容 Chat Completions");
  return answer.trim();
}
