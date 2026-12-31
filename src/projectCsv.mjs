// CSV exports remain exactly method, metric, date, context. Recognise common
// experiment metadata on import without opting unrelated columns into notes.
const methodKey = /^(method|model|algorithm|方法|方法名|模型|算法|实验方法)$/i;
const dateKey =
  /^(date|run_date|recorded_at|recordedAt|日期|记录日期|实验日期)$/i;
const plainContext = /^(context|实验条件|条件|备注|notes?)$/i;
const experimentKey =
  /^(seed|random_seed|random_state|lr|learning_rate|dataset|data_set|data|epoch[s]?|batch_size|batch|parameters|params|config|setting|随机种子|种子|学习率|数据集|轮次|参数|配置|超参数)$/i;
export function prepareCsv(fields, data, metric) {
  // Prefer the explicit mapping used by the app's own exports.
  const own =
    fields.length === 4 &&
    fields[0] === "method" &&
    fields[2] === "date" &&
    fields[3] === "context";
  const date = fields.find((name) => dateKey.test(name)) || "";
  const context = fields.filter(
    (name) => plainContext.test(name) || experimentKey.test(name),
  );
  const core = fields.filter(
    (name) => name !== date && !context.includes(name),
  );
  const k = own
    ? fields[0]
    : fields.find((name) => methodKey.test(name)) || core[0] || fields[0];
  const m = own
    ? fields[1]
    : core.find((name) => name !== k && name === metric) ||
      core.find((name) => name !== k) ||
      fields.find((name) => name !== k);
  return {
    fields,
    data,
    k,
    m,
    date: date === k || date === m ? "" : date,
    context,
  };
}
export function contextFields(batch) {
  return batch.fields.filter(
    (f) => f !== batch.k && f !== batch.m && f !== batch.date,
  );
}
function dateFrom(value) {
  // Keep the logged calendar date, even when the timestamp has a time zone.
  const match =
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d\d:?\d\d)?)?$/.exec(
      value,
    );
  if (!match) return "";
  const yyyy = match[1],
    mm = match[2].padStart(2, "0"),
    dd = match[3].padStart(2, "0");
  const date = yyyy + "-" + mm + "-" + dd,
    parsed = new Date(date + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().startsWith(date + "T")
    ? date
    : "";
}
export function runFromCsv(
  row,
  batch,
  today,
  include = contextFields(batch).filter((f) => batch.context.includes(f)),
) {
  const cell = (key) =>
    Object.hasOwn(row, key) && typeof row[key] === "string"
      ? row[key].trim()
      : "";
  const name = cell(batch.k);
  const metric = cell(batch.m);
  const value = metric ? Number(metric) : NaN;
  const original = batch.date && cell(batch.date);
  const date = original ? dateFrom(original) : today;
  const context = include
    .flatMap((key) => {
      const v = cell(key);
      return v ? [plainContext.test(key) ? v : key + "=" + v] : [];
    })
    .join(" · ");
  return { name, value, date, ...(context ? { context } : {}) };
}
