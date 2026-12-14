import { test } from "node:test";
import assert from "node:assert/strict";
import { GardeningIntentSchema, gardeningIntentForPlan, type GardeningIntent } from "./gardeningIntent.ts";
import { PlanSchema } from "./schema.ts";
import { initialPermitDraft, permitSummary, sitePlanSvg, validatePermit, type PermitDraft } from "./gardeningPermit.ts";
import type { StripMeasurement } from "./plantingStrip.ts";

const intent: GardeningIntent = {
  scope: "seattle_planting_strip", purpose: "raised_beds", explicit_request: true,
  evidence: "I want a raised bed in the strip between the sidewalk and street",
  location: "10th Ave & E Pine St, Seattle", work_area_length_feet: null, work_area_width_feet: null,
  plants: [], structures: [],
};
const site: StripMeasurement = { location: intent.location, frontage: "North side of E Pine", widthFeet: 6, confirmed: true };
function valid(): PermitDraft {
  return {
    length: "60", width: "6", startReference: "From the east driveway edge toward 11th Ave",
    nearIntersection: "yes", nearDriveway: "no", parking: "yes", landingWidth: "1.5",
    landingFlush: true, trees: "yes", treeDistance: "4", called811: true, detailsConfirmed: true, noStructures: false,
    sidewalkWidth: "5", propertyGap: "0", northDegrees: "0", featuresReviewed: true,
    features: [{ kind: "tree", label: "Existing street tree beyond work area", x: "65", y: "6", size: "1" }],
    plants: [{ name: "Herbs", quantity: "3", height: "30", placement: "Inside bed S1", x: "2", y: "4", length: "1", width: "1" }],
    structures: [{
      kind: "raised_bed", description: "Herb bed", length: "8", width: "2", height: "18",
      x: "1", y: "3", utilityDistance: "5", material: "Untreated cedar", materialSafety: "no_creosote",
      placement: "Long edge parallel to the street",
    }],
  };
}
const messages = (draft: PermitDraft, measurement: StripMeasurement | null = site, context = intent) =>
  validatePermit(draft, measurement, context).map((issue) => issue.message).join("\n");

test("multilingual structured classifier fixtures gate public planting, not private or unrelated requests", () => {
  // These test the schema/decision contract, not live model classification accuracy.
  const examples: [string, GardeningIntent["scope"], GardeningIntent["purpose"], boolean][] = [
    ["I want raised beds in the public planting strip", "seattle_planting_strip", "raised_beds", true],
    ["Quiero plantar flores entre la acera y la calle", "seattle_planting_strip", "garden", true],
    ["我想在人行道和马路之间的公共绿化带种菜", "seattle_planting_strip", "garden", true],
    ["Plant a street tree in the strip", "seattle_planting_strip", "street_trees", true],
    ["Rain garden in the public planting strip", "seattle_planting_strip", "rain_garden", true],
    ["Garden in undeveloped Seattle public right-of-way", "other_seattle_right_of_way", "garden", true],
    ["Raised beds in my back yard", "private_property", "raised_beds", false],
    ["Quiero un huerto en mi patio privado", "private_property", "garden", false],
    ["我想在自家后院种菜", "private_property", "garden", false],
    ["Garden near the road", "uncertain", "garden", false],
    ["Pothole on Pine", "unrelated", "complaint_or_other", false],
    ["South Lake Union needs basketball courts", "unrelated", "complaint_or_other", false],
    ["My landlord kept my deposit", "unrelated", "complaint_or_other", false],
    ["Neighbor's tree blocks the sidewalk", "seattle_planting_strip", "complaint_or_other", false],
  ];
  for (const [evidence, scope, purpose, show] of examples) {
    const candidate = GardeningIntentSchema.parse({ ...intent, evidence, scope, purpose });
    assert.equal(Boolean(gardeningIntentForPlan(candidate, false, "ask")), show, evidence);
  }
});

