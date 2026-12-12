"use client";

// MapLibre needs `window`, so this module is only loaded via next/dynamic with ssr: false (see MapShell).
import "maplibre-gl/dist/maplibre-gl.css";
import { Minus, Plus } from "lucide-react";
import { setWorkerUrl } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import MapGL, { Marker, Popup, type MapRef } from "react-map-gl/maplibre";
import { CATEGORY_STYLE, relativeAge } from "@/lib/categoryStyle";
import { SERVICE_AREA, type Report } from "@/lib/report";
import { isHttpUrl } from "@/lib/validate";
import { CATEGORY_ICON } from "./categoryIcons";

// The worker file is copied into public/ by scripts/copy-maplibre-worker.ts (predev/prebuild).
setWorkerUrl("/maplibre-gl-worker.mjs");

// OpenFreeMap: free vector tiles and styles, no API key.
const MAP_STYLE = "https://tiles.openfreemap.org/styles/liberty";

/** [west, south, east, north] */
const AREA: [number, number, number, number] = [
  SERVICE_AREA.minLng,
  SERVICE_AREA.minLat,
  SERVICE_AREA.maxLng,
  SERVICE_AREA.maxLat,
];
// Let people pan a little past the edge, but not wander off across the city.
const PAN_MARGIN = 0.012;
const MAX_BOUNDS: [number, number, number, number] = [
  AREA[0] - PAN_MARGIN,
  AREA[1] - PAN_MARGIN,
  AREA[2] + PAN_MARGIN,
  AREA[3] + PAN_MARGIN,
];
const ZOOM_STEP = 0.5; // the +/- buttons: half a level reads as a zoom, not a jump
const FOCUS_ZOOM = 16;

/** Room the floating panel takes up, so fits and fly-tos land in the visible part of the map. */
function panelPadding(): { top: number; right: number; bottom: number; left: number } {
  return window.matchMedia("(min-width: 641px)").matches
    ? { top: 24, right: 72, bottom: 24, left: 360 }
    : { top: 24, right: 24, bottom: 150, left: 24 };
}

function reportIdFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get("report");
}

/** Keeps ?report=<id> in the address bar in step with the open popup, so it can be shared. */
function syncUrl(id: string | null) {
  const url = new URL(window.location.href);
  if (id) url.searchParams.set("report", id);
  else url.searchParams.delete("report");
  window.history.replaceState(null, "", url);
}

function ReportPopup({ report, now }: { report: Report; now: Date }) {
  const style = CATEGORY_STYLE[report.category];
  const Icon = CATEGORY_ICON[report.category];
  const to = report.reportedTo;
  return (
    <article className="popup" style={{ borderLeftColor: style.color }}>
      <p className="popup-category" style={{ color: style.color }}>
        <Icon size={15} strokeWidth={2.25} aria-hidden="true" />
        {style.label}
      </p>
      <h2 className="popup-title">{report.title}</h2>
      {report.description && report.description !== report.title && (
        <p className="popup-description">{report.description}</p>
      )}
      <p className="popup-meta">
        {report.address && <span>{report.address}</span>}
        <span>{relativeAge(report.createdAt, now)}</span>
      </p>
      {to ? (
        <p className="popup-told">
          Reported to <strong>{to.name}</strong>
          {to.sourceUrl && isHttpUrl(to.sourceUrl) && (
            <>
              {" "}
              <a href={to.sourceUrl} target="_blank" rel="noopener noreferrer">
                (contact page)
              </a>
            </>
          )}
        </p>
      ) : (
        <p className="popup-told popup-untold">Not reported to anyone yet</p>
      )}
      {report.isDemo && <p className="demo-badge">Demo data</p>}
    </article>
  );
}

