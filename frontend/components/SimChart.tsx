"use client";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from "recharts";
import type { Reading } from "@/lib/api";

const tipStyle = { borderRadius: "12px", border: "1px solid #e2e8f0", boxShadow: "0 4px 12px rgba(15,36,64,0.08)", fontSize: "12px" };

export default function SimChart({ readings, mode = "temp" }: { readings: Reading[]; mode?: "temp" | "quality" | "energy" }) {
  const data = readings.map((r) => ({
    h: Number(r.elapsed_hours.toFixed(1)),
    Ambient: +r.ambient_temperature_c.toFixed(2),
    Product: +r.product_temperature_c.toFixed(2),
    Quality: +r.quality_index.toFixed(1),
    Energy: +r.cumulative_energy_kwh.toFixed(3),
    Humidity: +r.relative_humidity.toFixed(1),
  }));
  if (mode === "quality") {
    return (
      <div className="h-72">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 5, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="h" tick={{ fontSize: 11 }} label={{ value: "Elapsed hours (simulated)", position: "insideBottom", offset: -2, fontSize: 11 }} />
            <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} label={{ value: "Quality index", angle: -90, position: "insideLeft", fontSize: 11 }} />
            <Tooltip contentStyle={tipStyle} />
            <Line type="monotone" dataKey="Quality" stroke="#059669" strokeWidth={2.5} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }
  if (mode === "energy") {
    return (
      <div className="h-72">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 5, right: 16, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="h" tick={{ fontSize: 11 }} label={{ value: "Elapsed hours (simulated)", position: "insideBottom", offset: -2, fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} label={{ value: "Cumulative kWh", angle: -90, position: "insideLeft", fontSize: 11 }} />
            <Tooltip contentStyle={tipStyle} />
            <Line type="monotone" dataKey="Energy" stroke="#d97706" strokeWidth={2.5} dot={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    );
  }
  return (
    <div className="h-72">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 5, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
          <XAxis dataKey="h" tick={{ fontSize: 11 }} label={{ value: "Elapsed hours (simulated)", position: "insideBottom", offset: -2, fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} label={{ value: "°C", angle: -90, position: "insideLeft", fontSize: 11 }} />
          <Tooltip contentStyle={tipStyle} />
          <Legend />
          <Line type="monotone" dataKey="Ambient" stroke="#2563eb" strokeWidth={2.5} dot={false} />
          <Line type="monotone" dataKey="Product" stroke="#dc2626" strokeWidth={2.5} dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
