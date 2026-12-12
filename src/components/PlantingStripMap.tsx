"use client";

import "leaflet/dist/leaflet.css";
import { useEffect } from "react";
import { CircleMarker, MapContainer, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from "react-leaflet";
import type { Frontage, StripLocation } from "@/lib/plantingStrip";

type Props = {
  center: StripLocation;
  frontages: Frontage[];
  selected: number | null;
  onSelect: (id: number) => void;
  onLocate: (lat: number, lng: number) => void;
};

function Position({ center, onLocate }: Pick<Props, "center" | "onLocate">) {
  const map = useMap();
  useEffect(() => { map.setView([center.lat, center.lng], 18); }, [center.lat, center.lng, map]);
  useMapEvents({ click: (event) => onLocate(event.latlng.lat, event.latlng.lng) });
  return null;
}

export default function PlantingStripMap({ center, frontages, selected, onSelect, onLocate }: Props) {
  return (
    <MapContainer center={[center.lat, center.lng]} zoom={18}
      style={{ height: 340, width: "100%", zIndex: 0 }} aria-label="Choose your planting-strip frontage">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Position center={center} onLocate={onLocate} />
      <CircleMarker center={[center.lat, center.lng]} radius={7}
        pathOptions={{ color: "#1d4ed8", fillOpacity: 1 }}>
        <Tooltip>Lookup location</Tooltip>
      </CircleMarker>
      {frontages.map((frontage, index) => (
        <Polyline key={frontage.id} positions={frontage.paths}
          bubblingMouseEvents={false}
          pathOptions={{ color: selected === frontage.id ? "#a33b08" : "#0e6b47", weight: selected === frontage.id ? 9 : 5 }}
          eventHandlers={{ click: () => onSelect(frontage.id) }}>
          <Tooltip sticky>{index + 1}. {frontage.description}</Tooltip>
        </Polyline>
      ))}
    </MapContainer>
  );
}
