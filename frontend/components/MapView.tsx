"use client";
import { Fragment } from "react";
import { MapContainer, TileLayer, CircleMarker, Polyline, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";

export interface MapItem {
  batch_id: string; facility_name?: string | null; facility_coords?: [number, number] | null;
  destination: string; destination_coords: [number, number]; priority_score: number;
}

export default function MapView({ items }: { items: MapItem[] }) {
  return (
    <MapContainer center={[26.9, 80.9]} zoom={8} style={{ height: 380, width: "100%", borderRadius: 16 }} scrollWheelZoom={false}>
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (illustrative demo locations)'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      {items.map((it) => {
        if (!it.facility_coords) return null;
        return (
          <Fragment key={it.batch_id}>
            <CircleMarker center={it.facility_coords} radius={9} pathOptions={{ color: "#047857", fillColor: "#10b981", fillOpacity: 0.85 }}>
              <Popup>
                <b>{it.batch_id}</b> — priority {it.priority_score}/100<br />
                From: {it.facility_name}<br />To: {it.destination} (illustrative)
              </Popup>
            </CircleMarker>
            <CircleMarker center={it.destination_coords} radius={7} pathOptions={{ color: "#b45309", fillColor: "#f59e0b", fillOpacity: 0.9 }}>
              <Popup>{it.destination} — dispatch target (sample location)</Popup>
            </CircleMarker>
            <Polyline positions={[it.facility_coords, it.destination_coords]} pathOptions={{ color: "#059669", weight: 2, dashArray: "6 4" }} />
          </Fragment>
        );
      })}
    </MapContainer>
  );
}
