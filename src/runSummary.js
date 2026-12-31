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
