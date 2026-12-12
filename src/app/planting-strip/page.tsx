"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRef, useState } from "react";
import {
  isSeattlePoint, PLANTING_RULES_URL, screenMeasuredWidth, SIDEWALKS_URL,
  type FrontageLookup, type StripLocation,
} from "@/lib/plantingStrip";

const StripMap = dynamic(() => import("@/components/PlantingStripMap"), {
  ssr: false,
  loading: () => <p role="status" className="p-6">Loading frontage map...</p>,
});
const inputClass = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-stone-900";
const linkClass = "text-emerald-800 underline underline-offset-2";
const initialCenter: StripLocation = { lat: 47.6062, lng: -122.3321, label: "Seattle" };

export default function PlantingStripPage() {
  const [address, setAddress] = useState("");
  const [locations, setLocations] = useState<StripLocation[]>([]);
  const [center, setCenter] = useState(initialCenter);
  const [located, setLocated] = useState(false);
  const [lookup, setLookup] = useState<FrontageLookup | null>(null);
  const [selected, setSelected] = useState<number | "manual" | null>(null);
  const [manualFrontage, setManualFrontage] = useState("");
  const [frontageConfirmed, setFrontageConfirmed] = useState(false);
  const [measured, setMeasured] = useState("");
  const [measurementConfirmed, setMeasurementConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);

  function resetMeasurement() {
    setFrontageConfirmed(false);
    setMeasured("");
    setMeasurementConfirmed(false);
  }

  function selectFrontage(id: number | "manual") {
    setSelected(id);
    resetMeasurement();
  }

  async function search() {
    if (!address.trim() || busy) return;
    const current = ++generation.current;
    setBusy(true);
    setError("");
    setLocations([]);
    setLookup(null);
    setSelected(null);
    setLocated(false);
    resetMeasurement();
    try {
      const response = await fetch(`/api/planting-strip?${new URLSearchParams({ address })}`);
      const data: { locations?: StripLocation[]; error?: string } = await response.json();
      if (!response.ok || !data.locations) throw new Error(data.error ?? "Address lookup failed.");
      if (current !== generation.current) return;
      setLocations(data.locations);
      if (!data.locations.length) setError("No precise Seattle address found. Try a full address or intersection, or choose the location on the map.");
    } catch (err) {
      if (current === generation.current) setError(err instanceof Error ? err.message : "Address lookup failed.");
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }

  async function locate(location: StripLocation) {
    if (!isSeattlePoint(location.lat, location.lng)) {
      setError("Choose a location within Seattle.");
      return;
    }
    const current = ++generation.current;
    setCenter(location);
    setLocated(true);
    setLocations([]);
    setLookup(null);
    setSelected(null);
    resetMeasurement();
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/planting-strip?${new URLSearchParams({
        lat: String(location.lat), lng: String(location.lng),
      })}`);
      const data: FrontageLookup & { error?: string } = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Frontage lookup failed.");
      if (current === generation.current) setLookup(data);
    } catch (err) {
      if (current === generation.current) setError(err instanceof Error ? err.message : "Frontage lookup failed.");
    } finally {
      if (current === generation.current) setBusy(false);
    }
  }

  const frontage = lookup?.frontages.find((item) => item.id === selected);
  const identifiable = located && (Boolean(frontage) || (selected === "manual" && Boolean(manualFrontage.trim())));
  const screen = screenMeasuredWidth(measured, identifiable && frontageConfirmed, measurementConfirmed);
  const headline = screen === "below-minimum"
    ? "Does not meet the 6-foot raised-bed width minimum"
    : screen === "potentially-eligible"
      ? "Potentially width-eligible - not approved"
      : "Measurement required";

  return (
    <main className="min-h-dvh bg-[#faf8f4] px-5 py-10 text-stone-900">
      <div className="mx-auto max-w-3xl space-y-6">
        <nav className="flex flex-wrap gap-5 text-sm" aria-label="Site">
          <Link href="/" className={linkClass}>Who do I tell?</Link>
          <Link href="/map" className={linkClass}>Map of reports</Link>
        </nav>
        <header>
          <p className="font-medium text-emerald-800">Seattle planting strips</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Room for a raised bed?</h1>
          <p className="mt-3 text-stone-600">Find your frontage, inspect the city inventory, and screen an onsite strip-width measurement against SDOT&apos;s 6-foot minimum. This is not a permit or city approval.</p>
        </header>

        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5" aria-labelledby="location-heading">
          <h2 id="location-heading" className="text-xl font-semibold">1. Find your location</h2>
          <form onSubmit={(event) => { event.preventDefault(); void search(); }} className="space-y-3">
            <label htmlFor="strip-address" className="block text-sm font-medium">Seattle address or intersection</label>
            <input id="strip-address" value={address} maxLength={250}
              onChange={(event) => {
                setAddress(event.target.value);
                ++generation.current;
                setBusy(false);
                setLocations([]);
                setLookup(null);
                setLocated(false);
                setSelected(null);
                resetMeasurement();
                setError("");
              }}
              placeholder="For example, 10th Ave & E Pine St" className={inputClass} />
            <button disabled={busy || !address.trim()} className="rounded-lg bg-emerald-800 px-4 py-2 font-medium text-white disabled:opacity-50">
              {busy ? "Looking up..." : "Find location"}
            </button>
          </form>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          {locations.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="mb-2 font-medium">Confirm the matching address</legend>
              {locations.map((location, index) => <button key={index} type="button"
                onClick={() => void locate(location)}
                className="block w-full rounded-lg border border-stone-300 p-3 text-left hover:bg-emerald-50">
                {location.label}
              </button>)}
            </fieldset>
          )}
          <p className="text-sm text-stone-600">Or zoom and click the map at your frontage. Green lines are city sidewalk records, not planting-strip boundaries. Select a line or use the accessible list below.</p>
          <div className="overflow-hidden rounded-xl border border-stone-200">
            <StripMap center={center} frontages={lookup?.frontages ?? []}
              selected={typeof selected === "number" ? selected : null} onSelect={selectFrontage}
              onLocate={(lat, lng) => void locate({ lat, lng, label: `Map location: ${lat.toFixed(5)}, ${lng.toFixed(5)}` })} />
          </div>
          {located && <p className="text-sm font-medium">Lookup location: {center.label}</p>}
        </section>

        {located && (
          <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5" aria-labelledby="frontage-heading" aria-busy={busy}>
            <h2 id="frontage-heading" className="text-xl font-semibold">2. Confirm your frontage / side of street</h2>
            <p className="text-sm text-stone-600">Nearby does not mean yours. At corners, check both the street and side. Nothing is selected automatically.</p>
            {busy ? <p role="status">Loading nearby city records...</p> : (
              <>
                {lookup?.truncated && <p role="status" className="text-sm text-amber-900">Only the first 60 records are shown. Move the lookup point closer if your frontage is missing.</p>}
                {lookup && !lookup.frontages.length && <p>No city sidewalk records found within 70 meters. This does not establish that there is no planting strip.</p>}
                <fieldset className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-stone-200 p-3">
                  <legend className="px-1 text-sm font-medium">Frontage records</legend>
                  {lookup?.frontages.map((item, index) => <label key={item.id} className="flex cursor-pointer items-start gap-3 p-2 text-sm">
                    <input type="radio" name="frontage" checked={selected === item.id} onChange={() => selectFrontage(item.id)} className="mt-1" />
                    <span>{index + 1}. {item.description} <span className="text-stone-500">(record {item.id}; side code {item.side ?? "unknown"})</span></span>
                  </label>)}
                  <label className="flex cursor-pointer items-start gap-3 p-2 text-sm">
                    <input type="radio" name="frontage" checked={selected === "manual"} onChange={() => selectFrontage("manual")} className="mt-1" />
                    <span>My frontage is missing, unclear, or city data is unavailable. I will identify it onsite.</span>
                  </label>
                </fieldset>
                {selected === "manual" && <div>
                  <label htmlFor="manual-frontage" className="mb-2 block text-sm font-medium">Describe the exact frontage, including street and side</label>
                  <input id="manual-frontage" className={inputClass} value={manualFrontage}
                    placeholder="For example, north side of E Pine St, east of 10th Ave"
                    onChange={(event) => { setManualFrontage(event.target.value); resetMeasurement(); }} />
                </div>}
                {frontage && <div className="space-y-3 rounded-xl bg-stone-50 p-4 text-sm">
                  <h3 className="font-semibold">City inventory - raw values, not verified dimensions</h3>
                  <dl className="grid grid-cols-2 gap-2">
                    <dt>Filler width (FILLERWID)</dt><dd>{frontage.fillerWidth ?? "Not recorded"}</dd>
                    <dt>Filler type (FILLERTYPE)</dt><dd>{frontage.fillerType ?? "Not recorded"}</dd>
                    <dt>Sidewalk width (SW_WIDTH)</dt><dd>{frontage.sidewalkWidth ?? "Not recorded"}</dd>
                    <dt>Variable width flag</dt><dd>{frontage.variableWidth ?? "Not recorded"}</dd>
                    <dt>Minimum variable width (raw)</dt><dd>{frontage.minimumVariableWidth ?? "Not recorded"}</dd>
                    <dt>Record last verified</dt><dd>{frontage.verifiedAt !== null ? new Date(frontage.verifiedAt).toISOString().slice(0, 10) : "Not recorded"}</dd>
                  </dl>
                  <p>Width units, special/unknown values, and measurement endpoints (including whether curb top is included) are not verified. Values such as 0, 72, or 250 are not interpreted as feet, inches, or eligibility. Sidewalk pavement is not garden space; the variable-width fields are not a verified minimum planting-strip width.</p>
                  <p>The city says these features show general locations and attributes, not spatially accurate boundaries. Neither the line geometry nor its length establishes usable garden width or clear buildable length.</p>
                </div>}
                <label className="flex items-start gap-3 text-sm">
                  <input type="checkbox" checked={frontageConfirmed} disabled={!identifiable}
                    onChange={(event) => setFrontageConfirmed(event.target.checked)} className="mt-1" />
                  <span>I have confirmed this exact frontage and side of street onsite, not just the nearest city record.</span>
                </label>
              </>
            )}
          </section>
        )}

        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5" aria-labelledby="measurement-heading">
          <h2 id="measurement-heading" className="text-xl font-semibold">3. Measure the strip, then check width</h2>
          <p className="text-sm text-stone-600">Use an onsite measurement across the unpaved strip between the sidewalk edge and curb at the proposed bed, checking the narrowest part. Do not include sidewalk pavement or count curb top as planting space. If the boundary, curb face, or measurement endpoints are unclear, check with SDOT rather than entering an estimate. Streets without a sidewalk or curb need a different setback review.</p>
          <label htmlFor="measured-width" className="block text-sm font-medium">Measured planting-strip width, in feet (decimals allowed)</label>
          <input id="measured-width" type="number" min="0.01" step="any" value={measured}
            disabled={!identifiable || !frontageConfirmed || busy}
            onChange={(event) => { setMeasured(event.target.value); setMeasurementConfirmed(false); }}
            placeholder="For example, 6.25" className={inputClass} />
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" checked={measurementConfirmed}
              disabled={!identifiable || !frontageConfirmed || !measured || busy}
              onChange={(event) => setMeasurementConfirmed(event.target.checked)} className="mt-1" />
            <span>I measured this unpaved strip onsite, it has both a sidewalk and a curb, and the endpoints and narrowest width are clear.</span>
          </label>
          <div role="status" className={`rounded-xl border p-4 ${screen === "potentially-eligible" ? "border-emerald-300 bg-emerald-50" : "border-amber-300 bg-amber-50"}`}>
            <h3 className="font-semibold">{headline}</h3>
            <p className="mt-2 text-sm">{screen === "measurement-required"
              ? "Confirm the location and exact frontage, then enter and confirm a positive onsite measurement. City inventory alone cannot determine eligibility."
              : `Based only on your confirmed ${measured}-foot onsite measurement. ${screen === "below-minimum"
                ? "SDOT requires at least 6 feet of planting-strip width for raised beds."
                : "This passes only the minimum strip-width screen. It does not establish bed dimensions, clearances, or permission to build."}`}</p>
          </div>
        </section>

        <section className="space-y-3 text-sm text-stone-600" aria-labelledby="rules-heading">
          <h2 id="rules-heading" className="text-lg font-semibold text-stone-900">Width is only the first check</h2>
          <p>SDOT&apos;s published guidelines: strip at least 6 feet wide; bed no more than 18 inches high and 40 feet long; fixed objects at least 1 foot from the sidewalk edge, 3 feet from the curb face, and 5 feet from utility structures; leave 3 feet between raised beds.</p>
          <p>The separate 18-inch curbside landing strip beside parking is not the 6-foot minimum. Tree roots, utilities, pedestrian access, driveway/intersection sightlines, and onsite dimensions still need review. No exact buildable bed size or length is calculated here.</p>
          <p>A Street Use permit is required and is free when the guidelines are met. Call 811 before digging. Where there is no sidewalk or curb, SDOT specifies an 11-foot setback from the pavement edge; this checker does not assess those sites.</p>
          <p>Sources: <a className={linkClass} href={PLANTING_RULES_URL}>SDOT gardening and raised-bed rules</a>; <a className={linkClass} href={`${SIDEWALKS_URL}?f=pjson`}>Seattle Sidewalks layer and accuracy warning</a>; <a className={linkClass} href="https://data.seattle.gov/api/assets/05B912CC-7D54-4CF7-A4CC-81D7F66B673C?download=true">city sidewalk dictionary</a>. Addresses and lookup points are sent to ArcGIS to retrieve public data; this checker does not save them to the reports map.</p>
        </section>
      </div>
    </main>
  );
}
