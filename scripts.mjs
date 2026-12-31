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
// One folded blue strip on a porcelain tile. Keep a wide stroke at 16 px.
const shape =
  "M128 5 C180 5 206 5 225 19 C240 30 247 45 250 67 C251 80 251 96 251 128 C251 180 251 206 237 225 C226 240 211 247 189 250 C176 251 160 251 128 251 C76 251 50 251 31 237 C16 226 9 211 6 189 C5 176 5 160 5 128 C5 76 5 50 19 31 C30 16 45 9 67 6 C80 5 96 5 128 5Z";
const left =
  "M52 73 C52 58 60 48 75 48 H81 L97 86 V186 C97 199 87 208 75 208 C62 208 52 199 52 186Z";
const right =
  "M159 70C159 57 169 48 181 48 C194 48 204 57 204 70V183 C204 198 196 208 181 208H175 L159 170Z";
const fold =
  "M52 75C52 55 63 48 78 48H82C92 48 98 52 105 61L181 160C191 173 199 171 204 166V181 C204 200 193 208 179 208H174C164 208 158 204 151 195L75 96C65 83 57 85 52 90Z";
plate(
  shape,
  gradient(123, 5, 126, 251, "#ffffff", "#fbfcff", "#e6ecf3"),
  gradient(87, 5, 172, 252, "#ffffff", "#a8b0bd"),
  2,
);
g.save();
g.shadowBlur = 27;
g.shadowColor = "#08224e35";
g.shadowOffsetY = 14;
plate(left, gradient(80, 83, 72, 207, "#032867", "#086bd9", "#17adff"));
plate(right, gradient(183, 48, 176, 176, "#69d9ff", "#1399ff", "#044199"));
g.restore();
g.save();
g.shadowBlur = 11;
g.shadowColor = "#07285531";
g.shadowOffsetY = 8;
plate(
  fold,
  gradient(72, 48, 183, 208, "#41c7ff", "#0884ef", "#0455c7"),
  gradient(68, 46, 167, 209, "#c6edff", "#ffffff33", "#080e6c50"),
  1.45,
);
g.restore();
const png = canvas.toBuffer("image/png");
writeFileSync("public/nexus.png", png);
writeFileSync("public/nexus.ico", await ico(png));