test("gating fails closed for missing evidence, ambiguity, malformed output, emergencies and disputes", () => {
  for (const candidate of [undefined, {}, { ...intent, scope: "public" }, { ...intent, evidence: " " }, { ...intent, explicit_request: false }, { ...intent, plants: "herbs" }]) {
    assert.equal(gardeningIntentForPlan(candidate, false, "ask"), null);
  }
  assert.equal(gardeningIntentForPlan(intent, true, "ask"), null);
  assert.equal(gardeningIntentForPlan(intent, false, "business"), null);
  assert.equal(gardeningIntentForPlan(intent, false, "neighbor"), null);
  const plan = {
    gardening: intent, queries: ["Seattle gardening permit", "Seattle site plan"], issue_type: "ask",
    possible_emergency: false, city_category: "none", business_category: "none", business_name: "",
    neighbor_topic: "none", ask_topic: "planting strips", ask_area: "Capitol Hill", topic_query: "Seattle planting strips", map_query: intent.location,
  };
  assert.equal(PlanSchema.safeParse(plan).success, true);
  assert.equal(PlanSchema.safeParse({ ...plan, gardening: undefined }).success, false);
});

test("prefills preserve supplied details but never invent measurements, materials or confirmations", () => {
  const draft = initialPermitDraft({ ...intent, plants: [{ name: "Herbs", quantity: null, mature_height_inches: null, placement: "" }],
    structures: [{ kind: "raised_bed", description: "Bed", length_feet: 8, width_feet: null, height_inches: null, material: "", placement: "" }] });
  assert.equal(draft.structures[0].length, "8");
  assert.equal(draft.structures[0].width, "");
  assert.equal(draft.plants[0].height, "");
  assert.equal(draft.detailsConfirmed, false);
  assert.match(messages(draft, null), /confirm a positive onsite strip width/);
});

test("a complete plan accepts exact published thresholds but not a just-narrower raised-bed strip", () => {
  assert.deepEqual(validatePermit(valid(), site, intent), []);
  const d = valid();
  d.structures[0].length = "40";
  assert.deepEqual(validatePermit(d, site, intent), []);
  d.width = "5.999";
  d.structures[0].width = "1.999";
  assert.match(messages(d, { ...site, widthFeet: 5.999 }), /strip at least 6 feet/);
  assert.match(messages(valid(), { ...site, confirmed: false }), /Complete the shared frontage/);
});

test("plant-height limits change near driveways/intersections and unknown conditions block completion", () => {
  const d = valid();
  d.plants[0].height = "30.001";
  assert.match(messages(d), /maximum mature height is 30/);
  d.nearIntersection = "no";
  d.nearDriveway = "yes";
  assert.match(messages(d), /maximum mature height is 30/);
  d.nearDriveway = "no";
  d.plants[0].height = "36";
  assert.equal(messages(d), "");
  d.plants[0].height = "36.001";
  assert.match(messages(d), /maximum mature height is 36/);
  d.nearIntersection = "";
  assert.match(messages(d), /Confirm whether any work area is within 30 feet/);
});

test("checks tree clearance, parking landing width/surface, and 811 without conflating strip widths", () => {
  const d = valid();
  d.treeDistance = "3.999";
  d.landingWidth = "1.499";
  d.landingFlush = false;
  d.called811 = false;
  const errors = messages(d);
  assert.match(errors, /at least 4 feet/);
  assert.match(errors, /at least 1.5 feet/);
  assert.match(errors, /flush with the curb/);
  assert.match(errors, /Call 811/);
  d.treeDistance = "4"; d.landingWidth = "1.5"; d.landingFlush = true; d.called811 = true;
  assert.equal(messages(d), "");
});

test("checks raised-bed size, all fixed-object setbacks, creosote and bed-to-bed gaps", () => {
  const d = valid();
  Object.assign(d.structures[0], { length: "40.001", height: "18.001", y: "2.999", width: "2.002", utilityDistance: "4.999", materialSafety: "creosote" });
  const errors = messages(d);
  for (const pattern of [/40 feet/, /18 inches/, /curb-face setback/, /1 foot to the sidewalk/, /utility-structure clearance/, /creosote-treated/]) assert.match(errors, pattern);
  const gaps = valid();
  gaps.structures.push({ ...gaps.structures[0], x: "12" });
  assert.equal(messages(gaps), "");
  gaps.structures[1].x = "11.999";
  assert.match(messages(gaps), /at least 3 feet between/);
});

