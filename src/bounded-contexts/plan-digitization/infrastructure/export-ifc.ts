import { dimensionsOf } from "../domain/canonical/blueprint-adapter";
import type {
  ArchitecturalElement, CanonicalFloorPlanGraph, Point2, Polygon2D,
} from "../domain/canonical/types";
import { validateCanonicalGraph } from "../domain/canonical/validate-graph";
import { IfcStep, label, list, real, text, unset } from "./ifc-step";

export interface IfcExport {
  content: string;
  exportedCount: number;
  omissions: { id: string; kind: ArchitecturalElement["kind"]; reason: string }[];
  simplifiedCount: number;
}

const positive = (value: number | null): value is number =>
  value !== null && Number.isFinite(value) && value > 0;

function rectangle(x: number, y: number, length: number, width: number, dx = 1, dy = 0): Polygon2D {
  return {
    outer: [[0, -width / 2], [length, -width / 2], [length, width / 2], [0, width / 2]]
      .map(([a, b]) => [x + a * dx - b * dy, y + a * dy + b * dx]),
    holes: [],
  };
}

function oriented(ring: Point2[], ccw: boolean): Point2[] {
  const doubleArea = ring.reduce((sum, a, index) => {
    const b = ring[(index + 1) % ring.length];
    return sum + a[0] * b[1] - b[0] * a[1];
  }, 0);
  return (doubleArea > 0) === ccw ? ring : [...ring].reverse();
}

interface IfcStorey {
  entity: string;
  placement: string;
  elements: string[];
  spaces: string[];
}

interface IfcWall {
  entity: string;
  placement: string;
  start: Point2;
  dx: number;
  dy: number;
  length: number;
  thickness: number;
  height: number;
}

const fixtureClasses = new Map<string, readonly [string, string, string]>([
  ["chair", ["IFCFURNITURE", "Silla", ".CHAIR."]],
  ["table", ["IFCFURNITURE", "Mesa", ".TABLE."]],
  ["bed", ["IFCFURNITURE", "Cama", ".BED."]],
  ["sofa", ["IFCFURNITURE", "Sofá", ".SOFA."]],
  ["cabinet", ["IFCFURNITURE", "Armario", ".NOTDEFINED."]],
  ["bench", ["IFCFURNITURE", "Banco", ".NOTDEFINED."]],
  ["sink", ["IFCSANITARYTERMINAL", "Lavabo", ".SINK."]],
  ["toilet", ["IFCSANITARYTERMINAL", "Inodoro", ".TOILETPAN."]],
  ["bathtub", ["IFCSANITARYTERMINAL", "Bañera", ".BATH."]],
  ["plant", ["IFCBUILDINGELEMENTPROXY", "Planta", ".NOTDEFINED."]],
  ["vehicle", ["IFCBUILDINGELEMENTPROXY", "Vehículo", ".NOTDEFINED."]],
]);

/** Export the same metre-based, Z-up graph used to prepare the Ark viewer.
 * Geometry beyond this IFC4 subset is reported instead of being fabricated.
 */
