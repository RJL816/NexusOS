import atlas from "./artwork.svg?no-inline";

// Artwork is a shared vector atlas. Each placement needs just the substrate,
// foreground and rim. The calendar and Trash keep their live state.
const materials = {
  files: "sky",
  launch: "fog",
  browser: "ivory",
  notes: "ivory",
  notebook: "blue",
  board: "ivory",
  tasks: "ivory",
  research: "green",
  paper: "orange",
  studio: "black",
  tools: "silver",
  ai: "navy",
  settings: "silver",
  lecture: "pink",
  insight: "blue",
  preview: "ivory",
  search: "sky",
  favorites: null,
  bin: null,
};
export const illustrated = Object.keys(materials);
export function Artwork({ id, full }) {
  const plate = materials[id],
    today = id === "tasks" ? new Date() : null;
  const ref = atlas + "#";
  return (
    <svg
      className="art"
      aria-hidden="true"
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
    >
      {plate && (
        <>
          <use className="appBase" href={ref + plate} />
          <use className="appGlass" href={ref + "glass-plate"} />
        </>
      )}
      {today ? (
        <g className="appMark" textAnchor="middle">
          <text
            x="50"
            y="25"
            fontSize="18"
            fill="#ed3029"
            fontFamily="Microsoft YaHei UI, sans-serif"
            fontWeight="600"
          >
            星期{"日一二三四五六"[today.getDay()]}
          </text>
          <text
            x="50"
            y="85"
            fontSize="72"
            letterSpacing="-3.3"
            fill="#14151b"
            fontFamily="Segoe UI Variable, Segoe UI, sans-serif"
            fontWeight="350"
          >
            {today.getDate()}
          </text>
        </g>
      ) : (
        <g className="appMark">
          <use
            className={plate ? "appPaint" : undefined}
            href={ref + (full ? "bin-full" : id)}
          />
          {plate && <use className="appEtched" href={ref + "etched-" + id} />}
        </g>
      )}
      {plate && <use className="appEdge" href={ref + "rim"} />}
    </svg>
  );
}
