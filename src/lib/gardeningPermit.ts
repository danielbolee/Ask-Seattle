import type { GardeningIntent } from "./gardeningIntent.ts";
import { PLANTING_RULES_URL, type StripMeasurement } from "./plantingStrip.ts";

export const GARDENING_PORTAL_URL = "https://cosaccela.seattle.gov/Portal/welcome.aspx";
export type Confirmation = "" | "yes" | "no";
export type PlantEntry = {
  name: string; quantity: string; height: string; placement: string; x: string; y: string; length: string; width: string;
};
export type SiteFeature = {
  kind: "tree" | "driveway" | "hydrant" | "pole" | "intersection";
  label: string; x: string; y: string; size: string;
};
export type StructureEntry = {
  kind: "raised_bed" | "planter" | "other_fixed_object";
  description: string; length: string; width: string; height: string;
  x: string; y: string; utilityDistance: string; material: string;
  materialSafety: "" | "no_creosote" | "creosote";
  placement: string;
};
export type PermitDraft = {
  length: string; width: string; startReference: string;
  nearIntersection: Confirmation; nearDriveway: Confirmation; parking: Confirmation;
  landingWidth: string; landingFlush: boolean; trees: Confirmation; treeDistance: string;
  called811: boolean; detailsConfirmed: boolean; noStructures: boolean;
  sidewalkWidth: string; propertyGap: string; northDegrees: string; featuresReviewed: boolean;
  plants: PlantEntry[]; structures: StructureEntry[]; features: SiteFeature[];
};
export type PermitIssue = { kind: "missing" | "rule" | "review"; message: string };
const supplied = (value: number | null) => value !== null && Number.isFinite(value) && value >= 0 ? String(value) : "";
export const blankPlant = (): PlantEntry => ({ name: "", quantity: "", height: "", placement: "", x: "", y: "", length: "", width: "" });
export const blankFeature = (): SiteFeature => ({ kind: "tree", label: "", x: "", y: "", size: "" });
export const blankStructure = (): StructureEntry => ({
  kind: "raised_bed", description: "", length: "", width: "", height: "", x: "", y: "",
  utilityDistance: "", material: "", materialSafety: "", placement: "",
});

export function initialPermitDraft(intent: GardeningIntent): PermitDraft {
  return {
    length: supplied(intent.work_area_length_feet), width: supplied(intent.work_area_width_feet),
    startReference: "", nearIntersection: "", nearDriveway: "", parking: "", landingWidth: "",
    landingFlush: false, trees: "", treeDistance: "", called811: false, detailsConfirmed: false, noStructures: false,
    sidewalkWidth: "", propertyGap: "", northDegrees: "", featuresReviewed: false, features: [],
    plants: intent.plants.map((p) => ({
      ...blankPlant(), name: p.name, quantity: supplied(p.quantity), height: supplied(p.mature_height_inches), placement: p.placement,
    })),
    structures: intent.structures.map((s) => ({
      ...blankStructure(), kind: s.kind, description: s.description, length: supplied(s.length_feet),
      width: supplied(s.width_feet), height: supplied(s.height_inches), material: s.material, placement: s.placement,
    })),
  };
}

export function numeric(value: string): number | null {
  const number = Number(value);
  return value.trim() && Number.isFinite(number) ? number : null;
}

type Rect = { x: number; y: number; length: number; width: number };
function rectangle(row: { x: string; y: string; length: string; width: string }): Rect | null {
  const { x, y, length, width } = row;
  if ([x, y, length, width].some((v) => numeric(v) === null) || Number(length) <= 0 || Number(width) <= 0) return null;
  return { x: Number(x), y: Number(y), length: Number(length), width: Number(width) };
}
function rectDistance(a: Rect, b: Rect): number {
  return Math.hypot(
    Math.max(a.x - b.x - b.length, b.x - a.x - a.length, 0),
    Math.max(a.y - b.y - b.width, b.y - a.y - a.width, 0),
  );
}
function featureDistance(rect: Rect, feature: SiteFeature, propertyY: number): number | null {
  const x = numeric(feature.x), y = numeric(feature.y), size = numeric(feature.size);
  if (x === null || y === null || (feature.kind !== "intersection" && (size === null || size <= 0))) return null;
  if (feature.kind === "driveway") return rectDistance(rect, { x, y: 0, length: size!, width: propertyY });
  return Math.max(0, rectDistance(rect, { x, y, length: 0, width: 0 }) - (feature.kind === "intersection" ? 0 : size! / 2));
}

