"use client";

import NextImage from "next/image";
import { useCallback, useId, useState } from "react";
import type { GardeningIntent } from "@/lib/gardeningIntent";
import {
  blankFeature, blankPlant, blankStructure, GARDENING_PORTAL_URL, initialPermitDraft, permitSummary,
  sitePlanSvg, validatePermit, type Confirmation, type PermitDraft, type PlantEntry, type SiteFeature, type StructureEntry,
} from "@/lib/gardeningPermit";
import { PLANTING_RULES_URL, type StripMeasurement } from "@/lib/plantingStrip";
import PlantingStripChecker from "./PlantingStripChecker";

const fieldClass = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900";
const buttonClass = "rounded-lg border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-900 disabled:opacity-40";

function Field({ label, value, onChange, number = false, negative = false }: {
  label: string; value: string; onChange: (value: string) => void; number?: boolean; negative?: boolean;
}) {
  return <label className="block space-y-1 text-sm font-medium text-stone-700">
    <span>{label}</span>
    <input className={fieldClass} type={number ? "number" : "text"} min={number && !negative ? 0 : undefined}
      step={number ? "any" : undefined} maxLength={number ? undefined : 250}
      value={value} onChange={(e) => onChange(e.target.value)} />
  </label>;
}

function Confirm({ label, value, onChange }: { label: string; value: Confirmation; onChange: (v: Confirmation) => void }) {
  const id = useId();
  return <div className="space-y-1 text-sm font-medium text-stone-700">
    <label htmlFor={id} className="block">{label}</label>
    <select id={id} className={fieldClass} value={value}
      onChange={(e) => onChange(e.target.value === "yes" ? "yes" : e.target.value === "no" ? "no" : "")}>
      <option value="">Not checked yet</option><option value="yes">Yes</option><option value="no">No</option>
    </select>
  </div>;
}

