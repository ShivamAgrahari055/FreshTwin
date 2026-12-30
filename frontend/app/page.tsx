"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LineChart, Line, Legend } from "recharts";
import { api } from "@/lib/api";
import { Card, StatCard, ErrorState, Spinner, SeverityBadge } from "@/components/ui";

const ColdStore3D = dynamic(() => import("@/components/ColdStore3D"), { ssr: false });

interface Summary {
  total_batches: number; total_weight_kg: number; active_facilities: number; high_risk_batches: number;
  total_unacknowledged_alerts?: number; total_market_value_inr?: number; total_value_at_risk_inr?: number;
  average_storage_temperature_c: number; average_remaining_shelf_life_hours: number; total_energy_kwh_latest_runs: number;
  by_commodity: Record<string, number>; by_status: Record<string, number>;
  quality_trend: { batch_id: string; points: { elapsed_hours: number; quality_index: number; product_temperature_c: number }[] }[];
  recent_alerts: { id: string; batch_id: string; severity: string; parameter: string; observed_value: number; explanation: string; acknowledged: boolean }[];
  recent_simulations: { id: string; batch_id: string; scenario: string; final_quality: number; energy_kwh: number; created_at: string }[];
}

export default function OverviewPage() {
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const load = () => { setError(""); api.get<Summary>("/api/dashboard/summary").then(setData).catch((e) => setError(e.message)); };
  useEffect(load, []);

  if (error) return <ErrorState message={error} retry={load} />;
  if (!data) return <Spinner label="Loading dashboard (from API database records)…" />;

  const commData = Object.entries(data.by_commodity).map(([k, v]) => ({ name: k, batches: v }));
  const qualityRows = data.quality_trend[0]?.points.map((p, i) => {
    const row: Record<string, number | string | undefined> = { h: +p.elapsed_hours.toFixed(1), Temp: +p.product_temperature_c.toFixed(1) };
    data.quality_trend.slice(0, 4).forEach((t) => { row[t.batch_id] = t.points[i] ? +t.points[i].quality_index.toFixed(1) : undefined; });
    return row;
  }) || [];
  const colors = ["#059669", "#2563eb", "#d97706", "#dc2626"];

  return (
    <div className="space-y-6">
      <ColdStore3D
        avgTempC={data.average_storage_temperature_c}
        totalBatches={data.total_batches}
        totalWeightKg={data.total_weight_kg}
        highRiskBatches={data.high_risk_batches}
        valueAtRiskInr={data.total_value_at_risk_inr ?? 0}
        marketValueInr={data.total_market_value_inr ?? 0}
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Agricultural batches" value={data.total_batches} />
        <StatCard label="Total produce weight" value={`${data.total_weight_kg.toLocaleString()} kg`} />
        <StatCard label="Active facilities" value={data.active_facilities} sub="simulated cold stores in use" />
        <StatCard label="Batches at high risk" value={data.high_risk_batches} tone={data.high_risk_batches ? "text-red-600" : "text-emerald-600"} sub="physics-based RSL estimate" />
        <StatCard label="Avg. storage temp (latest runs)" value={`${data.average_storage_temperature_c.toFixed(1)} °C`} />
        <StatCard label="Avg. remaining shelf life" value={`${data.average_remaining_shelf_life_hours.toFixed(0)} h`} sub="to quality threshold 50" />
        <StatCard label="Energy (latest runs)" value={`${data.total_energy_kwh_latest_runs.toFixed(1)} kWh`} sub="illustrative energy model" />
        <StatCard label="Open anomalies" value={data.total_unacknowledged_alerts ?? 0} tone={(data.total_unacknowledged_alerts ?? 0) > 0 ? "text-amber-600" : "text-emerald-600"} sub="unacknowledged alerts" />
        <StatCard label="ODOP value at risk" value={`₹${(data.total_value_at_risk_inr ?? 0).toLocaleString()}`} sub={`of ₹${(data.total_market_value_inr ?? 0).toLocaleString()} stored (AGMARKNET)`} />
        <StatCard label="Commodities" value={Object.entries(data.by_commodity).filter(([, v]) => v > 0).length} sub={Object.entries(data.by_commodity).filter(([, v]) => v > 0).map(([k]) => k).join(", ")} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Quality degradation trajectories (latest run per batch)">
          {qualityRows.length ? (
            <div className="h-72">
              <ResponsiveContainer>
                <LineChart data={qualityRows} margin={{ top: 5, right: 16, bottom: 0, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="h" tick={{ fontSize: 11 }} label={{ value: "Elapsed hours", position: "insideBottom", offset: -2, fontSize: 11 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip /><Legend />
                  {data.quality_trend.slice(0, 4).map((t, i) => (
                    <Line key={t.batch_id} type="monotone" dataKey={t.batch_id} stroke={colors[i % 4]} strokeWidth={2} dot={false} connectNulls />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          ) : <p className="text-sm text-slate-500">No simulations yet. Run one in the Digital Twin lab.</p>}
        </Card>

        <Card title="Batch distribution by commodity">
          <div className="h-72">
            <ResponsiveContainer>
              <BarChart data={commData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="batches" fill="#0f766e" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-xs text-slate-500">Status: {Object.entries(data.by_status).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Recent alerts" right={<Link href="/alerts" className="text-xs font-semibold text-emerald-700 hover:underline">View all →</Link>}>
          {data.recent_alerts.length === 0 ? <p className="text-sm text-slate-500">No alerts recorded.</p> : (
            <ul className="divide-y divide-slate-100">
              {data.recent_alerts.slice(0, 6).map((a) => (
                <li key={a.id} className="flex items-start gap-3 py-2.5">
                  <SeverityBadge level={a.severity} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{a.batch_id} · {a.parameter} = {a.observed_value.toFixed(1)}</p>
                    <p className="truncate text-xs text-slate-500">{a.explanation}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Latest simulation activities" right={<Link href="/twin" className="text-xs font-semibold text-emerald-700 hover:underline">Open twin lab →</Link>}>
          {data.recent_simulations.length === 0 ? <p className="text-sm text-slate-500">No simulation runs yet.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {data.recent_simulations.slice(0, 6).map((s) => (
                <li key={s.id} className="flex items-center justify-between py-2.5">
                  <span><b>{s.batch_id}</b> <span className="text-slate-500">· {s.scenario}</span></span>
                  <span className="tabular-nums text-slate-600">Q {s.final_quality?.toFixed(1)} · {s.energy_kwh?.toFixed(1)} kWh</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