export function validatePermit(
  draft: PermitDraft, site: StripMeasurement | null, intent: GardeningIntent,
): PermitIssue[] {
  const issues: PermitIssue[] = [];
  const add = (kind: PermitIssue["kind"], message: string) => issues.push({ kind, message });
  const minimum = (value: string, limit: number, label: string) => {
    const n = numeric(value);
    if (n === null) add("missing", `${label}: enter a measured value in feet.`);
    else if (n < limit) add("rule", `${label}: must be at least ${limit} feet.`);
  };
  const positive = (value: string, label: string) => {
    const n = numeric(value);
    if (n === null || n <= 0) add("missing", `${label}: enter a positive value.`);
    return n;
  };
  if (!site?.confirmed || !site.location.trim() || !site.frontage.trim() ||
      site.widthFeet === null || !Number.isFinite(site.widthFeet) || site.widthFeet <= 0) {
    add("missing", "Complete the shared frontage checker and confirm a positive onsite strip width.");
  }
  const length = positive(draft.length, "Work-area length");
  const width = positive(draft.width, "Work-area width");
  positive(draft.sidewalkWidth, "Measured sidewalk width in feet");
  minimum(draft.propertyGap, 0, "Property-line distance beyond the outside sidewalk edge");
  const north = numeric(draft.northDegrees);
  if (north === null || north < 0 || north >= 360) add("missing", "Enter the measured north-arrow direction, 0–359 degrees clockwise from the top of the drawing.");
  if (!draft.featuresReviewed) add("missing", "Mark and verify all nearby trees, driveways, intersections, hydrants and poles, or confirm none are present.");
  const propertyY = (site?.widthFeet ?? 0) + (numeric(draft.sidewalkWidth) ?? 0) + (numeric(draft.propertyGap) ?? 0);
  draft.features.forEach((f, i) => {
    if (!f.label.trim() || numeric(f.x) === null || numeric(f.y) === null) add("missing", `Site feature F${i + 1}: enter a label and measured x/y coordinates.`);
    if (f.kind === "driveway" && numeric(f.y) !== null && Number(f.y) !== 0) add("rule", `Site feature F${i + 1}: driveway y must start at the curb face (0).`);
    if (f.kind !== "intersection") positive(f.size, `Site feature F${i + 1} ${f.kind === "driveway" ? "width" : "diameter"} in feet`);
  });
  if (draft.trees === "yes" && !draft.features.some((f) => f.kind === "tree")) add("missing", "Mark the existing tree trunks on the plan.");
  if (draft.trees === "no" && draft.features.some((f) => f.kind === "tree")) add("rule", "Marked trees conflict with the answer that no tree trunks are nearby.");
  if (width !== null && site?.widthFeet && width > site.widthFeet) {
    add("rule", "Work-area width cannot exceed the measured planting-strip width.");
  }
  if (!draft.startReference.trim()) add("missing", "Describe the plan's start landmark and direction along the frontage.");
  for (const [value, label] of [
    [draft.nearIntersection, "whether any work area is within 30 feet of an intersection"],
    [draft.nearDriveway, "whether any work area is within 10 feet of a driveway"],
    [draft.parking, "whether there is a parking lane beside the strip"],
    [draft.trees, "whether there are existing tree trunks near the planting"],
  ]) if (!value) add("missing", `Confirm ${label}.`);
  if (draft.parking === "yes") {
    minimum(draft.landingWidth, 1.5, "Curbside landing-strip width");
    if (!draft.landingFlush) add("missing", "Confirm the curbside landing strip is flush with the curb and uses low groundcover/turf, mulch, or paving.");
    if (numeric(draft.landingWidth) !== null && site?.widthFeet && Number(draft.landingWidth) > site.widthFeet) {
      add("rule", "Landing-strip width cannot exceed the measured strip width.");
    }
  }
  if (draft.trees === "yes") minimum(draft.treeDistance, 4, "Closest new planting to an existing tree trunk");
  if (!draft.called811) add("missing", "Call 811 and confirm utility locations before finalizing this plan or digging.");
  if (!draft.detailsConfirmed) add("missing", "Review and confirm every prefilled plant, structure and dimension against onsite conditions.");
  if (!draft.plants.length) add("missing", "Add the proposed plant list, including quantities and verified mature heights.");
  if (!draft.structures.length && !draft.noStructures) add("missing", "Add proposed structures or explicitly confirm that the plan has none.");
  const maxHeight = draft.nearIntersection === "yes" || draft.nearDriveway === "yes" ? 30 : 36;
  draft.plants.forEach((plant, i) => {
    const label = `Plant P${i + 1}`;
    if (!plant.name.trim() || !plant.placement.trim()) add("missing", `${label}: enter the plant name and planting/group location.`);
    const quantity = positive(plant.quantity, `${label} quantity`);
    if (quantity !== null && !Number.isInteger(quantity)) add("rule", `${label}: quantity must be a whole number.`);
    const height = positive(plant.height, `${label} mature height in inches`);
    if (height !== null && height > maxHeight) add("rule", `${label}: maximum mature height is ${maxHeight} inches${maxHeight === 30 ? " near an intersection or driveway" : " (3 feet)"}.`);
    minimum(plant.x, 0, `${label} group reference point from start`);
    minimum(plant.y, 0, `${label} group reference point from curb`);
    positive(plant.length, `${label} planting-group length in feet`);
    positive(plant.width, `${label} planting-group width in feet`);
    const footprint = rectangle(plant);
    if (footprint && ((length !== null && footprint.x + footprint.length > length) ||
        (width !== null && footprint.y + footprint.width > width))) add("rule", `${label}: the entire planting group must be inside the work area.`);
    if (draft.parking === "yes" && numeric(plant.y) !== null && numeric(draft.landingWidth) !== null &&
        Number(plant.y) < Number(draft.landingWidth)) add("rule", `${label}: keep proposed planting out of the reserved curbside landing strip.`);
    if (footprint) for (const feature of draft.features) {
      const distance = featureDistance(footprint, feature, propertyY);
      if (distance === null) continue;
      if (feature.kind === "tree" && distance < 4) add("rule", `${label}: marked tree ${feature.label} is less than 4 feet from the planting.`);
      if (((feature.kind === "intersection" && distance <= 30) || (feature.kind === "driveway" && distance <= 10)) && height !== null && height > 30) add("rule", `${label}: marked ${feature.kind} requires a maximum mature height of 30 inches.`);
      if (feature.kind === "driveway" && distance === 0) add("rule", `${label}: planting overlaps or touches the marked driveway.`);
    }
  });
  draft.structures.forEach((s, i) => {
    const label = `Structure S${i + 1}`;
    if (!s.description.trim() || !s.material.trim() || !s.placement.trim()) add("missing", `${label}: enter type/details, material and installation location.`);
    const l = positive(s.length, `${label} length in feet`);
    const w = positive(s.width, `${label} width in feet`);
    const h = positive(s.height, `${label} height in inches`);
    minimum(s.x, 0, `${label} offset from start`);
    minimum(s.y, 3, `${label} curb-face setback`);
    minimum(s.utilityDistance, 5, `${label} utility-structure clearance`);
    if (s.materialSafety === "creosote") add("rule", `${label}: creosote-treated timber is not allowed.`);
    else if (s.materialSafety !== "no_creosote") add("missing", `${label}: verify the material contains no creosote-treated timber.`);
    if (site?.widthFeet && w !== null && numeric(s.y) !== null && site.widthFeet - Number(s.y) - w < 1) add("rule", `${label}: leave at least 1 foot to the sidewalk edge.`);
    const footprint = rectangle(s);
    if (footprint) for (const feature of draft.features) {
      const distance = featureDistance(footprint, feature, propertyY);
      if (distance === null) continue;
      if (["hydrant", "pole"].includes(feature.kind) && distance < 5) add("rule", `${label}: marked ${feature.kind} ${feature.label} is less than 5 feet away.`);
      if (feature.kind === "driveway" && distance === 0) add("rule", `${label}: structure overlaps or touches the marked driveway.`);
    }
    if ((length !== null && l !== null && Number(s.x) + l > length) ||
        (width !== null && w !== null && Number(s.y) + w > width)) add("rule", `${label}: the entire structure must fit inside the work area.`);
    if (s.kind !== "other_fixed_object") {
      if (site?.confirmed && site.widthFeet !== null && site.widthFeet < 6) add("rule", `${label}: raised beds/planters require a strip at least 6 feet wide.`);
      if (h !== null && h > 18) add("rule", `${label}: raised-bed height cannot exceed 18 inches.`);
      if (l !== null && l > 40) add("rule", `${label}: raised-bed length cannot exceed 40 feet.`);
    } else add("review", `${label}: ask SDOT to review the proposed fixed object and any additional requirements.`);
  });
  for (let i = 0; i < draft.structures.length; i++) {
    for (let j = i + 1; j < draft.structures.length; j++) {
      const a = rectangle(draft.structures[i]), b = rectangle(draft.structures[j]);
      if (a && b && rectDistance(a, b) < 3) add("rule", `Structures S${i + 1} and S${j + 1}: leave at least 3 feet between beds/fixed objects for access.`);
    }
  }
  if (intent.scope === "other_seattle_right_of_way") add("review", "Gardening outside a planting strip needs SDOT specialist review and may incur a review fee.");
  if (intent.purpose === "street_trees" || intent.purpose === "rain_garden") add("review", "Confirm the street-tree/rain-garden review and correct permit type with SDOT; this builder only screens standard planting-strip rules.");
  return issues;
}

