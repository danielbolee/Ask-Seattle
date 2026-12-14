"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { FeatureCollection, MultiLineString } from "geojson";
import { setWorkerUrl } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import MapGL, { Layer, Marker, NavigationControl, Popup, Source, type MapRef } from "react-map-gl/maplibre";
import type { Frontage, StripLocation } from "@/lib/plantingStrip";

setWorkerUrl("/maplibre-gl-worker.mjs");

type Props = {
  center: StripLocation;
  frontages: Frontage[];
  selected: number | null;
  onSelect: (id: number) => void;
  onLocate: (lat: number, lng: number) => void;
};

export default function PlantingStripMap({ center, frontages, selected, onSelect, onLocate }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [hovered, setHovered] = useState<{ id: number; lat: number; lng: number } | null>(null);
  useEffect(() => {
    mapRef.current?.jumpTo({ center: [center.lng, center.lat], zoom: 18 });
  }, [center.lat, center.lng]);
  const data = useMemo<FeatureCollection<MultiLineString>>(() => ({
    type: "FeatureCollection",
    features: frontages.filter((frontage) => frontage.paths.length).map((frontage) => ({
      type: "Feature",
      properties: { id: frontage.id },
      geometry: {
        type: "MultiLineString",
        coordinates: frontage.paths.map((line) => line.map(([lat, lng]) => [lng, lat])),
      },
    })),
  }), [frontages]);
  const hoveredIndex = frontages.findIndex((frontage) => frontage.id === hovered?.id);

  return (
    <div role="region" aria-label="Choose your planting-strip frontage" style={{ height: 340, zIndex: 0 }}>
      <MapGL ref={mapRef}
        initialViewState={{ latitude: center.lat, longitude: center.lng, zoom: 18 }}
        mapStyle="https://tiles.openfreemap.org/styles/liberty"
        minZoom={10} maxZoom={20} dragRotate={false} pitchWithRotate={false} touchPitch={false}
        cursor={hovered ? "pointer" : "crosshair"}
        interactiveLayerIds={["strip-frontage-lines"]}
        onLoad={(event) => event.target.jumpTo({ center: [center.lng, center.lat], zoom: 18 })}
        onClick={(event) => {
          const id: unknown = event.features?.[0]?.properties?.id;
          if (typeof id === "number") onSelect(id);
          else onLocate(event.lngLat.lat, event.lngLat.lng);
        }}
        onMouseMove={(event) => {
          const id: unknown = event.features?.[0]?.properties?.id;
          setHovered(typeof id === "number" ? { id, lat: event.lngLat.lat, lng: event.lngLat.lng } : null);
        }}
        onMouseLeave={() => setHovered(null)}
      >
        <NavigationControl showCompass={false} position="top-right" />
        <Marker latitude={center.lat} longitude={center.lng}>
          <span role="img" aria-label="Lookup location"
            style={{ display: "block", width: 16, height: 16, borderRadius: "50%", background: "#1d4ed8", border: "2px solid white" }} />
        </Marker>
        <Source id="strip-frontages" type="geojson" data={data}>
          <Layer id="strip-frontage-lines" type="line" paint={{
            "line-color": ["case", ["==", ["get", "id"], selected ?? -1], "#a33b08", "#0e6b47"],
            "line-width": ["case", ["==", ["get", "id"], selected ?? -1], 9, 5],
          }} />
        </Source>
        {hovered && hoveredIndex >= 0 && (
          <Popup latitude={hovered.lat} longitude={hovered.lng} closeButton={false}
            closeOnClick={false} style={{ pointerEvents: "none" }}>
            {hoveredIndex + 1}. {frontages[hoveredIndex].description}
          </Popup>
        )}
      </MapGL>
    </div>
  );
}