export async function exportIfc(
  graph: CanonicalFloorPlanGraph,
  project: { id: string; name: string },
): Promise<IfcExport> {
  if (!graph.unitsConfirmed || graph.levels.length === 0)
    throw new Error("Confirma la escala y los niveles antes de exportar a IFC.");
  if (graph.issues.some(({ severity }) => severity === "blocking"))
    throw new Error("Resuelve los problemas de geometría del modelo antes de exportar a IFC.");
  validateCanonicalGraph(graph);
  const ifc = new IfcStep(project.id);
  const point = (...coords: number[]) => ifc.entity("IFCCARTESIANPOINT", list(coords.map(real)));
  const origin = ifc.entity("IFCAXIS2PLACEMENT3D", point(0, 0, 0), unset, unset);
  const zAxis = ifc.entity("IFCDIRECTION", "(0.,0.,1.)");
  const model = ifc.entity("IFCGEOMETRICREPRESENTATIONCONTEXT", unset, "'Model'", "3", "0.000001", origin, unset);
  const body = ifc.entity("IFCGEOMETRICREPRESENTATIONSUBCONTEXT", "'Body'", "'Model'", "*", "*", "*", "*", model, unset, ".MODEL_VIEW.", unset);
  const planAxis = ifc.entity("IFCAXIS2PLACEMENT2D", point(0, 0), unset);
  const plan = ifc.entity("IFCGEOMETRICREPRESENTATIONCONTEXT", unset, "'Plan'", "2", "0.000001", planAxis, unset);
  const footprint = ifc.entity("IFCGEOMETRICREPRESENTATIONSUBCONTEXT", "'FootPrint'", "'Plan'", "*", "*", "*", "*", plan, unset, ".PLAN_VIEW.", unset);
  const units = ifc.entity("IFCUNITASSIGNMENT", list([
    ifc.entity("IFCSIUNIT", "*", ".LENGTHUNIT.", unset, ".METRE."),
    ifc.entity("IFCSIUNIT", "*", ".AREAUNIT.", unset, ".SQUARE_METRE."),
    ifc.entity("IFCSIUNIT", "*", ".VOLUMEUNIT.", unset, ".CUBIC_METRE."),
    ifc.entity("IFCSIUNIT", "*", ".PLANEANGLEUNIT.", unset, ".RADIAN."),
  ]));
  const projectName = label(project.name || "Proyecto Ark");
  const projectRef = ifc.root("IFCPROJECT", ["project"], projectName, unset, unset, unset, unset, list([model, plan]), units);
  const place = (parent: string, z = 0) => ifc.entity("IFCLOCALPLACEMENT", parent, z === 0
    ? origin
    : ifc.entity("IFCAXIS2PLACEMENT3D", point(0, 0, z), unset, unset));
  const sitePlacement = place(unset);
  const buildingPlacement = place(sitePlacement);
  const site = ifc.root("IFCSITE", ["site"], "'Emplazamiento'", unset, unset, sitePlacement, unset, unset, ".ELEMENT.", unset, unset, unset, unset, unset);
  const building = ifc.root("IFCBUILDING", ["building"], projectName, unset, unset, buildingPlacement, unset, unset, ".ELEMENT.", unset, unset, unset);
  const aggregate = (key: string[], parent: string, children: string[]) => {
    if (children.length) ifc.root("IFCRELAGGREGATES", key, unset, unset, parent, list(children));
  };
  aggregate(["project-site"], projectRef, [site]);
  aggregate(["site-building"], site, [building]);

  const storeys = new Map<string, IfcStorey>();
  for (const level of graph.levels) {
    const elevation = level.elevation.value;
    if (elevation === null) throw new Error("Hay niveles sin cota definida.");
    const placement = place(buildingPlacement, elevation);
    const entity = ifc.root("IFCBUILDINGSTOREY", [level.id], label(level.name), unset, unset, placement, unset, unset, ".ELEMENT.", real(elevation));
    storeys.set(level.id, { entity, placement, elements: [], spaces: [] });
  }
  aggregate(["building-storeys"], building, [...storeys.values()].map(({ entity }) => entity));

  const polyline = (ring: Point2[]) => {
    const vertices = ring.map((p) => point(...p));
    return ifc.entity("IFCPOLYLINE", list([...vertices, vertices[0]]));
  };
  const shape = (context: string, name: string, type: string, items: string[]) =>
    ifc.entity("IFCPRODUCTDEFINITIONSHAPE", unset, unset, list([
      ifc.entity("IFCSHAPEREPRESENTATION", context, text(name), text(type), list(items)),
    ]));
  const extrude = (polygon: Polygon2D, height: number) => {
    const outer = polyline(oriented(polygon.outer, true));
    const holes = polygon.holes.map((hole) => polyline(oriented(hole, false)));
    const profile = holes.length
      ? ifc.entity("IFCARBITRARYPROFILEDEFWITHVOIDS", ".AREA.", unset, outer, list(holes))
      : ifc.entity("IFCARBITRARYCLOSEDPROFILEDEF", ".AREA.", unset, outer);
    return shape(body, "Body", "SweptSolid", [ifc.entity("IFCEXTRUDEDAREASOLID", profile, origin, zAxis, real(height))]);
  };
  const exportResult: Omit<IfcExport, "content"> = { exportedCount: 0, omissions: [], simplifiedCount: 0 };
  const omit = (e: ArchitecturalElement, reason: string) =>
    exportResult.omissions.push({ id: e.id, kind: e.kind, reason });
  function evidence(e: ArchitecturalElement, product: string, simplified = false) {
    const dimensions = dimensionsOf(e);
    const properties: [string, string][] = [
      ["ArkId", e.id],
      ["ReviewStatus", e.status],
      ["SourceKind", graph.sourceKind],
      ["SourceReferences", JSON.stringify(e.evidence)],
      ["DimensionEvidence", JSON.stringify(dimensions)],
    ];
    if (e.kind === "furniture") {
      properties.push(["Category", e.category]);
      if (e.catalogId) properties.push(["CatalogId", e.catalogId]);
    }
    if (simplified) properties.push(["GeometryDetail", e.kind === "space" ? "2D footprint" : "Simplified envelope"]);
    const values = properties.map(([name, value]) =>
      ifc.entity("IFCPROPERTYSINGLEVALUE", label(name), unset, "IFCTEXT(" + text(value) + ")", unset));
    const pset = ifc.root("IFCPROPERTYSET", [e.id], "'Ark_Reconstruction'", unset, list(values));
    ifc.root("IFCRELDEFINESBYPROPERTIES", [e.id], unset, unset, list([product]), pset);
    exportResult.exportedCount++;
    if (simplified) exportResult.simplifiedCount++;
  }
  const walls = new Map<string, IfcWall>();
  for (const e of graph.elements) {
    if (e.kind !== "wall") continue;
    const axis = e.axis[0], section = e.sections[0];
    if (axis.kind !== "line" || e.axis.length !== 1 || e.sections.length !== 1 ||
      !positive(section.height.value) || !positive(section.thickness.value)) {
      omit(e, "Muro curvo, variable o sin dimensiones suficientes.");
      continue;
    }
    const storey = storeys.get(e.levelId)!;
    const [x, y] = axis.start;
    const length = Math.hypot(axis.end[0] - x, axis.end[1] - y);
    const dx = (axis.end[0] - x) / length, dy = (axis.end[1] - y) / length;
    const thickness = section.thickness.value, height = section.height.value;
    const placement = place(storey.placement);
    const entity = ifc.root("IFCWALL", [e.id], "'Muro'", unset, unset, placement,
      extrude(rectangle(x, y, length, thickness, dx, dy), height), unset, ".NOTDEFINED.");
    storey.elements.push(entity);
    walls.set(e.id, { entity, placement, start: axis.start, length, dx, dy, thickness, height });
    evidence(e, entity);
  }

  for (const e of graph.elements) {
    if (e.kind === "wall") continue;
    const storey = storeys.get(e.levelId)!;
    if (e.kind === "door" || e.kind === "window") {
      const host = walls.get(e.hostWallId);
      const width = e.width.value, height = e.height.value, sill = e.sillHeight.value;
      const offset = e.positionOnWall - (width ?? 0) / 2;
      if (!host || !positive(width) || !positive(height) || sill === null || sill < 0 ||
        offset < -0.02 || offset + width > host.length + 0.02 || sill + height > host.height + 0.02) {
        omit(e, "Vano sin muro exportable o con medidas incompatibles.");
        continue;
      }
      const { dx, dy } = host;
      const x = host.start[0] + offset * dx, y = host.start[1] + offset * dy;
      const openingPlacement = place(host.placement, sill);
      const opening = ifc.root("IFCOPENINGELEMENT", [e.id], "'Vano'", unset, unset, openingPlacement,
        extrude(rectangle(x, y, width, host.thickness + 0.002, dx, dy), height), unset, ".OPENING.");
      ifc.root("IFCRELVOIDSELEMENT", [e.id], unset, unset, host.entity, opening);
      const isDoor = e.kind === "door";
      const product = ifc.root(isDoor ? "IFCDOOR" : "IFCWINDOW", [e.id],
        isDoor ? "'Puerta'" : "'Ventana'", unset, unset, place(openingPlacement),
        extrude(rectangle(x, y, width, Math.min(0.05, host.thickness), dx, dy), height),
        unset, real(height), real(width), isDoor ? ".DOOR." : ".WINDOW.", ".NOTDEFINED.", unset);
      ifc.root("IFCRELFILLSELEMENT", [e.id], unset, unset, opening, product);
      storey.elements.push(product);
      evidence(e, product, true);
      continue;
    }
    if (e.kind === "space") {
      if (!e.footprint) {
        omit(e, "Ambiente sin contorno cerrado.");
        continue;
      }
      const representation = shape(footprint, "FootPrint", "GeometricCurveSet", [
        ifc.entity("IFCGEOMETRICCURVESET", list([e.footprint.outer, ...e.footprint.holes].map(polyline))),
      ]);
      const space = ifc.root("IFCSPACE", [e.id], label(e.name.value || "Ambiente"), unset, unset,
        place(storey.placement), representation, unset, ".ELEMENT.", ".NOTDEFINED.", unset);
      storey.spaces.push(space);
      evidence(e, space, true);
      continue;
    }
    if (e.kind !== "column" && e.kind !== "slab" && e.kind !== "roof" && e.kind !== "furniture") {
      omit(e, "La exportación IFC aún no incluye esta categoría.");
      continue;
    }
    const surface = e.kind === "slab" || e.kind === "roof" ? e : undefined;
    const depth = "height" in e ? e.height.value : e.thickness.value;
    const top = surface ? surface.elevation.value : 0;
    if (!positive(depth) || top === null || (surface?.slope.value && surface.slope.value.some((v) => v !== 0))) {
      omit(e, "Falta una dimensión o el elemento requiere geometría inclinada.");
      continue;
    }
    const types = {
      column: ["IFCCOLUMN", "Columna", ".COLUMN."],
      slab: ["IFCSLAB", "Losa", ".FLOOR."],
      roof: ["IFCROOF", "Cubierta", e.kind === "roof" && e.slope.value ? ".FLAT_ROOF." : ".NOTDEFINED."],
    } as const;
    const type = e.kind === "furniture"
      ? fixtureClasses.get(e.category) ?? ["IFCBUILDINGELEMENTPROXY", "Objeto del plano", ".NOTDEFINED."]
      : types[e.kind];
    const z = e.kind === "slab" ? top - depth : top;
    const product = ifc.root(type[0], [e.id], label(type[1]), unset, unset, place(storey.placement, z),
      extrude(e.footprint, depth), unset, type[2]);
    storey.elements.push(product);
    evidence(e, product, e.kind === "furniture");
  }

  if (exportResult.exportedCount === 0) throw new Error("El modelo no contiene elementos exportables a IFC.");
  for (const [id, storey] of storeys) {
    aggregate(["storey-spaces", id], storey.entity, storey.spaces);
    if (storey.elements.length)
      ifc.root("IFCRELCONTAINEDINSPATIALSTRUCTURE", [id], unset, unset, list(storey.elements), storey.entity);
  }
  return { ...exportResult, content: await ifc.serialize() };
}
