"use client";
import { useEffect, useState } from "react";
import { api, API_URL } from "@/lib/api";
import { Card, ErrorState, Spinner, StatCard, inputCls, labelCls, btnGhost, btnPrimary } from "@/components/ui";

interface Commodity {
  commodity: string; min_storage_c: number; max_storage_c: number; humidity_min: number; humidity_max: number;
  cp_j_kg_k: number; activation_energy_j_mol: number; k_ref_per_hour: number; reference_temperature_c: number;
  chilling_threshold_c: number; quality_threshold: number; parameter_status: string; calibration_source: string | null;
}

export default function SettingsPage() {
  const [health, setHealth] = useState<string>("checking…");
  const [commodities, setCommodities] = useState<Commodity[]>([]);
  const [error, setError] = useState("");
  const [temp, setTemp] = useState("12");
  const [hours, setHours] = useState("48");
  const [q0, setQ0] = useState("100");
  const [q1, setQ1] = useState("90");
  const [source, setSource] = useState("");
  const [comm, setComm] = useState("mango");
  const [calResult, setCalResult] = useState<string>("");
  const [resetMsg, setResetMsg] = useState("");

  const load = () => {
    api.get<{ status: string }>("/api/health").then((h) => setHealth(h.status)).catch(() => setHealth("unreachable"));
    api.get<Commodity[]>("/api/commodities").then(setCommodities).catch((e) => setError(e.message));
  };
  useEffect(load, []);

  const calibrate = async () => {
    setCalResult("");
    try {
      const r = await api.post<{ estimated_k_ref_per_hour: number; current_k_ref_per_hour: number; observed_k_per_hour: number }>(
        `/api/commodities/${comm}/calibrate`,
        { temperature_c: Number(temp), elapsed_hours: Number(hours), initial_quality: Number(q0), final_quality: Number(q1), source: source || "User-supplied reference measurement (documented in request)" });
      setCalResult(`Observed k = ${r.observed_k_per_hour.toExponential(3)}/h at ${temp} °C → estimated k_ref = ${r.estimated_k_ref_per_hour.toExponential(3)}/h (current illustrative k_ref = ${r.current_k_ref_per_hour}/h). Estimate only — parameters are not overwritten; promotion needs documented review.`);
    } catch (e) { setCalResult(e instanceof Error ? e.message : "Calibration failed"); }
  };

  const reset = async () => {
    if (!confirm("Reset all demo data to the seeded Malihabad scenario? User-created batches will be removed.")) return;
    setResetMsg("");
    try {
      const r = await api.post<{ batches: number }>("/api/admin/reset-demo");
      setResetMsg(`Demo data reset. ${r.batches} seeded batches restored.`);
    } catch (e) { setResetMsg(e instanceof Error ? e.message : "Reset failed (ENABLE_DEMO_RESET must be true on backend)"); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0f2440]">Settings</h1>
        <p className="text-sm text-slate-500">System status, commodity engineering parameters, calibration estimator and demo controls.</p>
      </div>
      {error && <ErrorState message={error} retry={load} />}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Backend" value={health} sub={API_URL} tone={health === "ok" ? "text-emerald-700" : "text-red-600"} />
        <StatCard label="Data mode" value="Synthetic" sub="SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS" />
        <StatCard label="LLM" value="Optional" sub="rule-based mode works with no key" />
        <StatCard label="Commodities" value={commodities.length} sub="configurable per-commodity params" />
      </div>

      <Card title="Commodity parameters (illustrative — NOT experimentally validated)">
        {commodities.length === 0 ? <Spinner /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Commodity</th><th className="pr-3">Envelope °C</th><th className="pr-3">Humidity %</th>
                <th className="pr-3">Cp J/kgK</th><th className="pr-3">Ea kJ/mol</th><th className="pr-3">k_ref /h @12°C</th><th className="pr-3">Chilling &lt;°C</th><th>Status</th>
              </tr></thead>
              <tbody>{commodities.map((c) => (
                <tr key={c.commodity} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-semibold capitalize">{c.commodity}</td>
                  <td className="pr-3 tabular-nums">{c.min_storage_c}–{c.max_storage_c}</td>
                  <td className="pr-3 tabular-nums">{c.humidity_min}–{c.humidity_max}</td>
                  <td className="pr-3 tabular-nums">{c.cp_j_kg_k}</td>
                  <td className="pr-3 tabular-nums">{(c.activation_energy_j_mol / 1000).toFixed(0)}</td>
                  <td className="pr-3 tabular-nums">{c.k_ref_per_hour}</td>
                  <td className="pr-3 tabular-nums">{c.chilling_threshold_c}</td>
                  <td className="text-[11px] text-amber-700">{c.parameter_status}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs leading-relaxed text-slate-500">
          Envelopes are scenario assumptions for mature produce — cultivar, ripeness, end use and duration matter in practice.
          Arrhenius form: k(T)=k<sub>ref</sub>·exp[Ea/R·(1/T<sub>ref</sub>−1/T)] with T in Kelvin, T<sub>ref</sub>=12 °C.
          Quality index Q(t)=Q<sub>0</sub>·exp(−∫k dt) plus a separate chilling term. Energy: envelope load + extraction/COP (COP=2.5) + base load, all illustrative coefficients.
        </p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Calibration estimator (reference data → k_ref)">
          <p className="mb-3 text-xs leading-relaxed text-slate-500">Supply a measured quality drop over time; we back out k at the reference temperature. The stored parameters are deliberately <b>not</b> overwritten.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className={labelCls}>Commodity</span>
              <select className={inputCls} value={comm} onChange={(e) => setComm(e.target.value)}>{commodities.map((c) => <option key={c.commodity}>{c.commodity}</option>)}</select></label>
            <label className="block"><span className={labelCls}>Measurement temp °C</span>
              <input type="number" className={inputCls} value={temp} onChange={(e) => setTemp(e.target.value)} /></label>
            <label className="block"><span className={labelCls}>Elapsed hours</span>
              <input type="number" className={inputCls} value={hours} onChange={(e) => setHours(e.target.value)} /></label>
            <label className="block"><span className={labelCls}>Source note (≥10 chars)</span>
              <input className={inputCls} value={source} onChange={(e) => setSource(e.target.value)} placeholder="Lab reference batch, date…" /></label>
            <label className="block"><span className={labelCls}>Initial quality</span>
              <input type="number" className={inputCls} value={q0} onChange={(e) => setQ0(e.target.value)} /></label>
            <label className="block"><span className={labelCls}>Final quality</span>
              <input type="number" className={inputCls} value={q1} onChange={(e) => setQ1(e.target.value)} /></label>
          </div>
          <button className={btnPrimary + " mt-4"} onClick={calibrate}>Estimate k_ref</button>
          {calResult && <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed ring-1 ring-slate-200">{calResult}</p>}
        </Card>

        <Card title="Demo & deployment controls">
          <p className="text-sm leading-relaxed text-slate-600">
            Reset restores the reproducible seeded scenario (3 facilities, 12 batches, disturbance runs with fixed seeds).
            Requires <span className="font-mono">ENABLE_DEMO_RESET=true</span> on the backend. In production, keep it false.
          </p>
          <button className={btnGhost + " mt-3 !text-red-700 ring-red-300 hover:bg-red-50"} onClick={reset}>Reset demo data</button>
          {resetMsg && <p className="mt-3 text-sm text-slate-600">{resetMsg}</p>}
          <div className="mt-5 rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-500 ring-1 ring-slate-200">
            <b>Run locally:</b> backend <span className="font-mono">uvicorn app.main:app --port 8000</span> · frontend <span className="font-mono">npm run dev</span> (see README).
            Backend docs at <span className="font-mono">{API_URL}/docs</span>. Frontend talks to <span className="font-mono">NEXT_PUBLIC_API_URL</span> only — no secrets in browser code.
          </div>
        </Card>
      </div>
    </div>
  );
}
