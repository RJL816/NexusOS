import { S, item, trashed } from "./model";

// A bookmark points at one stable cell, never at its current list index.
// Revalidate the entire chain when following a link from an imported backup.
function paired(v, book) {
  const note = item(v?.sourceId);
  return (
    v?.type === "lecture" &&
    !trashed(v) &&
    note?.type === "notes" &&
    !trashed(note) &&
    note.lectureId === v.id &&
    book?.type === "notebook" &&
    !trashed(book) &&
    book.sourceId === note.id
  );
}

export function pairedBook(v) {
  const w = S.wins.find(
    (w) => w.id === "notebook" && !w.min && w.space === S.space,
  );
  const book = item(w?.file);
  if (!w?.quickReview && paired(v, book)) return book;
}

const indexes = new WeakMap();
export function resolveExercise(v, ref) {
  if (!ref?.bookId || !ref.cellId) return;
  const book = item(ref.bookId);
  if (!paired(v, book)) return;
  const cells = book.cells;
  let index = indexes.get(cells);
  if (!index) {
    index = new Map(cells.map((c, j) => [c.id, j]));
    indexes.set(cells, index);
  }
  const offset = index.get(ref.cellId);
  const cell = cells[offset];
  if (cell?.cell_type !== "code") return;
  return { book, cell, number: offset + 1 };
}

// book.position is the most recently edited cell. The focused cell may be
// different, e.g. when the student re-reads an earlier part of the notebook.
export function selectedExercise(v) {
  const book = pairedBook(v);
  if (!book) return;
  const row = Array.from(
    document.querySelectorAll(
      '.win[data-app="notebook"] .nbCell.current.python',
    ),
  ).find((el) => el.getClientRects().length);
  if (!row) return;
  const ref = { bookId: book.id, cellId: row.dataset.cellId };
  if (resolveExercise(v, ref)?.cell.source.trim()) return ref;
}
