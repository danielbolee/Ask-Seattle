const SEATTLE_BOUNDS = {
  minLat: 47.48, maxLat: 47.74, minLng: -122.46, maxLng: -122.22,
} as const;

export const PLANTING_RULES_URL =
  "https://www.seattle.gov/transportation/permits-and-services/permits/planting-in-the-right-of-way";
export const SIDEWALKS_URL =
  "https://services.arcgis.com/ZOyb2t4B0UYuYNYH/arcgis/rest/services/Sidewalks_CDL/FeatureServer/0";

export type StripLocation = { lat: number; lng: number; label: string };
export type Frontage = {
  id: number;
  description: string;
  side: string | null;
  fillerWidth: number | null;
  fillerType: string | null;
  sidewalkWidth: number | null;
  variableWidth: string | null;
  minimumVariableWidth: number | null;
  verifiedAt: number | null;
  paths: [number, number][][];
};
export type FrontageLookup = { frontages: Frontage[]; truncated: boolean };
export type WidthScreen = "measurement-required" | "below-minimum" | "potentially-eligible";
export type StripMeasurement = {
  location: string;
  frontage: string;
  widthFeet: number | null;
  confirmed: boolean;
};

export function screenMeasuredWidth(
  widthFeet: string,
  frontageConfirmed: boolean,
  measurementConfirmed: boolean,
): WidthScreen {
  const width = Number(widthFeet);
  if (!frontageConfirmed || !measurementConfirmed || !widthFeet.trim() ||
      !Number.isFinite(width) || width <= 0) return "measurement-required";
  return width < 6 ? "below-minimum" : "potentially-eligible";
}

export function isSeattlePoint(lat: number, lng: number): boolean {
  const b = SEATTLE_BOUNDS;
  return Number.isFinite(lat) && Number.isFinite(lng) &&
    lat >= b.minLat && lat <= b.maxLat && lng >= b.minLng && lng <= b.maxLng;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

async function arcgis(url: URL, fetcher: typeof fetch): Promise<Record<string, unknown>> {
  const response = await fetcher(url, { signal: AbortSignal.timeout(10000), cache: "no-store" });
  if (!response.ok) throw new Error(`City lookup failed (${response.status}). Please try again.`);
  const data: unknown = await response.json();
  if (!isRecord(data) || data.error) {
    throw new Error("The city service could not complete this lookup. Please try again.");
  }
  return data;
}

export async function findStripLocations(
  address: string,
  fetcher: typeof fetch = fetch,
): Promise<StripLocation[]> {
  const url = new URL(
    "https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates",
  );
  url.search = new URLSearchParams({
    f: "json", SingleLine: address, maxLocations: "5",
    searchExtent: "-122.46,47.48,-122.22,47.74", outFields: "Addr_type",
  }).toString();
  const data = await arcgis(url, fetcher);
  if (!Array.isArray(data.candidates)) throw new Error("The address service returned invalid data.");
  return data.candidates.flatMap((candidate): StripLocation[] => {
    if (!isRecord(candidate) || !isRecord(candidate.location) ||
        !isRecord(candidate.attributes)) return [];
    const lat = numberOrNull(candidate.location.y);
    const lng = numberOrNull(candidate.location.x);
    const label = textOrNull(candidate.address);
    const score = numberOrNull(candidate.score);
    if (lat === null || lng === null || !label || score === null || score < 80 ||
        !isSeattlePoint(lat, lng) ||
        !["PointAddress", "StreetAddress", "StreetInt", "Subaddress"].includes(
          String(candidate.attributes.Addr_type),
        )) return [];
    return [{ lat, lng, label }];
  });
}

export function parseFrontages(data: Record<string, unknown>): FrontageLookup {
  if (!Array.isArray(data.features)) throw new Error("The city service returned invalid frontage data.");
  const frontages = data.features.map((feature): Frontage => {
    if (!isRecord(feature) || !isRecord(feature.attributes) ||
        typeof feature.attributes.OBJECTID !== "number" ||
        !Number.isSafeInteger(feature.attributes.OBJECTID)) {
      throw new Error("The city service returned an invalid frontage record.");
    }
    const a = feature.attributes;
    const paths: [number, number][][] = [];
    if (isRecord(feature.geometry) && Array.isArray(feature.geometry.paths)) {
      for (const path of feature.geometry.paths) {
        if (!Array.isArray(path)) throw new Error("The city service returned invalid map geometry.");
        const points: [number, number][] = path.map((point) => {
          if (!Array.isArray(point) || typeof point[0] !== "number" ||
              typeof point[1] !== "number" || !isSeattlePoint(point[1], point[0])) {
            throw new Error("The city service returned invalid map coordinates.");
          }
          return [point[1], point[0]];
        });
        if (points.length >= 2) paths.push(points);
      }
    }
    return {
      id: feature.attributes.OBJECTID,
      description: textOrNull(a.UNITDESC) ?? "Unnamed city sidewalk record",
      side: textOrNull(a.SIDE),
      fillerWidth: numberOrNull(a.FILLERWID),
      fillerType: textOrNull(a.FILLERTYPE),
      sidewalkWidth: numberOrNull(a.SW_WIDTH),
      variableWidth: textOrNull(a.VARIABLEWIDTHYN),
      minimumVariableWidth: numberOrNull(a.MINIMUMVARIABLEWIDTH),
      verifiedAt: numberOrNull(a.LAST_VERIFY_DATE),
      paths,
    };
  });
  return { frontages, truncated: data.exceededTransferLimit === true };
}

export async function findFrontages(
  lat: number,
  lng: number,
  fetcher: typeof fetch = fetch,
): Promise<FrontageLookup> {
  if (!isSeattlePoint(lat, lng)) throw new Error("Choose a location in Seattle.");
  const url = new URL(`${SIDEWALKS_URL}/query`);
  url.search = new URLSearchParams({
    f: "json", geometry: `${lng},${lat}`, geometryType: "esriGeometryPoint",
    inSR: "4326", outSR: "4326", spatialRel: "esriSpatialRelIntersects",
    distance: "70", units: "esriSRUnit_Meter", returnGeometry: "true",
    outFields: "OBJECTID,UNITDESC,SIDE,FILLERWID,FILLERTYPE,SW_WIDTH,VARIABLEWIDTHYN,MINIMUMVARIABLEWIDTH,LAST_VERIFY_DATE",
    orderByFields: "OBJECTID", resultRecordCount: "60",
  }).toString();
  return parseFrontages(await arcgis(url, fetcher));
}
