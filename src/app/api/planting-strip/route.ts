import { findFrontages, findStripLocations, isSeattlePoint } from "../../../lib/plantingStrip.ts";

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams;
  const address = params.get("address");
  if (address !== null && (!address.trim() || address.length > 250)) {
    return Response.json({ error: "Enter a Seattle address or intersection (up to 250 characters)." }, { status: 400 });
  }
  const latText = params.get("lat");
  const lngText = params.get("lng");
  const lat = latText?.trim() ? Number(latText) : NaN;
  const lng = lngText?.trim() ? Number(lngText) : NaN;
  if (address === null && !isSeattlePoint(lat, lng)) {
    return Response.json({ error: "Choose a location in Seattle." }, { status: 400 });
  }
  try {
    const result = address !== null
      ? { locations: await findStripLocations(address.trim()) }
      : await findFrontages(lat, lng);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Planting-strip lookup failed", error);
    return Response.json({
      error: "City lookup is unavailable. Try again, or confirm your frontage on the map and use an onsite measurement. No city width has been verified.",
    }, { status: 502 });
  }
}
