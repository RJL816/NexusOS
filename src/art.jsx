import { useId } from "react";

export const illustrated = [
  "files",
  "notebook",
  "lecture",
  "insight",
  "research",
  "paper",
  "studio",
  "tools",
  "ai",
  "settings",
  "bin",
  "tasks",
  "browser",
];
export function Artwork({ id, full }) {
  const salt = "g" + useId().replace(/[^a-z0-9]/gi, "");
  const fill = (key) => "url(#" + salt + key + ")";
  const g = (name, colors, vertical = true) => (
    <linearGradient
      key={name}
      id={salt + name}
      x2={vertical ? 0 : 1}
      y2={vertical ? 1 : 0}
    >
      {colors.map((c, k) => (
        <stop key={k} offset={k / (colors.length - 1)} stopColor={c} />
      ))}
    </linearGradient>
  );
  const metal = ["#93a3b8", "#ffffff", "#c4d2e4", "#eef4ff", "#8494a5"];
  const defs = (
    <defs>
      {g("sea", ["#affff4", "#20d6c6", "#00958e"])}
      {g("paper", ["#ffffff", "#e4ebfa"])}
      {g("sky", ["#d8fcff", "#79d8ff", "#2d9af3"])}
      {g("silver", metal, false)}
      {g("steel", ["#fcfdff", "#929da9", "#eceef5"])}
      {g("shade", ["#656e81", "#1b2234"])}
      {g("coral", ["#ffba70", "#ff5847", "#df141c"])}
      {g("lime", ["#c6ff83", "#21ebae", "#09b0bf"])}
      {g("cup", ["#d3d6db", "#fdfdfd", "#c0c6ce", "#a7b2bf", "#dbe3e9"], false)}
      {g("cyan", ["#28ceff", "#088cf6", "#094cda"])}
    </defs>
  );
  const ticks = (count, r1, r2, c, width) =>
    Array.from({ length: count }, (_, k) => (
      <path
        key={k}
        d={"M50 " + (50 - r1) + "V" + (50 - r2)}
        transform={"rotate(" + (360 * k) / count + " 50 50)"}
        stroke={c}
        strokeWidth={width}
      />
    ));
  let art;
  switch (id) {
    case "insight":
      art = (
        <>
          <path
            fill={fill("paper")}
            d="M21 15H58L76 33V81Q76 86 71 86H23Q18 86 18 81V20Q18 15 21 15Z"
          />
          <path d="M58 15V30Q58 34 63 34H76" fill="#9ebee2" />
          <path
            d="M30 33H44M30 44H55M30 55H43M30 66H41"
            stroke="#5080b5"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M71 68L87 84"
            stroke="#163d69"
            strokeWidth="9"
            strokeLinecap="round"
          />
          <circle
            cx="62"
            cy="59"
            r="18"
            fill={fill("sky")}
            stroke="#193e77"
            strokeWidth="5"
          />
          <path
            d="M53 55Q56 49 62 49"
            stroke="white"
            strokeWidth="4"
            fill="none"
            strokeLinecap="round"
          />
        </>
      );
      break;
    case "lecture":
      art = (
        <>
          <path
            d="M32 17L43 30M68 17L57 30"
            stroke="#fff"
            strokeWidth="6.3"
            strokeLinecap="round"
          />
          <rect
            x="12"
            y="26"
            width="76"
            height="54"
            rx="15"
            fill="#942257"
            opacity=".4"
          />
          <rect
            x="12"
            y="24"
            width="76"
            height="54"
            rx="15"
            fill={fill("paper")}
          />
          <rect x="19" y="31" width="62" height="40" rx="9" fill="#f75890" />
          <path
            d="M43 40Q40 38 40 43V59Q40 64 44 62L60 53Q64 51 60 49Z"
            fill="white"
          />
        </>
      );
      break;
    case "notebook":
      art = (
        <>
          <path
            d="M15 28Q33 23 50 35Q66 23 85 28V78Q65 74 50 86Q35 74 15 78Z"
            fill="#044545"
            opacity=".55"
          />
          <path
            d="M13 26Q33 20 50 32Q67 20 87 26V74Q65 70 50 81Q35 70 13 74Z"
            fill={fill("sea")}
            stroke="#a6fff9"
          />
          <path d="M18 22Q34 18 50 29V76Q34 65 18 69Z" fill={fill("paper")} />
          <path d="M82 22Q66 18 50 29V76Q66 65 82 69Z" fill="white" />
          <path d="M50 29V76" stroke="#abccd9" strokeWidth="2" />
          <path d="M65 22L65 43L70 38L75 41L75 21Z" fill={fill("coral")} />
          <path
            d="M36 37L27 43L36 52M43 38L39 55"
            stroke="#099a95"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="3.5"
            fill="none"
          />
        </>
      );
      break;
    case "files":
      art = (
        <>
          <path
            d="M9 31Q9 21 19 21H37C44 21 43 28 51 28H81Q91 28 91 38V72Q91 80 82 80H18Q9 80 9 71Z"
            fill="#0161cd"
            stroke="#a7efff"
            strokeWidth="2"
          />
          <rect x="13" y="33" width="74" height="42" rx="6" fill="#bcd7ff" />
          <rect x="13" y="37" width="74" height="42" rx="6" fill="white" />
          <rect
            x="8"
            y="42"
            width="84"
            height="40"
            rx="8"
            fill={fill("sky")}
            stroke="white"
            strokeWidth="1.5"
          />
          <path
            d="M37 69V56L54 69V56"
            fill="none"
            stroke="#fff"
            strokeWidth="4"
            strokeLinejoin="round"
            strokeLinecap="round"
            transform="translate(4)"
          />
        </>
      );
      break;
    case "browser":
      art = (
        <>
          <circle cx="50" cy="50" r="47" fill={fill("paper")} />
          <circle cx="50" cy="50" r="43.5" fill={fill("cyan")} />
          {ticks(60, 41, 36, "#fff9", 1)}
          {ticks(12, 41, 32, "white", 1.6)}
          <g transform="rotate(39 50 50)">
            <path d="M50 5L61 50H39Z" fill="#fd393d" />
            <path d="M50 5V50H39Z" fill="#ff785b" />
            <path d="M50 95L61 50H39Z" fill="#fff" />
            <path d="M50 95V50H61Z" fill="#cde5fc" />
            <circle cx="50" cy="50" r="3" fill="#fff" />
          </g>
        </>
      );
      break;
    case "tasks":
      art = (
        <>
          <text
            x="50"
            y="28"
            textAnchor="middle"
            fontSize="21"
            fontWeight="650"
            fill="#ed3b33"
          >
            星期{"日一二三四五六"[new Date().getDay()]}
          </text>
          <text
            textAnchor="middle"
            x="50"
            y="84"
            fill="#14151b"
            fontFamily="Segoe UI"
            fontWeight="450"
            fontSize="67"
            letterSpacing="-4"
          >
            {new Date().getDate()}
          </text>
        </>
      );
      break;
    case "research":
      art = (
        <>
          <path
            d="M40 20V39L18 72Q13 82 26 82H74Q87 82 82 72L60 39V20"
            fill="#c4fff95c"
            stroke="white"
            strokeWidth="5"
            strokeLinejoin="round"
          />
          <path
            d="M36 54Q48 49 62 53L76 74Q78 76 72 76H28Q22 76 24 73Z"
            fill={fill("lime")}
          />
          <path
            d="M34 19H66"
            stroke="#fff"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <g fill="#fff">
            <circle cx="47" cy="62" r="4" />
            <circle cx="56" cy="46" r="3" />
            <circle cx="49" cy="35" r="2.2" />
            <circle cx="64" cy="68" r="2.1" />
          </g>
        </>
      );
      break;
    case "paper":
      art = (
        <>
          <path
            d="M12 28Q33 21 50 34Q67 21 88 28V80Q69 75 50 85Q32 75 12 80Z"
            fill="#ffb773"
          />
          <path
            d="M14 24Q32 21 50 34Q67 21 86 24V75Q67 71 50 82Q32 71 14 75Z"
            fill="#ffebc7"
          />
          <path d="M19 19Q38 18 50 32V80Q39 66 19 68Z" fill="white" />
          <path d="M81 19Q62 18 50 32V80Q61 66 81 68Z" fill={fill("paper")} />
          <path d="M50 32V77" stroke="#b4563b" strokeWidth="1" opacity=".28" />
          <path d="M65 22L74 20V44L69 40L65 45Z" fill="#fc6759" />
        </>
      );
      break;
    case "tools":
      art = (
        <>
          <path
            d="M34 33V23Q34 17 40 17H60Q66 17 66 23V33"
            fill="none"
            stroke={fill("shade")}
            strokeWidth="8"
          />
          <rect
            x="9"
            y="30"
            width="82"
            height="52"
            rx="9"
            fill={fill("coral")}
            stroke="#ffe6b7"
            strokeWidth="1.5"
          />
          <path d="M10 54H90" stroke="#992626" strokeWidth="3" />
          <path d="M10 56H90" stroke="#ff8d7c" />
          {[23, 65].map((x) => (
            <rect
              key={x}
              x={x}
              y="45"
              width="12"
              height="18"
              rx="3"
              fill={fill("steel")}
              stroke="#b8aba9"
              strokeWidth=".8"
            />
          ))}
          <path
            d="M17 34H83"
            stroke="#fff9"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      );
      break;
    case "studio":
      art = (
        <>
          <rect
            x="8"
            y="14"
            width="84"
            height="72"
            fill="#111827"
            rx="12"
            stroke="#99adc1"
            strokeWidth="1.5"
          />
          {["#ff6d5e", "#fec845", "#42dc6d"].map((c, k) => (
            <circle key={c} cx={21 + k * 10} cy="24" r="3.4" fill={c} />
          ))}
          <path
            d="M24 41L43 56L24 71"
            stroke="#70ffeb"
            strokeWidth="8"
            fill="none"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M50 71H73"
            stroke="#ecf9ff"
            strokeWidth="7"
            strokeLinecap="round"
          />
        </>
      );
      break;
    case "settings":
      art = (
        <>
          <circle
            cx="50"
            cy="50"
            r="44"
            fill={fill("shade")}
            stroke={fill("steel")}
            strokeWidth="5"
          />
          {ticks(40, 41, 35, "#b7c1d0", 2.4)}
          <circle
            cx="50"
            cy="50"
            r="29"
            fill="none"
            stroke={fill("steel")}
            strokeWidth="11"
          />
          {ticks(12, 37, 29, "#dce2ec", 7)}
          <circle
            cx="50"
            cy="50"
            r="18"
            fill="none"
            stroke={fill("steel")}
            strokeWidth="5"
          />
          {ticks(8, 23, 15, "#abb8c7", 4)}
          <circle
            cx="50"
            cy="50"
            r="10"
            fill={fill("shade")}
            stroke={fill("steel")}
            strokeWidth="3"
          />
        </>
      );
      break;
    case "bin":
      art = (
        <>
          <path
            d="M14 15L22 85C24 97 76 97 78 85L86 15"
            fill={fill("cup")}
            opacity=".85"
            stroke="#fff"
            strokeWidth="2"
          />
          <ellipse
            cx="50"
            cy="15"
            rx="36"
            ry="9"
            fill="#768192"
            stroke="#fff"
            strokeWidth="2.2"
          />
          {full && (
            <path
              d="M24 16L20 2L43 5L51 13L71 1L76 15Q52 25 24 16"
              fill="#f4f9ff"
            />
          )}
          {Array.from({ length: 10 }, (_, k) => (
            <path
              key={k}
              d={"M" + (18 + k * 7) + " 25l" + (5 - k * 1.1) + " 58"}
              stroke="#ffffff91"
              strokeWidth="2"
            />
          ))}
          <path
            d="M21 81Q50 94 79 81"
            fill="none"
            stroke="#fff"
            strokeWidth="2"
          />
        </>
      );
      break;
    case "ai":
      art = (
        <>
          <g fill="none" strokeWidth="5">
            {[
              "#aefffa",
              "#eeffe6",
              "#fff6bb",
              "#ffa1b6",
              "#f1bbff",
              "#f8f9ff",
            ].map((c, k) => (
              <ellipse
                key={k}
                cx="50"
                cy="50"
                rx="39"
                ry="19"
                transform={"rotate(" + 30 * k + " 50 50)"}
                stroke={c}
                opacity=".87"
              />
            ))}
          </g>
          <path
            fill="white"
            d="M50 29Q52 48 71 50Q52 52 50 71Q48 52 29 50Q48 48 50 29"
          />
        </>
      );
      break;
  }
  return (
    <svg
      className="art"
      aria-hidden="true"
      width="100%"
      height="100%"
      viewBox="0 0 100 100"
    >
      {defs}
      {art}
    </svg>
  );
}
