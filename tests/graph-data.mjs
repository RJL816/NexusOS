import { test } from "node:test";
import assert from "node:assert/strict";
import { projectGraph, connectionPath } from "../src/graphData.mjs";

test("cross-source trace respects paper keys, replay lineage and deleted nodes", () => {
  const i = {
    name: "demo",
    papers: [
      { key: "x", title: "Same title" },
      { key: "y", title: "Same title" },
    ],
    evidence: [
      { id: "aa", paperRef: { key: "y" }, quote: "Measure A+[v2]", page: 2 },
    ],
    runs: [
      { id: "1", name: "A+[v2]", value: 12, book: "b" },
      { id: "2", name: "A+[v2]", value: 11, book: "b", replayOf: "1" },
    ],
    graphLinks: [{ id: "l", from: "q:old", to: "r:1", label: "obsolete" }],
  };
  const g = projectGraph(i, [
    { type: "notebook", id: "b", name: "Python" },
    { type: "notes", name: "reading", id: "n", paperKey: "y" },
  ]);
  assert.deepEqual(connectionPath(g, "f:n", "r:1"), [
    "f:n",
    "p:y",
    "e:aa",
    "m:A+[v2]",
    "r:1",
  ]);
  assert.deepEqual(connectionPath(g, "p:x", "p:y"), []);
  assert.deepEqual(connectionPath(g, "r:1", "r:2"), ["r:1", "r:2"]);
  assert.deepEqual(connectionPath(g, "r:1", "f:b"), ["r:1", "f:b"]);
  assert.ok(!g.edges.some((e) => e.label === "obsolete"));
});
test("cyclic relationships keep shortest paths and minute changes do not retarget them", () => {
  const i = {
    name: "demo",
    text: "A?\nB?",
    questions: [{ id: "c", name: "C?" }],
    graphLinks: [
      { from: "line:A?", to: "line:B?", id: "1", label: "依赖" },
      { from: "line:B?", to: "q:c", id: "2", label: "引用" },
      { from: "q:c", to: "line:A?", id: "3", label: "支持" },
    ],
  };
  assert.deepEqual(connectionPath(projectGraph(i, []), "q:c", "line:B?"), [
    "q:c",
    "line:B?",
  ]);
  i.text = "Other?\nB?";
  assert.deepEqual(
    connectionPath(projectGraph(i, []), "q:c", "line:Other?"),
    [],
  );
});
