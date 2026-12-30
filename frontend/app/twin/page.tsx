"use client";
import { useCallback, useEffect, useState } from "react";
import { Play, GitCompareArrows } from "lucide-react";
import { api, type Batch, type Simulation } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, StatCard, inputCls, labelCls, btnPrimary, btnGhost, SeverityBadge } from "@/components/ui";
import SimChart from "@/components/SimChart";

interface CompareResp {
  batch_id: string; commodity: string; envelope_c: [number, number];
  scenarios: { name: string; final_quality: number; final_temperature_c: number; energy_kwh: number; quality_range: [number, number]; chilling_exposure_hours: number }[];
}

function Slider({ label, tip, value, onChange, min, max, step = 0.5, unit }: {
  label: string; tip?: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit: string;
}) {
  return (
    <label className="block" title={tip}>
      <span className={labelCls}>{label} — <b className="text-slate-800">{value}{unit}</b></span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-emerald-600" />
      {tip && <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">{tip}</span>}
    </label>
  );
}

export default function TwinPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [scenario, setScenario] = useState("normal");
  const [duration, setDuration] = useState(96);
  const [interval, setInterval] = useState(30);
  const [setpoint, setSetpoint] = useState<number | null>(null);
  const [outside, setOutside] = useState(32);
  const [humidity, setHumidity] = useState<number | null>(null);
  const [initialTemp, setInitialTemp] = useState<number | null>(null);
  const [cooling, setCooling] = useState(12);
  const [mass, setMass] = useState<number | null>(null);
  const [severity, setSeverity] = useState(0.7);
  const [seed, setSeed] = useState(42);
  const [useGovWeather, setUseGovWeather] = useState(true);
  const [result, setResult] = useState<Simulation | null>(null);
  const [compare, setCompare] = useState<CompareResp | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(() => {
    api.get<Batch[]>("/api/batches").then((bs) => {
      setBatches(bs);
      if (bs[0] && !batchId) setBatchId(bs[0].id);
    }).catch((e) => setError(e.message)).finally(() => setLoading(false));
  }, [batchId]);
  useEffect(load, [load]);

  const batch = batches.find((b) => b.id === batchId);
  const body = () => ({
    batch_id: batchId, scenario, duration_hours: duration, interval_minutes: interval,
    temperature_c: setpoint, outside_temperature_c: outside, humidity,
    initial_temperature_c: initialTemp, cooling_coefficient: cooling, mass_kg: mass,
    severity, seed, purpose: "what_if", use_gov_weather: useGovWeather,
  });

  const run = async () => {
    setBusy(true); setError("");
    try { setResult(await api.post<Simulation>("/api/simulation/run", body())); }
    catch (e) { setError(e instanceof Error ? e.message : "Simulation failed"); }
    finally { setBusy(false); }
  };
  const runCompare = async () => {
    setBusy(true); setError(""); setCompare(null);
    try { setCompare(await api.post<CompareResp>("/api/simulation/compare", body())); }
    catch (e) { setError(e instanceof Error ? e.message : "Comparison failed"); }
    finally { setBusy(false); }
  };

  if (loading) return <Spinner label="Loading batches for twin lab…" />;
  if (batches.length === 0) return <EmptyState message="No batches yet — create one in Batch Management first." />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0f2440]">Digital Twin Lab</h1>
        <p className="text-sm text-slate-500">
          Lumped-capacitance heat transfer <span className="font-mono">m·Cp·dTp/dt = h·A·(Ta−Tp)</span> (SciPy RK45) + first-order Arrhenius quality kinetics.
          Outputs are simulated estimates on illustrative parameters — never experimental performance.
        </p>
      </div>
      {error && <ErrorState message={error} retry={() => setError("")} />}

      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card title="Simulation controls">
          <div className="space-y-4">
            <label className="block"><span className={labelCls}>Batch</span>
              <select className={inputCls} value={batchId} onChange={(e) => { setBatchId(e.target.value); setSetpoint(null); setInitialTemp(null); setHumidity(null); setMass(null); }}>
                {batches.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.commodity} · {b.variety}</option>)}
              </select>
              {batch && <span className="mt-1 block text-[11px] text-slate-400">Batch defaults: {batch.storage_temperature_c} °C, {batch.relative_humidity}% RH, {batch.weight_kg} kg, start {batch.initial_temperature_c} °C. Sliders below override when moved.</span>}
            </label>
            <label className="block"><span className={labelCls}>Scenario</span>
              <select className={inputCls} value={scenario} onChange={(e) => setScenario(e.target.value)}>
                <option value="normal">Normal operation</option>
                <option value="spike">Temperature spike (disturbance window)</option>
                <option value="failure">Cooling failure (air → outside temp)</option>
                <option value="humidity">Humidity drop disturbance</option>
              </select></label>
            <Slider label="Duration" tip="Total simulated storage window." value={duration} onChange={setDuration} min={6} max={240} step={6} unit=" h" />
            <Slider label="Storage setpoint override" tip="Leave at batch default after selection by choosing the batch value (~" value={setpoint ?? batch?.storage_temperature_c ?? 12} onChange={setSetpoint} min={2} max={25} step={0.5} unit=" °C" />
            <Slider label="Outside ambient" tip="Surrounding air temperature used for envelope heat load & failure case." value={outside} onChange={setOutside} min={10} max={48} step={1} unit=" °C" />
            <Slider label="Humidity override" tip="Relative humidity; outside the commodity band it increases the illustrative degradation/ moisture term." value={humidity ?? batch?.relative_humidity ?? 90} onChange={setHumidity} min={20} max={100} step={1} unit=" %" />
            <Slider label="Initial product temp override" tip="Product temperature at t=0 (e.g. field heat after harvest)." value={initialTemp ?? batch?.initial_temperature_c ?? 30} onChange={setInitialTemp} min={5} max={45} step={0.5} unit=" °C" />
            <Slider label="Cooling coefficient h" tip="Effective convective coefficient (W/m²K) — higher = faster equilibration. Illustrative." value={cooling} onChange={setCooling} min={3} max={40} step={1} unit="" />
            <Slider label="Product mass override" tip="Total batch mass; surface area scales as m^(2/3)." value={mass ?? batch?.weight_kg ?? 500} onChange={setMass} min={50} max={3000} step={10} unit=" kg" />
            <Slider label="Disturbance severity" tip="0 = none, 1 = full disturbance in the middle 35–65% window." value={severity} onChange={setSeverity} min={0} max={1} step={0.1} unit="" />
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={useGovWeather} onChange={(e) => setUseGovWeather(e.target.checked)} className="h-4 w-4 accent-emerald-600" />
              Use facility diurnal weather profile (Open-Meteo / UP curve)
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block"><span className={labelCls}>Sampling interval (min)</span>
                <select className={inputCls} value={interval} onChange={(e) => setInterval(Number(e.target.value))}>
                  <option value={15}>15</option><option value={30}>30</option><option value={60}>60</option><option value={120}>120</option>
                </select></label>
              <label className="block"><span className={labelCls}>Random seed (reproducible)</span>
                <input type="number" min={0} className={inputCls} value={seed} onChange={(e) => setSeed(Number(e.target.value))} /></label>
            </div>
            <div className="flex flex-col gap-2 pt-1">
              <button className={btnPrimary} disabled={busy || !batchId} onClick={run}><Play className="h-4 w-4" />{busy ? "Integrating…" : "Run simulation"}</button>
              <button className={btnGhost} disabled={busy || !batchId} onClick={runCompare}><GitCompareArrows className="h-4 w-4" />Compare 3 scenarios (what-if)</button>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Model assumptions: lumped (uniform) produce temperature, constant Cp, effective area ∝ m^(2/3), first-order Arrhenius degradation anchored at 12 °C, plus a separate chilling-injury term below the commodity threshold. See Settings → Engineering for parameter status.
            </p>
          </div>
        </Card>

        <div className="space-y-5">
          {compare && (
            <Card title={`What-if comparison — ${compare.batch_id} (${compare.commodity}, envelope ${compare.envelope_c[0]}–${compare.envelope_c[1]} °C)`}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                    <th className="py-2 pr-3">Scenario</th><th className="pr-3">Final quality</th><th className="pr-3">Quality range (±30% rate)</th>
                    <th className="pr-3">Final product °C</th><th className="pr-3">Energy kWh</th><th>Chilling h</th>
                  </tr></thead>
                  <tbody>{compare.scenarios.map((s) => (
                    <tr key={s.name} className="border-b border-slate-100">
                      <td className="py-2 pr-3 font-medium">{s.name.replaceAll("_", " ")}</td>
                      <td className="pr-3 tabular-nums font-semibold">{s.final_quality.toFixed(1)}</td>
                      <td className="pr-3 tabular-nums">{s.quality_range[0].toFixed(1)} – {s.quality_range[1].toFixed(1)}</td>
                      <td className="pr-3 tabular-nums">{s.final_temperature_c.toFixed(1)}</td>
                      <td className="pr-3 tabular-nums">{s.energy_kwh.toFixed(2)}</td>
                      <td className="tabular-nums">{s.chilling_exposure_hours.toFixed(1)}</td>
                    </tr>))}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-slate-500">“Improved cooling” uses the coldest setpoint inside the commodity envelope; “fluctuation/failure” drives air toward outside temperature mid-run. Ranges are ±30% degradation-rate sensitivity, not confidence intervals.</p>
            </Card>
          )}

          {result?.readings ? (
            <>
              <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
                <StatCard label="Final quality" value={result.summary.final_quality.toFixed(1)} sub={`range ${result.summary.quality_range[0].toFixed(1)}–${result.summary.quality_range[1].toFixed(1)}`} />
                <StatCard label="Final product temp" value={`${result.summary.final_temperature_c.toFixed(1)} °C`} sub={`mean air ${result.summary.mean_temperature_c.toFixed(1)} °C`} />
                <StatCard label="Energy used" value={`${result.summary.energy_kwh.toFixed(2)} kWh`} sub="illustrative envelope+COP model" />
                <StatCard label="Thermal exposure" value={`${result.summary.thermal_exposure_degree_hours.toFixed(0)} °C·h`} sub={`chilling ${result.summary.chilling_exposure_hours.toFixed(1)} h`} />
              </div>
              <Card title="Product & ambient temperature trajectory">
                <SimChart readings={result.readings} mode="temp" />
                <p className="mt-2 text-xs text-slate-500">Seed {String(result.config.seed)} · scenario {String(result.config.scenario)} · parameters: {result.summary.parameter_status}. Re-running with the same seed reproduces this run exactly.</p>
              </Card>
              <Card title="Estimated quality trajectory (Arrhenius, illustrative)">
                <SimChart readings={result.readings} mode="quality" />
              </Card>
              <Card title="Cumulative energy">
                <SimChart readings={result.readings} mode="energy" />
              </Card>
              {result.alerts && result.alerts.length > 0 && (
                <Card title={`Anomalies detected in this run (${result.alerts.length})`}>
                  <ul className="divide-y divide-slate-100">
                    {result.alerts.slice(0, 8).map((a) => (
                      <li key={a.id} className="flex items-start gap-3 py-2.5">
                        <SeverityBadge level={a.severity} />
                        <div><p className="text-sm font-medium">{a.batch_id} · {a.parameter} = {a.observed_value.toFixed(1)} <span className="text-xs font-normal text-slate-400">(expected {a.expected_range})</span></p>
                        <p className="text-xs text-slate-500">{a.explanation}</p></div>
                      </li>
                    ))}
                  </ul>
                </Card>
              )}
            </>
          ) : !compare && (
            <EmptyState message="Configure the twin on the left and press “Run simulation” — or run the 3-scenario what-if comparison. Results (temperature, quality, energy, alerts) are computed by the backend physics service and stored." />
          )}
        </div>
      </div>
    </div>
  );
}
