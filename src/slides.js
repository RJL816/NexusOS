// Read only the Open XML parts used by the handout view. No scripts, Office
// macros, links, remote images, HTML or embedded packages are executed.
const MiB = 1024 * 1024;
const tags = (node, name) =>
  Array.from(node?.getElementsByTagNameNS("*", name) || []);
const first = (node, name) => node?.getElementsByTagNameNS("*", name)[0];
const relationship = (node, key) =>
  Array.from(node.attributes).find((x) => x.localName === key && x.prefix)
    ?.value;
function readLimited(file, limit) {
  if (!file || file.dir) throw Error("课件缺少必要的数据");
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    const stream = file.internalStream("uint8array");
    stream.on("error", reject);
    stream.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        stream.pause();
        reject(Error("课件中的单项内容过大，请导出为 PDF 后打开"));
        return;
      }
      chunks.push(chunk);
    });
    stream.on("end", () => {
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      resolve(bytes);
    });
    stream.resume();
  });
}
async function xml(archive, path) {
  const bytes = await readLimited(archive.file(path), 4 * MiB);
  const text = new TextDecoder().decode(bytes);
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("不支持带有外部声明的课件");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (first(doc, "parsererror"))
    throw Error("课件页面格式错误，请尝试重新导出");
  return doc;
}
async function relations(archive, part) {
  const path = part.replace(/([^/]+)$/, "_rels/$1.rels"),
    map = new Map();
  if (!archive.file(path)) return map;
  const doc = await xml(archive, path);
  for (const rel of tags(doc, "Relationship")) {
    const target = rel.getAttribute("Target"),
      id = rel.getAttribute("Id");
    if (
      !target ||
      !id ||
      /^external$/i.test(rel.getAttribute("TargetMode") || "") ||
      /[:?#\\]/.test(target) ||
      target.startsWith("//")
    )
      continue;
    // The URL is used for resolving ../ in the archive only.
    try {
      const name = decodeURIComponent(
        new URL(target, "https://package.invalid/" + part).pathname.slice(1),
      );
      if (
        /^ppt\/(?:slides\/slide\d+\.xml|notesSlides\/notesSlide\d+\.xml|media\/[^/]+\.(png|jpe?g|gif|webp))$/i.test(
          name,
        ) &&
        archive.file(name)
      )
        map.set(id, name);
    } catch {
      /* invalid optional relation */
    }
  }
  return map;
}
function paragraphs(node) {
  return tags(node, "p")
    .map((p) =>
      tags(p, "t")
        .map((t) => t.textContent)
        .join("")
        .trim(),
    )
    .filter(Boolean);
}
function textBlocks(doc, notes = false) {
  const blocks = [];
  for (const shape of Array.from(doc.getElementsByTagName("*"))) {
    if (shape.localName === "sp") {
      const placeholder = first(shape, "ph")?.getAttribute("type") || "";
      if (["sldNum", "dt", "hdr", "ftr", "sldImg"].includes(placeholder))
        continue;
      const lines = paragraphs(first(shape, "txBody"));
      if (lines.length)
        blocks.push({ lines, title: /^(ctrTitle|title)$/.test(placeholder) });
    } else if (shape.localName === "tbl" && !notes) {
      const lines = tags(shape, "tr")
        .map((row) =>
          tags(row, "tc")
            .map((col) => paragraphs(col).join(" "))
            .join("　"),
        )
        .filter((x) => x.trim());
      if (lines.length) blocks.push({ lines });
    }
  }
  return blocks;
}
async function slidePage(archive, path) {
  const [doc, links] = await Promise.all([
    xml(archive, path),
    relations(archive, path),
  ]);
  const blocks = textBlocks(doc);
  const heading = blocks.find((b) => b.title);
  const title = heading?.lines.join(" ") || "";
  const body = blocks.filter((b) => b !== heading).flatMap((b) => b.lines);
  const pictures = [
    ...new Set(
      tags(doc, "blip")
        .map((img) => links.get(relationship(img, "embed")))
        .filter((name) => name?.startsWith("ppt/media/")),
    ),
  ];
  const note = [...links.values()].find((name) =>
    name.startsWith("ppt/notesSlides/"),
  );
  const notes = note
    ? textBlocks(await xml(archive, note), true)
        .flatMap((b) => b.lines)
        .join("\n")
    : "";
  return {
    title,
    body,
    notes,
    pictures,
    text: [title, ...body, notes].filter(Boolean).join("\n"),
  };
}
export async function openSlides(file) {
  if (!file || file.size > 180 * MiB)
    throw Error("请尝试导入小于 180 MB 的课件");
  const JSZip = (await import("jszip")).default;
  const archive = await JSZip.loadAsync(await file.arrayBuffer());
  const rel = await relations(archive, "ppt/presentation.xml");
  const presentation = await xml(archive, "ppt/presentation.xml");
  const ids = tags(presentation, "sldId");
  const files = ids.map((node) => rel.get(relationship(node, "id")));
  if (!files.length || !files.every((path) => path?.startsWith("ppt/slides/")))
    throw Error("无法读取幻灯片顺序，请导入标准 .pptx 文件");
  if (files.length > 2000) throw Error("课件页数过多，请分成较小的文件");
  const recent = new Map();
  async function page(n) {
    const path = files[n - 1];
    if (!path) throw Error("找不到这页课件");
    if (!recent.has(path)) {
      if (recent.size >= 8) recent.delete(recent.keys().next().value);
      recent.set(path, slidePage(archive, path));
    }
    return recent.get(path);
  }
  async function pictures(names) {
    const images = [];
    let total = 0;
    for (const name of names.slice(0, 12)) {
      if (total >= 24 * MiB) break;
      try {
        const bytes = await readLimited(
          archive.file(name),
          Math.min(12 * MiB, 24 * MiB - total),
        );
        total += bytes.length;
        const head = String.fromCharCode(...bytes.subarray(0, 12));
        const mime = head.startsWith("\x89PNG\r\n\x1a\n")
          ? "png"
          : head.startsWith("\xff\xd8\xff")
            ? "jpeg"
            : head.startsWith("GIF8")
              ? "gif"
              : head.startsWith("RIFF") && head.endsWith("WEBP")
                ? "webp"
                : "";
        if (mime) images.push(new Blob([bytes], { type: "image/" + mime }));
      } catch {
        /* Skip over-size or corrupt images, but preserve the page text. */
      }
    }
    return images;
  }
  return { numPages: files.length, page, pictures };
}