export function permitSummary(draft: PermitDraft, site: StripMeasurement | null, issues: PermitIssue[]): string {
  return [
    "GARDENING / PLANTING APPLICATION PREPARATION — NOT FILED OR APPROVED",
    `Location: ${site?.location || "[confirm address]"}`,
    `Frontage: ${site?.frontage || "[confirm street and side]"}`,
    `Onsite strip width: ${site?.widthFeet ?? "[measure]"} ft (${site?.confirmed ? "resident confirmed" : "not confirmed"}); city inventory is unverified.`,
    `Work area: ${draft.length || "[length]"} ft long × ${draft.width || "[width]"} ft wide, measured from the curb face.`,
    `Start reference / direction: ${draft.startReference || "[required]"}`,
    `Sidewalk width: ${draft.sidewalkWidth || "?"} ft; property line ${draft.propertyGap || "?"} ft beyond outer sidewalk edge (resident identified, not a survey). North: ${draft.northDegrees || "?"} degrees clockwise from drawing top.`,
    `Within 30ft of intersection: ${draft.nearIntersection || "unknown"}; within 10ft of driveway: ${draft.nearDriveway || "unknown"}.`,
    `Parking lane: ${draft.parking || "unknown"}; landing strip: ${draft.landingWidth || "not specified"} ft; flush/suitable surface confirmed: ${draft.landingFlush ? "yes" : "no"}.`,
    `Existing tree trunks nearby: ${draft.trees || "unknown"}; closest new planting: ${draft.treeDistance || "not specified"} ft from trunk.`,
    "PLANTS (group reference points: x from start, y from curb face; all feet):",
    ...draft.plants.map((p, i) => `P${i + 1}: ${p.name || "[plant]"} × ${p.quantity || "?"}; mature height ${p.height || "?"} in; ${p.placement || "[location]"}; planting footprint ${p.length || "?"} × ${p.width || "?"} ft at x=${p.x || "?"}, y=${p.y || "?"}.`),
    "STRUCTURES (x from start; y = curb-face setback; sidewalk clearance uses measured strip width):",
    ...(draft.structures.length ? draft.structures.map((s, i) => `S${i + 1}: ${s.kind.replaceAll("_", " ")} — ${s.description}; ${s.length || "?"} × ${s.width || "?"} ft, ${s.height || "?"} in high; x=${s.x || "?"}, y=${s.y || "?"} ft; utility clearance ${s.utilityDistance || "?"} ft; material ${s.material || "?"} (${s.materialSafety || "unverified"}); ${s.placement || "[installation location]"}.`) : ["No proposed structures."]),
    "EXISTING SITE FEATURES (x/y in feet; tree/utility coordinates are centers; driveway x is start edge at curb):",
    ...(draft.features.length ? draft.features.map((f, i) => `F${i + 1}: ${f.kind} — ${f.label}; x=${f.x}, y=${f.y}; ${f.kind === "driveway" ? "width" : "diameter"}=${f.size || "n/a"} ft.`) : ["None marked."]),
    `Nearby features verified complete: ${draft.featuresReviewed ? "resident confirmed" : "not yet confirmed"}.`,
    `811 / utilities located: ${draft.called811 ? "resident confirmed" : "not yet confirmed"}. All prefills/onsite details reviewed: ${draft.detailsConfirmed ? "yes" : "no"}.`,
    issues.length ? `OUTSTANDING CHECKS:\n${issues.map((i) => `- ${i.message}`).join("\n")}` : "Preparation checks complete. Resident must review and file; this is not City approval.",
    `Rules and current requirements: ${PLANTING_RULES_URL}`,
    `File yourself: ${GARDENING_PORTAL_URL}`,
    'Create New > Permits-Street Use > Short Term Use > Gardening/Planting. Attach the plan with Document Type "Site Plan". Complete applicant/property details and any additional portal requirements.',
  ].join("\n");
}