export default function GardeningPermitBuilder({ intent, location }: { intent: GardeningIntent; location: string }) {
  const [step, setStep] = useState(1);
  const [draft, setDraft] = useState(() => initialPermitDraft(intent));
  const [site, setSite] = useState<StripMeasurement | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const onSiteChange = useCallback((measurement: StripMeasurement) => {
    setSite(measurement);
    setDraft((current) => current.detailsConfirmed || current.featuresReviewed
      ? { ...current, detailsConfirmed: false, featuresReviewed: false } : current);
  }, []);
  function update<K extends keyof PermitDraft>(key: K, value: PermitDraft[K]) {
    setDraft((current) => ({
      ...current, [key]: value,
      ...(key === "detailsConfirmed" ? {} : { detailsConfirmed: false }),
      ...(key === "structures" ? { noStructures: false } : {}),
      ...(["features", "startReference", "sidewalkWidth", "propertyGap", "northDegrees"].includes(key) ? { featuresReviewed: false } : {}),
    }));
    setCopied(false);
  }
  function plant(index: number, patch: Partial<PlantEntry>) {
    update("plants", draft.plants.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  function structure(index: number, patch: Partial<StructureEntry>) {
    update("structures", draft.structures.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  function feature(index: number, patch: Partial<SiteFeature>) {
    update("features", draft.features.map((row, i) => i === index ? { ...row, ...patch } : row));
  }
  const issues = validatePermit(draft, site, intent);
  const summary = permitSummary(draft, site, issues);
  const plan = sitePlanSvg(draft, site, issues);
  const missing = issues.some((issue) => issue.kind === "missing");
  const dataUrl = plan ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(plan.svg)}` : "";
  async function copy() {
    setError("");
    try {
      await navigator.clipboard.writeText(summary);
      setCopied(true);
    } catch {
      setError("Could not copy. Select and copy the application summary below.");
    }
  }
  async function download() {
    if (!plan || missing) return;
    setDownloading(true);
    setError("");
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Could not render the site plan."));
        img.src = dataUrl;
      });
      const canvas = document.createElement("canvas");
      canvas.width = 2000;
      canvas.height = plan.height * 2;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This browser cannot create the site-plan image.");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        (value) => value ? resolve(value) : reject(new Error("Could not export the site plan.")), "image/png",
      ));
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "seattle-gardening-site-plan.png";
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Site-plan download failed.");
    } finally {
      setDownloading(false);
    }
  }

  return <section aria-labelledby="permit-builder-heading" className="mt-6 space-y-5 border-t border-emerald-200 bg-emerald-50/40 p-5 text-stone-900 sm:p-6">
    <header>
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Application preparation · relevant to your request</p>
      <h3 id="permit-builder-heading" className="mt-1 text-2xl font-semibold">Build your gardening permit application</h3>
      <p className="mt-2 text-sm text-stone-600">Prefilled from your request, not verified facts. Confirm the site, design your garden, then download a plan and file it yourself. Nothing is submitted to the City. Your draft stays in this page; leaving or starting another request clears it.</p>
      <a href={PLANTING_RULES_URL} target="_blank" rel="noreferrer" className="mt-2 inline-block text-sm text-emerald-800 underline">Official SDOT rules and application instructions</a>
      {(intent.purpose === "street_trees" || intent.purpose === "rain_garden" || intent.scope === "other_seattle_right_of_way") &&
        <p className="mt-3 rounded-lg bg-amber-100 p-3 text-sm">This project needs additional SDOT review. Street trees, rain gardens and work outside a standard planting strip may use additional or different permits. Prepare a draft here, but confirm the correct process with SDOT before filing.</p>}
    </header>
    <nav aria-label="Permit preparation steps" className="flex flex-wrap gap-2">
      {["Site and measurements", "Garden design", "Review and file"].map((label, i) =>
        <button key={label} type="button" aria-current={step === i + 1 ? "step" : undefined}
          onClick={() => setStep(i + 1)} className={`${buttonClass} ${step === i + 1 ? "bg-emerald-800 !text-white" : "bg-white"}`}>
          {i + 1}. {label}
        </button>)}
    </nav>

    <div hidden={step !== 1}>
      <PlantingStripChecker initialAddress={intent.location || location} onChange={onSiteChange} />
      <button type="button" className={`${buttonClass} mt-4`} onClick={() => setStep(2)}>Continue to garden design</button>
    </div>
    <div hidden={step !== 2} className="space-y-5">
      <p className="text-sm">{site?.confirmed ? `Resident-confirmed strip: ${site.widthFeet} feet. ${site.frontage}` : "Complete the frontage and measured-width step before finalizing the packet."}</p>
      <fieldset className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
        <legend className="px-1 font-semibold">Work area and site conditions</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Work-area length (ft)" number value={draft.length} onChange={(v) => update("length", v)} />
          <Field label="Work-area width from curb face (ft)" number value={draft.width} onChange={(v) => update("width", v)} />
        </div>
        <Field label="Start landmark and direction along the frontage" value={draft.startReference} onChange={(v) => update("startReference", v)} />
        <p className="text-xs text-stone-600">Plan coordinates: x runs from that landmark along the street; y runs from the curb face toward the sidewalk. The work area starts at x=0, y=0. Check the narrowest strip width. Dimensions are not derived from GIS.</p>
        <Field label="Measured sidewalk width (ft)" number value={draft.sidewalkWidth} onChange={(v) => update("sidewalkWidth", v)} />
        <Field label="Property line beyond the outside sidewalk edge (ft; 0 if at edge)" number value={draft.propertyGap} onChange={(v) => update("propertyGap", v)} />
        <Field label="North direction (0–359 degrees clockwise from drawing top)" number value={draft.northDegrees} onChange={(v) => update("northDegrees", v)} />
        <p className="text-xs text-stone-600">Identify the property line onsite; the drawing is not a survey. Do not guess a boundary or compass direction. If uncertain, get SDOT guidance before filing.</p>
        <Confirm label="Is any work area within 30 ft of an intersection?" value={draft.nearIntersection} onChange={(v) => update("nearIntersection", v)} />
        <Confirm label="Is any work area within 10 ft of a driveway?" value={draft.nearDriveway} onChange={(v) => update("nearDriveway", v)} />
        <Confirm label="Is there a parking lane beside the strip?" value={draft.parking} onChange={(v) => update("parking", v)} />
        {draft.parking === "yes" && <>
          <Field label="Reserved curbside landing-strip width (ft; minimum 1.5)" number value={draft.landingWidth} onChange={(v) => update("landingWidth", v)} />
          <label className="flex gap-2 text-sm"><input type="checkbox" checked={draft.landingFlush} onChange={(e) => update("landingFlush", e.target.checked)} />
            The landing strip is flush with the curb, with low groundcover/turf, mulch, or paving; planting groups and structures stay clear.</label>
        </>}
        <Confirm label="Are there existing tree trunks near the planting?" value={draft.trees} onChange={(v) => update("trees", v)} />
        {draft.trees === "yes" && <Field label="Closest new planting to an existing tree trunk (ft; minimum 4)" number value={draft.treeDistance} onChange={(v) => update("treeDistance", v)} />}
      </fieldset>

      <fieldset className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
        <legend className="px-1 font-semibold">Mark existing site features</legend>
        <p className="text-sm text-stone-600">Include nearby tree trunks, driveways, intersections, hydrants and poles, even outside the work area. Negative x/y coordinates locate features before the start landmark or in the street. Coordinates/diameters are resident measurements, not GIS positions. The drawing checks marked obstacles in addition to your minimum-clearance answers.</p>
        {draft.features.map((f, i) => <fieldset key={i} className="space-y-3 rounded-lg border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold">Site feature F{i + 1}</legend>
          <label className="block text-sm font-medium">F{i + 1} feature type
            <select aria-label={`F${i + 1} feature type`} className={fieldClass} value={f.kind} onChange={(e) => feature(i, {
              kind: e.target.value as SiteFeature["kind"], ...(e.target.value === "driveway" ? { y: "0" } : {}),
            })}>
              <option value="tree">Existing tree trunk</option><option value="driveway">Driveway</option>
              <option value="hydrant">Fire hydrant</option><option value="pole">Utility pole</option><option value="intersection">Intersection corner</option>
            </select>
          </label>
          <Field label={`F${i + 1} label / landmark`} value={f.label} onChange={(v) => feature(i, { label: v })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`F${i + 1} x from start (ft)`} number negative value={f.x} onChange={(v) => feature(i, { x: v })} />
            {f.kind !== "driveway" && <Field label={`F${i + 1} y from curb (ft)`} number negative value={f.y} onChange={(v) => feature(i, { y: v })} />}
            {f.kind !== "intersection" && <Field label={`F${i + 1} ${f.kind === "driveway" ? "width along frontage" : "trunk / base diameter"} (ft)`} number value={f.size} onChange={(v) => feature(i, { size: v })} />}
          </div>
          {f.kind === "driveway" && <p className="text-xs">Driveway starts at the curb (y=0) and crosses the strip/sidewalk to the property line.</p>}
          <button type="button" className="text-sm text-red-800 underline" onClick={() => update("features", draft.features.filter((_, n) => n !== i))}>Remove site feature F{i + 1}</button>
        </fieldset>)}
        <button type="button" className={buttonClass} onClick={() => update("features", [...draft.features, blankFeature()])}>Add a site feature</button>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={draft.featuresReviewed} onChange={(e) => update("featuresReviewed", e.target.checked)} />
          I verified the property line, north direction and all nearby features; all trees, driveways, intersection corners, hydrants and poles that could affect this work are marked, or none are present.</label>
      </fieldset>

      <fieldset className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
        <legend className="px-1 font-semibold">Plant list</legend>
        <p className="text-sm text-stone-600">Verify mature heights: at most 36 inches (3 ft), or 30 inches if any work is near an intersection/driveway as defined above. Enter each planting group&apos;s measured footprint, starting at its closest-to-start/curb corner. These are planting areas, not predicted mature canopy shapes. Maintain access and sightlines.</p>
        {draft.plants.map((p, i) => <fieldset key={i} className="space-y-3 rounded-lg border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold">Plant P{i + 1}</legend>
          <Field label={`P${i + 1} plant name / species`} value={p.name} onChange={(v) => plant(i, { name: v })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={`P${i + 1} quantity`} number value={p.quantity} onChange={(v) => plant(i, { quantity: v })} />
            <Field label={`P${i + 1} mature height (inches)`} number value={p.height} onChange={(v) => plant(i, { height: v })} />
            <Field label={`P${i + 1} group point x from start (ft)`} number value={p.x} onChange={(v) => plant(i, { x: v })} />
            <Field label={`P${i + 1} group point y from curb (ft)`} number value={p.y} onChange={(v) => plant(i, { y: v })} />
            <Field label={`P${i + 1} planting-group length (ft)`} number value={p.length} onChange={(v) => plant(i, { length: v })} />
            <Field label={`P${i + 1} planting-group width (ft)`} number value={p.width} onChange={(v) => plant(i, { width: v })} />
          </div>
          <Field label={`P${i + 1} planting location / grouping details`} value={p.placement} onChange={(v) => plant(i, { placement: v })} />
          <button type="button" className="text-sm text-red-800 underline" onClick={() => update("plants", draft.plants.filter((_, n) => n !== i))}>Remove plant P{i + 1}</button>
        </fieldset>)}
        <button type="button" className={buttonClass} onClick={() => update("plants", [...draft.plants, blankPlant()])}>Add a plant group</button>
      </fieldset>

      <fieldset className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
        <legend className="px-1 font-semibold">Raised beds and structures</legend>
        <p className="text-sm text-stone-600">Leave empty if none. Raised beds/planters are screened at 6 ft minimum strip width, 18 in maximum height and 40 ft maximum length. Setbacks: 1 ft sidewalk, 3 ft curb face, 5 ft utilities and 3 ft between beds. No creosote-treated timber; SDOT also discourages other treated lumber. Other fixed objects need SDOT review.</p>
        {!draft.structures.length && <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={draft.noStructures} onChange={(e) => update("noStructures", e.target.checked)} />
          I confirm this plan has no raised beds, planters or other fixed structures.</label>}
        {draft.structures.map((s, i) => <fieldset key={i} className="space-y-3 rounded-lg border border-stone-200 p-3">
          <legend className="px-1 text-sm font-semibold">Structure S{i + 1}</legend>
          <label className="block text-sm font-medium">S{i + 1} type
            <select aria-label={`S${i + 1} type`} className={fieldClass} value={s.kind} onChange={(e) => structure(i, { kind: e.target.value as StructureEntry["kind"] })}>
              <option value="raised_bed">Raised bed</option><option value="planter">Planter (raised-bed screening)</option><option value="other_fixed_object">Other fixed object (SDOT review)</option>
            </select>
          </label>
          <Field label={`S${i + 1} description`} value={s.description} onChange={(v) => structure(i, { description: v })} />
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              ["length", "length (ft)"], ["width", "width (ft)"], ["height", "height (inches)"],
              ["x", "offset x from start (ft)"], ["y", "curb-face setback y (ft)"],
              ["utilityDistance", "minimum utility-structure clearance (ft)"],
            ] as const).map(([key, label]) => <Field key={key} label={`S${i + 1} ${label}`} number value={s[key]} onChange={(v) => structure(i, { [key]: v })} />)}
          </div>
          <Field label={`S${i + 1} material`} value={s.material} onChange={(v) => structure(i, { material: v })} />
          <label className="block text-sm font-medium">S{i + 1} material safety
            <select aria-label={`S${i + 1} material safety`} className={fieldClass} value={s.materialSafety} onChange={(e) => structure(i, { materialSafety: e.target.value as StructureEntry["materialSafety"] })}>
              <option value="">Not verified</option><option value="no_creosote">Verified: no creosote-treated timber</option><option value="creosote">Contains creosote-treated timber</option>
            </select>
          </label>
          <Field label={`S${i + 1} installation location / placement details`} value={s.placement} onChange={(v) => structure(i, { placement: v })} />
          <button type="button" className="text-sm text-red-800 underline" onClick={() => update("structures", draft.structures.filter((_, n) => n !== i))}>Remove structure S{i + 1}</button>
        </fieldset>)}
        <button type="button" className={buttonClass} onClick={() => update("structures", [...draft.structures, blankStructure()])}>Add a bed or structure</button>
      </fieldset>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={draft.called811} onChange={(e) => update("called811", e.target.checked)} className="mt-1" />
        I called 811 and confirmed utility locations; the proposed work does not conflict with utilities or large roots.</label>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={draft.detailsConfirmed} onChange={(e) => update("detailsConfirmed", e.target.checked)} className="mt-1" />
        I reviewed every prefilled entry and verified onsite dimensions, plant heights, placement, clearances, access and sightlines. These are my confirmations, not City verification.</label>
      <button type="button" className={buttonClass} onClick={() => setStep(3)}>Review application and site plan</button>
    </div>

    <div hidden={step !== 3} className="space-y-4">
      <div role="status" className={`rounded-xl border p-4 ${issues.length ? "border-amber-300 bg-amber-50" : "border-emerald-400 bg-emerald-50"}`}>
        <h4 className="font-semibold">{issues.length ? "Not ready to file: complete checks or seek SDOT review" : "Preparation checks complete — ready for your final review"}</h4>
        <p className="mt-1 text-sm">This is not a permit, approval or submitted application. The City may request more information or a revised plan.</p>
        {issues.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">{issues.map((issue, i) => <li key={i}>{issue.message}</li>)}</ul>}
      </div>
      <h4 className="text-lg font-semibold">Your site plan</h4>
      {plan ? <NextImage unoptimized src={dataUrl} width={1000} height={plan.height}
        alt="Generated top-down gardening site plan with property line, sidewalk, strip, curb, street, north arrow, scale, marked features, plant groups, structures, setbacks and rule flags"
        className="h-auto w-full rounded-lg border border-stone-300 bg-white" />
        : <p className="text-sm">Confirm the measured strip width and enter positive work-area dimensions to preview the drawing.</p>}
      <button type="button" className={buttonClass} disabled={!plan || missing || downloading} onClick={() => void download()}>
        {downloading ? "Creating PNG..." : "Download draft site plan (PNG)"}
      </button>
      <p className="text-xs text-stone-600">Download is enabled once required information is complete. Any remaining rule conflicts or specialist-review requirements are printed in the draft; resolve them with SDOT before filing. The PNG is printable and can be attached as your Site Plan.</p>
      <p className="text-xs text-stone-600">Layout follows the conventions in SDOT&apos;s <a className="underline" target="_blank" rel="noreferrer" href="https://www.seattle.gov/documents/Departments/SDOT/Services/Permits/TemplatesAndChecklists/SitePlanCornerFrontageFormFill.pdf">corner-frontage template</a> and <a className="underline" target="_blank" rel="noreferrer" href="https://www.seattle.gov/documents/Departments/SDOT/PublicSpaceManagement/SitePlanMatrix_11x17_Fill.pdf">blank site-plan matrix</a>. This is your generated drawing, not an official City form or a survey.</p>
      <div className="flex items-center justify-between gap-2"><h4 className="font-semibold">Application summary, ready to paste</h4>
        <button type="button" className={buttonClass} onClick={() => void copy()}>{copied ? "Copied" : "Copy application summary"}</button></div>
      <textarea readOnly aria-label="Gardening application summary" value={summary} rows={12} className={`${fieldClass} font-mono`} />
      <div className="space-y-3 rounded-xl bg-white p-4 text-sm">
        <h4 className="text-lg font-semibold">File it yourself in the official portal</h4>
        <ol className="list-decimal space-y-2 pl-5">
          <li>Review the <a href={PLANTING_RULES_URL} target="_blank" rel="noreferrer" className="text-emerald-800 underline">current SDOT instructions</a> and resolve outstanding checks.</li>
          <li>Sign in to the Seattle Services Portal. Under <strong>Create New</strong>, select <strong>Permits-Street Use</strong>, then <strong>Short Term Use</strong> and <strong>Gardening/Planting</strong>.</li>
          <li>Complete the portal&apos;s applicant, property and project questions using your reviewed summary.</li>
          <li>On Attachments, upload your plan with Document Type <strong>Site Plan</strong>. Complete any additional City requirements, review and submit yourself.</li>
        </ol>
        <p>Gardening permits are free when guidelines are met; work outside the planting strip can incur review fees. Never start work based on this screen alone.</p>
        <a href={GARDENING_PORTAL_URL} target="_blank" rel="noreferrer" className="inline-block rounded-lg bg-emerald-800 px-4 py-2 font-semibold text-white">Open Seattle Services Portal — not a submission</a>
      </div>
    </div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
  </section>;
}