export default function ReportsMap({ reports, now }: { reports: Report[]; now: Date }) {
  const mapRef = useRef<MapRef>(null);
  // The report named in the URL when the page opened (from "See it on the map"). Read once:
  // later URL changes come from our own pin clicks and must not trigger a fly-to.
  const [arrivalId] = useState<string | null>(reportIdFromUrl);
  const [selectedId, setSelectedId] = useState<string | null>(arrivalId);
  const flewToArrival = useRef(false); // a flag, not UI state: no re-render needed
  const [mapReady, setMapReady] = useState(false); // react-map-gl creates the map asynchronously
  const selected = reports.find((r) => r.id === selectedId) ?? null;

  // Arriving from "See it on the map" (?report=<id>): fly to that report once it has loaded.
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map || flewToArrival.current || !selected || selected.id !== arrivalId) return;
    map.flyTo({
      center: [selected.lng, selected.lat],
      zoom: FOCUS_ZOOM,
      padding: panelPadding(),
      duration: 1400,
      essential: false, // skipped (jumps) for prefers-reduced-motion
    });
    flewToArrival.current = true;
  }, [mapReady, selected, arrivalId]);

  const select = (id: string | null) => {
    setSelectedId(id);
    syncUrl(id);
  };

  /** Pans just enough that an opening popup (drawn above its pin) isn't clipped by the edges or the panel. */
  const revealPopup = (r: Report) => {
    const map = mapRef.current;
    if (!map) return;
    const pad = panelPadding();
    const { x, y } = map.project([r.lng, r.lat]);
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const POPUP_HEIGHT = 300;
    const HALF_POPUP_WIDTH = 150;
    const clipped =
      y < POPUP_HEIGHT || y > h - pad.bottom || x < pad.left + HALF_POPUP_WIDTH || x > w - HALF_POPUP_WIDTH;
    if (!clipped) return;
    map.easeTo({
      center: [r.lng, r.lat],
      offset: [(pad.left - pad.right) / 2, POPUP_HEIGHT / 2 - pad.bottom / 2],
      duration: 450,
    });
  };

  const zoomBy = (delta: number) => {
    const map = mapRef.current;
    if (map) map.easeTo({ zoom: map.getZoom() + delta, duration: 250 });
  };

  return (
    <div className="map">
      <MapGL
        ref={mapRef}
        mapStyle={MAP_STYLE}
        initialViewState={{ bounds: AREA, fitBoundsOptions: { padding: panelPadding() } }}
        maxBounds={MAX_BOUNDS}
        minZoom={12.5}
        maxZoom={18}
        dragRotate={false}
        pitchWithRotate={false}
        touchPitch={false}
        style={{ position: "absolute", inset: 0 }}
        // Refit once the canvas has its real size; the initial fit can run against a smaller box.
        onLoad={(e) => {
          if (!arrivalId) e.target.fitBounds(AREA, { padding: panelPadding(), duration: 0 });
          setMapReady(true);
        }}
      >
        {reports.map((r) => {
          const Icon = CATEGORY_ICON[r.category];
          const { label, color } = CATEGORY_STYLE[r.category];
          const isOpen = r.id === selectedId;
          return (
            <Marker key={r.id} longitude={r.lng} latitude={r.lat} anchor="bottom" style={{ zIndex: isOpen ? 2 : 1 }}>
              <button
                type="button"
                className="pin"
                data-open={isOpen}
                aria-label={`${label}: ${r.title}`}
                aria-expanded={isOpen}
                style={{ background: color }}
                onClick={(e) => {
                  e.stopPropagation();
                  select(isOpen ? null : r.id);
                  if (!isOpen) revealPopup(r);
                }}
              >
                <Icon size={14} strokeWidth={2.25} aria-hidden="true" />
              </button>
            </Marker>
          );
        })}

        {selected && (
          <Popup
            longitude={selected.lng}
            latitude={selected.lat}
            anchor="bottom"
            offset={40}
            maxWidth="300px"
            closeOnClick={false}
            onClose={() => select(null)}
            className="report-popup"
          >
            <ReportPopup report={selected} now={now} />
          </Popup>
        )}
      </MapGL>

      <div className="zoom-controls" role="group" aria-label="Zoom">
        <button type="button" onClick={() => zoomBy(ZOOM_STEP)} aria-label="Zoom in">
          <Plus size={18} aria-hidden="true" />
        </button>
        <button type="button" onClick={() => zoomBy(-ZOOM_STEP)} aria-label="Zoom out">
          <Minus size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
