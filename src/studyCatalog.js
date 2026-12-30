import { directories, videoId } from "./videoDirectory";
import { studyCourse } from "./learning";

const byDirectory = new WeakMap();
const rowKey = (parent, v) => parent + "/" + videoId(v);
function indexDirectory(dir) {
  if (!byDirectory.has(dir)) {
    byDirectory.set(
      dir,
      dir.entries.map((entry, index) => ({
        catalog: dir,
        entry,
        index,
        name: entry.title,
        id: "lesson:" + rowKey(dir.parent, entry),
        type: "lecture",
        parent: dir.parent,
      })),
    );
  }
  return byDirectory.get(dir);
}

// Only allocate a file when a lesson is opened. A directory can reference
// hundreds of lessons, and multiple courses can contain the same BV.
export function studyCatalog(rows, course, last) {
  const source = directories().filter(
    (d) => !course || studyCourse(d.parent) === course,
  );
  const known = new Map();
  for (const f of rows)
    if (f.type === "lecture") known.set("lesson:" + rowKey(f.parent, f), f);

  const pending = new Map();
  const sequence = new Map();
  let next;
  const resume = last?.learned && last.type === "lecture";
  const ordered = resume
    ? [...source].sort(
        (a, b) =>
          Number(b.id === last.directory) - Number(a.id === last.directory),
      )
    : source;
  for (const dir of ordered) {
    let after = false;
    for (const row of indexDirectory(dir)) {
      const id = row.id;
      const visited = known.get(id);
      const key = visited?.id || id;
      if (!sequence.has(key)) sequence.set(key, sequence.size);
      if (!visited && !pending.has(id)) pending.set(id, row);
      if (after && !next && !visited?.learned)
        next = visited || pending.get(id);
      if (resume && last.id === visited?.id) after = true;
    }
  }
  return { pending: [...pending.values()], next, sequence };
}

export function matchesLesson(f, query) {
  const v = f.entry || f;
  if (/^p\s*\d+$/.test(query)) return v.part === Number(query.slice(1));
  return (
    v.videoKey +
    "\n" +
    (v.section || "") +
    "\n" +
    (f.catalog?.title || "") +
    "\n" +
    f.name
  )
    .toLowerCase()
    .includes(query);
}
