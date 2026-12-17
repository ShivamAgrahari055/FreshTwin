"use client";
import { useEffect, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from "recharts";
import { api, type Batch } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, StatCard, inputCls, labelCls, btnPrimary } from "@/components/ui";

interface OptResult {
  batch_id: string; method: string; objective: string;
  constraints: { setpoint_range_c: [number, number]; minimum_final_quality: number; humidity_fixed_pct: number };
  current: { setpoint_c: number; final_quality: number; energy_kwh: number; cost_inr: number };
  recommended: { setpoint_c: number; final_quality: number; energy_kwh: number; cost_inr: number };
  feasible: boolean; quality_tradeoff: number; energy_change_pct: number; cost_change_inr: number;
  candidates: { setpoint_c: number; final_quality: number; energy_kwh: number; cost_inr: number }[];
  assumptions: string;
}

export default function EnergyPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [duration, setDuration] = useState(48);
  const [tariff, setTariff] = useState(8);
  const [qWeight, setQWeight] = useState(0.7);
  const [minQ, setMinQ] = useState(50);
  const [result, setResult] = useState<OptResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get<Batch[]>("/api/batches").then((bs) => { setBatches(bs); if (bs[0]) setBatchId(bs[0].id); if (bs[0]) setDuration(Math.min(168, bs[0].storage_duration_hours)); }).catch((e) => setError(e.message));
  }, []);

  const run = async () => {
    setBusy(true); setError("");
    try {
      setResult(await api.post<OptResult>("/api/optimization/run", {
        batch_id: batchId, duration_hours: duration, tariff_inr_per_kwh: tariff,
        quality_weight: qWeight, minimum_quality: minQ,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : "Optimization failed"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0f2440]">Energy Optimization</h1>
        <p className="text-sm text-slate-500">SciPy bounded minimization over the commodity temperature envelope only. The optimizer can never recommend an out-of-envelope setpoint to save energy.</p>
      </div>
      {error && <ErrorState message={error} retry={() => setError("")} />}
      <Card title="Optimization inputs">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <label className="block"><span className={labelCls}>Batch</span>
            <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.commodity}</option>)}
            </select></label>
          <label className="block"><span className={labelCls}>Duration (h)</span>
            <input type="number" min={1} max={168} className={inputCls} value={duration} onChange={(e) => setDuration(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Tariff (₹/kWh)</span>
            <input type="number" min={0.1} step={0.5} className={inputCls} value={tariff} onChange={(e) => setTariff(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Quality weight (0.1–0.95)</span>
            <input type="number" min={0.1} max={0.95} step={0.05} className={inputCls} value={qWeight} onChange={(e) => setQWeight(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Min. final quality</span>
            <input type="number" min={10} max={95} className={inputCls} value={minQ} onChange={(e) => setMinQ(Number(e.target.value))} /></label>
        </div>
        <button className={btnPrimary + " mt-4"} disabled={busy || !batchId} onClick={run}>{busy ? "Optimizing (physics evaluations)…" : "Run optimization"}</button>
      </Card>

      {!result && !busy && <EmptyState message="Run the optimizer to compare current setpoint vs the constrained optimum, including the quality/energy trade-off." />}
      {busy && <Spinner label="Evaluating candidate setpoints with the physics model…" />}

      {result && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard label="Current cost (period)" value={`₹${result.current.cost_inr.toFixed(2)}`} sub={`${result.current.energy_kwh.toFixed(2)} kWh @ ${result.current.setpoint_c} °C`} />
            <StatCard label="Recommended cost" value={`₹${result.recommended.cost_inr.toFixed(2)}`} sub={`${result.recommended.energy_kwh.toFixed(2)} kWh @ ${result.recommended.setpoint_c} °C`} tone="text-emerald-700" />
            <StatCard label="Quality trade-off" value={`${result.quality_tradeoff >= 0 ? "+" : ""}${result.quality_tradeoff.toFixed(1)} pts`} sub={`final Q ${result.recommended.final_quality.toFixed(1)} vs ${result.current.final_quality.toFixed(1)}`} />
            <StatCard label="Energy / cost change" value={`${result.energy_change_pct.toFixed(1)}%`} sub={`₹${result.cost_change_inr.toFixed(2)} · feasible: ${result.feasible ? "yes" : "NO — best quality fallback"}`} tone={result.cost_change_inr <= 0 ? "text-emerald-700" : "text-amber-700"} />
          </div>
          <Card title={`Candidate setpoints within envelope ${result.constraints.setpoint_range_c[0]}–${result.constraints.setpoint_range_c[1]} °C`}>
            <div className="h-72">
              <ResponsiveContainer>
                <BarChart data={result.candidates}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="setpoint_c" tick={{ fontSize: 11 }} label={{ value: "Setpoint °C (inside envelope only)", position: "insideBottom", offset: -2, fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} label={{ value: "kWh", angle: -90, position: "insideLeft", fontSize: 11 }} />
                  <Tooltip formatter={(v: number, name: string) => name === "energy_kwh" ? [`${v.toFixed(2)} kWh`, "Energy"] : [v, name]} />
                  <ReferenceLine x={result.recommended.setpoint_c} stroke="#059669" strokeWidth={2} label={{ value: "recommended", fontSize: 11, fill: "#047857" }} />
                  <Bar dataKey="energy_kwh" fill="#10b981" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 grid gap-2 text-xs text-slate-500 sm:grid-cols-2">
              <p><b>Objective:</b> {result.objective}</p>
              <p><b>Constraints:</b> setpoint {result.constraints.setpoint_range_c.join("–")} °C · final quality ≥ {result.constraints.minimum_final_quality} · humidity fixed {result.constraints.humidity_fixed_pct}%</p>
              <p className="sm:col-span-2"><b>Assumptions:</b> {result.assumptions}</p>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
