"use client";

// Leaflet touches `window` at import time, so this module is only ever loaded
// via next/dynamic with ssr: false (see MapShell).
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, ZoomControl } from "react-leaflet";
import { CATEGORY_STYLE, relativeAge } from "@/lib/categoryStyle";
import { CATEGORIES, type Category, type Report } from "@/lib/report";
import { isHttpUrl } from "@/lib/validate";

// Area covering the city; the initial view fits it, leaving room for the panel.
const SEATTLE_VIEW: L.LatLngBoundsExpression = [
  [47.505, -122.41],
  [47.715, -122.255],
];

const ICONS = Object.fromEntries(
  CATEGORIES.map((c) => [
    c,
    L.divIcon({
      className: "pin",
      html: `<span class="pin-dot" style="--pin:${CATEGORY_STYLE[c].color}"></span>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
      popupAnchor: [0, -12],
    }),
  ]),
) as Record<Category, L.DivIcon>;

function ReportPopup({ report, now }: { report: Report; now: Date }) {
  const style = CATEGORY_STYLE[report.category];
  const to = report.reportedTo;
  return (
    <article className="popup">
      <p className="popup-category">
        <span className="swatch" style={{ background: style.color }} aria-hidden="true" />
        {style.label}
      </p>
      <h2 className="popup-title">{report.title}</h2>
      {report.description && <p className="popup-description">{report.description}</p>}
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
  // Client-only module, so window is available. Desktop: panel on the left; mobile: bottom sheet.
  const wide = window.matchMedia("(min-width: 641px)").matches;
  const padding: { paddingTopLeft: L.PointExpression; paddingBottomRight: L.PointExpression } = wide
    ? { paddingTopLeft: [380, 20], paddingBottomRight: [20, 20] }
    : { paddingTopLeft: [10, 10], paddingBottomRight: [10, Math.round(window.innerHeight * 0.46)] };
  return (
    <MapContainer bounds={SEATTLE_VIEW} boundsOptions={padding} minZoom={10} zoomSnap={0.25} className="map" zoomControl={false}>
      <ZoomControl position="topright" />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {reports.map((r) => (
        <Marker
          key={r.id}
          position={[r.lat, r.lng]}
          icon={ICONS[r.category]}
          title={`${CATEGORY_STYLE[r.category].label}: ${r.title}`}
          alt={`${CATEGORY_STYLE[r.category].label}: ${r.title}`}
        >
          <Popup>
            <ReportPopup report={r} now={now} />
          </Popup>
        </Marker>
      ))}
    </MapContainer>
  );
}