test("requires complete plant/structure details, no-structure confirmation, and keeps all placements inside work area", () => {
  const d = valid();
  d.structures = [];
  assert.match(messages(d), /explicitly confirm that the plan has none/);
  d.noStructures = true;
  assert.equal(messages(d), "");
  d.plants[0].x = "61";
  d.plants[0].y = "1";
  d.plants[0].quantity = "1.5";
  assert.match(messages(d), /inside the work area/);
  assert.match(messages(d), /reserved curbside landing/);
  assert.match(messages(d), /whole number/);
  d.width = "Infinity";
  assert.match(messages(d), /Work-area width: enter a positive value/);
});

test("tree/rain-garden/other ROW projects stay specialist-review drafts", () => {
  for (const context of [{ ...intent, purpose: "street_trees" as const }, { ...intent, purpose: "rain_garden" as const }, { ...intent, scope: "other_seattle_right_of_way" as const }]) {
    assert.ok(validatePermit(valid(), site, context).some((issue) => issue.kind === "review"));
  }
});

test("site-plan output carries measured dimensions, placements, plant list and warnings, with escaped resident text", () => {
  const d = valid();
  d.plants[0].name = '<script>alert("x")</script> & herbs';
  const issues = validatePermit(d, site, intent);
  const plan = sitePlanSvg(d, site, issues);
  assert.ok(plan);
  assert.match(plan.svg, /&lt;script&gt;/);
  assert.ok(!plan.svg.includes("<script>"));
  assert.match(plan.svg, /Work area 60 ft × 6 ft; measured strip 6 ft/);
  assert.match(plan.svg, /S1/);
  assert.match(plan.svg, /P1/);
  assert.match(plan.svg, /PROPERTY LINE/);
  assert.match(plan.svg, /SIDEWALK/);
  assert.match(plan.svg, /CURB FACE/);
  assert.match(plan.svg, /Scale bar/);
  assert.match(plan.svg, /NOT A SURVEY/);
  assert.match(permitSummary(d, site, issues), /NOT FILED OR APPROVED/);
  assert.match(permitSummary(d, site, issues), /Document Type "Site Plan"/);
  d.structures[0].height = "19";
  const conflict = sitePlanSvg(d, site, validatePermit(d, site, intent));
  assert.match(conflict!.svg, /OUTSTANDING CHECKS/);
  assert.match(conflict!.svg, /cannot exceed 18 inches/);
  assert.equal(sitePlanSvg(d, null, issues), null);
});

test("marked trees, driveways and utilities enforce actual footprint clearances and sightline limits", () => {
  const d = valid();
  d.nearIntersection = "no";
  d.nearDriveway = "no";
  d.plants[0].height = "36";
  d.features = [
    { kind: "tree", label: "Tree beside bed", x: "6", y: "4", size: "1" },
    { kind: "hydrant", label: "Hydrant", x: "10", y: "4", size: "0.5" },
    { kind: "driveway", label: "Driveway", x: "3", y: "0", size: "2" },
    { kind: "intersection", label: "Corner", x: "-28", y: "4", size: "" },
  ];
  const errors = messages(d);
  assert.match(errors, /marked tree.*less than 4 feet/);
  assert.match(errors, /marked hydrant.*less than 5 feet/);
  assert.match(errors, /marked driveway requires.*30 inches/);
  assert.match(errors, /marked intersection requires.*30 inches/);
  assert.match(errors, /overlaps or touches the marked driveway/);
  const plan = sitePlanSvg(d, site, validatePermit(d, site, intent));
  assert.ok(plan);
  assert.match(plan.svg, /OUTSTANDING CHECKS/);
  assert.match(plan.svg, /clearance.*min 5/);
  d.featuresReviewed = false;
  assert.match(messages(d), /Mark and verify all nearby/);
});