const xml = (value: string) => value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);

export function sitePlanSvg(draft: PermitDraft, site: StripMeasurement | null, issues: PermitIssue[]) {
  const length = numeric(draft.length), width = numeric(draft.width), strip = site?.widthFeet;
  if (length === null || length <= 0 || width === null || width <= 0 || !strip || !Number.isFinite(strip) || strip <= 0) return null;
  const sidewalk = numeric(draft.sidewalkWidth) ?? 0;
  const propertyY = strip + sidewalk + (numeric(draft.propertyGap) ?? 0);
  const features = draft.features.map((f, index) => ({ ...f, index })).filter((f) => numeric(f.x) !== null && numeric(f.y) !== null &&
    (f.kind === "intersection" || (numeric(f.size) !== null && Number(f.size) > 0)));
  const minX = Math.min(-2, ...features.map((f) => Number(f.x) - (f.kind === "driveway" ? 0 : Number(f.size) / 2)));
  const maxX = Math.max(length + 3, ...features.map((f) => Number(f.x) + Number(f.size || 0)));
  const minY = Math.min(-3, ...features.map((f) => Number(f.y) - Number(f.size || 0) / 2));
  const maxY = Math.max(propertyY + 2, ...features.map((f) => Number(f.y) + Number(f.size || 0) / 2));
  const scale = Math.min(860 / (maxX - minX), 350 / (maxY - minY));
  const px = (x: number) => 70 + (x - minX) * scale;
  const py = (y: number) => 205 + (maxY - y) * scale;
  const bottom = py(0);
  const dimensionNotes: string[] = [];
  const rowsFor = (lines: string[]) => lines.flatMap((line) => {
    const result: string[] = [];
    let remaining = line;
    while (remaining.length > 100) {
      const space = remaining.lastIndexOf(" ", 100);
      const split = space > 0 ? space : 100;
      result.push(remaining.slice(0, split));
      remaining = remaining.slice(split).trimStart();
    }
    return [...result, remaining];
  });
  const summaryRows = rowsFor(permitSummary(draft, site, issues).split("\n"));
  const svg = [
    "",
    '<defs><marker id="dim" markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto-start-reverse"><path d="M6 3L0 0L0 6Z" fill="#425447"/></marker><clipPath id="plan-region"><rect x="60" y="195" width="880" height="365"/></clipPath></defs>',
    '<rect width="100%" height="100%" fill="white"/><g font-family="Arial, sans-serif" fill="#172e26">',
    '<text x="50" y="45" font-size="26" font-weight="bold">Gardening / Planting — site plan draft</text>',
    `<text x="50" y="76" font-size="17">${issues.length ? "OUTSTANDING CHECKS / SDOT REVIEW REQUIRED" : "Prepared for resident review and filing"} — NOT FILED OR APPROVED</text>`,
    `<text x="50" y="108" font-size="16">Work area ${length} ft × ${width} ft; measured strip ${strip} ft.</text>`,
    `<text x="50" y="135" font-size="16">Address: ${xml((site?.location || "Not confirmed").slice(0, 95))}</text>`,
    '<text x="50" y="162" font-size="15">Drawn from resident measurements — NOT A SURVEY. Up = sidewalk; x runs along frontage.</text>',
    `<g clip-path="url(#plan-region)">`,
    `<rect x="${px(minX)}" y="${py(maxY)}" width="${(maxX - minX) * scale}" height="${(maxY - minY) * scale}" fill="#ededed"/>`,
    `<rect x="${px(minX)}" y="${py(maxY)}" width="${(maxX - minX) * scale}" height="${(maxY - propertyY) * scale}" fill="#dfe8e1"/>`,
    `<line x1="${px(minX)}" y1="${py(propertyY)}" x2="${px(maxX)}" y2="${py(propertyY)}" stroke="#333" stroke-width="2" stroke-dasharray="8 4"/>`,
    `<text x="${px(minX) + 5}" y="${py(propertyY) - 6}" font-size="13">PRIVATE PROPERTY / RESIDENT-IDENTIFIED PROPERTY LINE</text>`,
    `<rect x="${px(minX)}" y="${py(strip + sidewalk)}" width="${(maxX - minX) * scale}" height="${sidewalk * scale}" fill="#fafafa" stroke="#888"/>`,
    `<rect x="${px(minX)}" y="${py(strip)}" width="${(maxX - minX) * scale}" height="${strip * scale}" fill="#eff4e9" stroke="#30483c"/>`,
    `<rect x="${px(0)}" y="${py(width)}" width="${length * scale}" height="${width * scale}" fill="#d3eeda" stroke="#146640" stroke-width="2" stroke-dasharray="7 4"/>`,
  ];
  const dimension = (x1: number, y1: number, x2: number, y2: number, label: string, violated = false) => {
    svg.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${violated ? "#b42318" : "#425447"}" stroke-width="1" marker-start="url(#dim)" marker-end="url(#dim)"/><text x="${(x1 + x2) / 2 + 4}" y="${(y1 + y2) / 2 - 4}" font-size="11" fill="${violated ? "#b42318" : "#172e26"}">${xml(label)}</text>`);
  };
  if (draft.parking === "yes" && numeric(draft.landingWidth) !== null) {
    svg.push(`<rect x="${px(minX)}" y="${py(Number(draft.landingWidth))}" width="${(maxX - minX) * scale}" height="${Number(draft.landingWidth) * scale}" fill="#fff0b0" stroke="#9c7d27"/>`);
  }
  for (const f of features) {
    const i = f.index;
    const x = px(Number(f.x)), y = py(Number(f.y));
    if (f.kind === "driveway") {
      svg.push(`<rect x="${x}" y="${py(propertyY)}" width="${Number(f.size) * scale}" height="${propertyY * scale}" fill="#bbb" fill-opacity=".7" stroke="#666"/><text x="${x + 3}" y="${py(strip) + 18}" font-size="12">F${i + 1} driveway</text>`);
    } else {
      const anchor = x > 850 ? "end" : "start";
      svg.push(`<circle cx="${x}" cy="${y}" r="${Math.max(5, Number(f.size || 0) * scale / 2)}" fill="${f.kind === "tree" ? "#559264" : "#777"}" stroke="#333"/><text x="${x > 850 ? x - 9 : x + 9}" y="${y - 8}" text-anchor="${anchor}" font-size="12">F${i + 1}</text>`);
    }
  }
  draft.structures.forEach((s, i) => {
    const rect = rectangle(s);
    if (!rect) return;
    const x = px(rect.x), y = py(rect.y + rect.width), clearance = strip - rect.y - rect.width;
    const invalid = issues.some((issue) => issue.kind !== "missing" && issue.message.includes(`S${i + 1}`));
    svg.push(`<rect x="${x}" y="${y}" width="${rect.length * scale}" height="${rect.width * scale}" fill="${invalid ? "#ffc9c5" : "#e5c7a2"}" stroke="${invalid ? "#b42318" : "#674426"}" stroke-width="2"/><text x="${x + 4}" y="${y + 16}" font-size="13">S${i + 1}</text>`);
    dimension(x, y - 5, px(rect.x + rect.length), y - 5, `L${i + 1}`);
    dimension(x - 5, py(0), x - 5, py(rect.y), `C${i + 1}`, rect.y < 3);
    dimension(px(rect.x + rect.length) + 5, py(rect.y + rect.width), px(rect.x + rect.length) + 5, py(strip), `W${i + 1}`, clearance < 1);
    dimensionNotes.push(`S${i + 1}: L${i + 1} length ${rect.length} ft × width ${rect.width} ft; height ${s.height} in. C${i + 1} curb setback ${rect.y} ft (min 3); W${i + 1} sidewalk ${clearance.toFixed(2)} ft (min 1).`);
    dimensionNotes.push(`S${i + 1}: resident-confirmed minimum utility clearance ${s.utilityDistance || "?"} ft (min 5).`);
    const nearest = features.filter((f) => ["hydrant", "pole"].includes(f.kind))
      .map((f) => ({ f, distance: featureDistance(rect, f, propertyY)! })).sort((a, b) => a.distance - b.distance)[0];
    if (nearest) {
      const { f, distance } = nearest;
      const edgeX = Math.max(rect.x, Math.min(Number(f.x), rect.x + rect.length));
      const edgeY = Math.max(rect.y, Math.min(Number(f.y), rect.y + rect.width));
      svg.push(`<line x1="${px(edgeX)}" y1="${py(edgeY)}" x2="${px(Number(f.x))}" y2="${py(Number(f.y))}" stroke="${distance < 5 ? "#b42318" : "#555"}" stroke-dasharray="3 3"/><text x="${(px(edgeX) + px(Number(f.x))) / 2}" y="${(py(edgeY) + py(Number(f.y))) / 2 - 5}" font-size="11">U${i + 1}</text>`);
      dimensionNotes.push(`U${i + 1}: S${i + 1} to nearest marked utility F${f.index + 1}: ${distance.toFixed(2)} ft clear (min 5; edge-to-edge).`);
    }
  });
  draft.plants.forEach((p, i) => {
    const rect = rectangle(p);
    if (!rect) return;
    const invalid = issues.some((issue) => issue.kind !== "missing" && issue.message.includes(`P${i + 1}`));
    svg.push(`<rect x="${px(rect.x)}" y="${py(rect.y + rect.width)}" width="${rect.length * scale}" height="${rect.width * scale}" fill="${invalid ? "#ffb5b0" : "#80bd88"}" fill-opacity=".7" stroke="#087348"/><text x="${px(rect.x) + 3}" y="${py(rect.y + rect.width) + 14}" font-size="12">P${i + 1}</text>`);
  });
  for (let i = 0; i < draft.structures.length; i++) for (let j = i + 1; j < draft.structures.length; j++) {
    const a = rectangle(draft.structures[i]), b = rectangle(draft.structures[j]);
    if (!a || !b) continue;
    const axis = (startA: number, endA: number, startB: number, endB: number) => endA < startB ? [endA, startB] : endB < startA ? [startA, endB] : [(Math.max(startA, startB) + Math.min(endA, endB)) / 2, (Math.max(startA, startB) + Math.min(endA, endB)) / 2];
    const [ax, bx] = axis(a.x, a.x + a.length, b.x, b.x + b.length), [ay, by] = axis(a.y, a.y + a.width, b.y, b.y + b.width);
    const gap = rectDistance(a, b);
    dimension(px(ax), py(ay), px(bx), py(by), `G${i + 1}-${j + 1}`, gap < 3);
    dimensionNotes.push(`G${i + 1}-${j + 1}: S${i + 1}–S${j + 1} clear gap ${gap.toFixed(2)} ft (minimum 3).`);
  }
  svg.push(`<text x="${px(0) + 8}" y="${py(strip + sidewalk / 2)}" font-size="14">SIDEWALK — ${sidewalk || "?"} ft</text>`);
  if (draft.parking === "yes") svg.push(`<text x="${px(0) + 8}" y="${py(0) - 5}" font-size="12">LANDING ${xml(draft.landingWidth)} ft (minimum 1.5)</text>`);
  svg.push(`<line x1="${px(minX)}" y1="${bottom}" x2="${px(maxX)}" y2="${bottom}" stroke="#444" stroke-width="4"/><text x="${px(minX) + 4}" y="${bottom + 20}" font-size="13">CURB FACE / STREET (street continues; full road width not measured)</text></g>`);
  dimension(px(0), 584, px(length), 584, `Work length ${length} ft`);
  svg.push(`<line x1="945" y1="${py(0)}" x2="945" y2="${py(width)}" stroke="#425447" marker-start="url(#dim)" marker-end="url(#dim)"/><text x="970" y="${(py(0) + py(width)) / 2}" text-anchor="middle" transform="rotate(-90 970 ${(py(0) + py(width)) / 2})" font-size="13">Work width ${width} ft</text>`);
  const north = numeric(draft.northDegrees);
  if (north !== null) {
    const angle = north * Math.PI / 180;
    svg.push(`<g transform="rotate(${north} 900 145)"><path d="M900 114L890 143L900 137L910 143Z" fill="#172e26"/><line x1="900" y1="137" x2="900" y2="170" stroke="#172e26" stroke-width="2"/></g><text x="${900 + Math.sin(angle) * 45}" y="${150 - Math.cos(angle) * 45}" text-anchor="middle" font-size="17">N</text>`);
  }
  const bar = 10 ** Math.floor(Math.log10(140 / scale));
  svg.push(`<line x1="70" y1="625" x2="${70 + bar * scale}" y2="625" stroke="#172e26" stroke-width="4"/><text x="70" y="650" font-size="14">Scale bar: ${bar} feet (do not scale screenshots)</text>`,
    '<text x="50" y="683" font-size="14">Red shapes/labels flag conflicts. Dimensions below include materials, plant list and all review issues.</text>');
  const rows = [...rowsFor(["DIMENSION KEY (feet unless marked inches):", ...dimensionNotes]), "", ...summaryRows];
  const height = 760 + rows.length * 22;
  svg[0] = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="${height}" viewBox="0 0 1000 ${height}">`;
  rows.forEach((row, i) => svg.push(`<text x="50" y="${715 + i * 22}" font-size="15">${xml(row)}</text>`));
  svg.push("</g></svg>");
  return { svg: svg.join(""), height };
}
