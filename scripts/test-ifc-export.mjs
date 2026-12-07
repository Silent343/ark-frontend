import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { loadDomain } from "./lib/domain-loader.mjs";

const { exportIfc } = loadDomain("src/bounded-contexts/plan-digitization/infrastructure/export-ifc");
const levelId = "level-2";
const dimension = (value, status = "confirmed") => ({
  value,
  status: value === null ? "missing" : status,
  source: value === null ? "unresolved" : status === "confirmed" ? "manual_confirmation" : "inferred_fallback",
  confidence: null,
  evidence: [],
});
const element = (id) => ({
  id, levelId, status: "proposed",
  evidence: [{ documentId: "plan-a", documentName: "Corte d'Ávila.pdf", entityIds: ["cad-1"] }],
});
const footprint = { outer: [[0, 0], [8, 0], [8, 6], [0, 6]], holes: [[[4, 2], [5, 2], [5, 3], [4, 3]]] };
const graph = {
  schemaVersion: "1.0", coordinateSystem: "right-handed-z-up-meters",
  sourceKind: "cad", unitsConfirmed: true, issues: [],
  levels: [{ id: levelId, name: "Nivel 2", elevation: dimension(3.2), topology: { nodes: [], halfEdges: [], faces: [] } }],
  elements: [
    { ...element("wall"), kind: "wall", axis: [{ kind: "line", start: [0, 0], end: [8, 0] }], sections: [{ position: 0, thickness: dimension(0.2), height: dimension(2.8, "proposed") }] },
    { ...element("door"), kind: "door", hostWallId: "wall", positionOnWall: 1, center: [1, 0], width: dimension(1), height: dimension(2.1), sillHeight: dimension(0), family: dimension(null) },
    { ...element("window"), kind: "window", hostWallId: "wall", positionOnWall: 6, center: [6, 0], width: dimension(1.2), height: dimension(1), sillHeight: dimension(1), family: dimension(null) },
    { ...element("slab"), kind: "slab", footprint, thickness: dimension(0.2), elevation: dimension(0), slope: dimension(null) },
    { ...element("roof"), kind: "roof", footprint, thickness: dimension(0.15), elevation: dimension(2.8), slope: dimension(null) },
    { ...element("space"), kind: "space", footprint, name: dimension("Sala"), boundaryFaceId: null },
    ...["table", "toilet", "vehicle"].map((category, i) => ({
      ...element(category), kind: "furniture",
      footprint: { outer: [[1+i, 1], [2+i, 1], [2+i, 2], [1+i, 2]], holes: [] },
      category, catalogId: null, height: dimension(0.8),
    })),
    { ...element("column"), kind: "column", footprint: { outer: [[2, 2], [2.3, 2], [2.3, 2.3], [2, 2.3]], holes: [] }, height: dimension(2.8) },
    { ...element("stair"), kind: "stair", configuration: dimension("spiral"), flights: [], landings: [], railings: [] },
  ],
};
const project = { id: "ifc-qa", name: "Edificio d'Ávila" };
const result = await exportIfc(graph, project);
assert.equal(result.exportedCount, 10);
assert.deepEqual(result.omissions.map(({ id }) => id), ["stair"]);
assert.equal(result.simplifiedCount, 6);
const guid = (content, type) => [...content.matchAll(new RegExp("="+type+"\\('([0-3][0-9A-Za-z_$]{21})'", "g"))].map((match) => match[1]);
assert.equal(guid(result.content, "IFCRELVOIDSELEMENT").length, 2);
assert.equal(guid(result.content, "IFCRELFILLSELEMENT").length, 2);
assert.equal(guid(result.content, "IFCFURNITURE").length, 1);
assert.equal(guid(result.content, "IFCSANITARYTERMINAL").length, 1);
assert.equal(guid(result.content, "IFCBUILDINGELEMENTPROXY").length, 1);
const reordered = await exportIfc({ ...graph, elements: [...graph.elements].reverse() }, project);
assert.deepEqual(guid(result.content, "IFCWALL"), guid(reordered.content, "IFCWALL"));
assert.notDeepEqual(guid(result.content, "IFCWALL"), guid((await exportIfc(graph, { ...project, id: "other" })).content, "IFCWALL"));
await assert.rejects(exportIfc({ ...graph, unitsConfirmed: false }, project), /escala/);
await assert.rejects(exportIfc({ ...graph, issues: [{ severity: "blocking" }] }, project), /geometría/);
if (process.argv[2]) await writeFile(process.argv[2], result.content, "ascii");
console.log("IFC4 export: spatial hierarchy, openings, stable IDs, units, and omissions verified.");
