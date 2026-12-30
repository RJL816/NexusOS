import { createCanvas, Path2D } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";
import ico from "png-to-ico";
const canvas = createCanvas(1024, 1024),
  g = canvas.getContext("2d");
g.scale(4, 4);
function gradient(x, y, u, v, ...colors) {
  const p = g.createLinearGradient(x, y, u, v);
  colors.forEach((c, j) => p.addColorStop(j / (colors.length - 1), c));
  return p;
}
function plate(path, paint, line, width = 1) {
  const p = new Path2D(path);
  g.fillStyle = paint;
  g.fill(p);
  if (line) {
    g.strokeStyle = line;
    g.lineWidth = width;
    g.stroke(p);
  }
}
const shape =
  "M128 6 C198 6 212 9 231 27 S250 62 250 128 S247 212 229 230 S193 250 128 250 S44 247 26 229 S6 194 6 128 S9 44 27 26 S62 6 128 6Z";
plate(
  shape,
  gradient(50, 4, 180, 250, "#4464a9", "#101e54", "#060c2d", "#23174c"),
  gradient(0, 6, 0, 250, "#c4eeff", "#5362ac", "#8067bd"),
  3,
);
g.save();
g.clip(new Path2D(shape));
for (const [x, y, color] of [
  [51, 25, "#279aec"],
  [230, 158, "#6745eb"],
  [46, 224, "#027bb3"],
]) {
  const bg = g.createRadialGradient(x, y, 0, x, y, 145);
  bg.addColorStop(0, color);
  bg.addColorStop(1, color + "00");
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
}
g.restore();
const shine = gradient(34, 37, 200, 223, "#ffffff", "#c7f6ff77", "#a7bfff");
g.lineJoin = "round";
g.shadowBlur = 38;
g.shadowColor = "#000d37aa";
g.shadowOffsetY = 20;
plate(
  "M42 183 L42 80 Q42 69 52 63 L81 46 L92 69 L92 168 Q92 180 81 187 L56 202 Q42 209 42 193Z",
  gradient(69, 80, 91, 203, "#116ac1", "#10bfeb", "#a7fff7"),
  shine,
  1.6,
);
plate(
  "M164 92 Q164 78 175 71 L199 55 Q214 46 214 63 L214 176 Q214 187 205 193 L175 211 L164 181 Z",
  gradient(179, 57, 202, 191, "#f4f4ff", "#ab94ff", "#6243e3", "#322094"),
  shine,
  1.6,
);
g.shadowBlur = 0;
g.shadowOffsetY = 0;
plate(
  "M43 77 Q46 68 54 62 L79 46 Q92 38 103 51 L190 174 Q202 191 213 179 Q211 189 202 195 L178 210 Q164 219 152 204 L66 84 Q56 70 43 77Z",
  gradient(
    61,
    53,
    173,
    213,
    "#edffff",
    "#79f2ff",
    "#3bbfff",
    "#7697ff",
    "#f1dbff",
  ),
  shine,
  2,
);
plate(
  "M81 46 Q94 39 103 52 L189 174 Q198 186 208 183 Q191 196 174 178 L95 65 Q84 51 66 55Z",
  gradient(60, 45, 179, 192, "#ffffffbd", "#ffffff11", "#ffffff5c"),
);
const png = canvas.toBuffer("image/png");
writeFileSync("public/nexus.png", png);
writeFileSync("public/nexus.ico", await ico(png));
