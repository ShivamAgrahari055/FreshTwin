"use client";
import { useEffect, useState } from "react";
import { Printer } from "lucide-react";
import { api, type Batch, type Prediction, type Simulation, type Reading } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, StatCard, SeverityBadge, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import SimChart from "@/components/SimChart";

interface SituationResult {
  commodity: string; variety: string; risk_level: string; action: string; action_summary: string;
  safe_hold_hours: number; safe_hold_days: number; safe_hold_range_hours: [number, number];
  recommended_remove_by: string; quality_after_48h: number; energy_kwh_over_horizon: number;
  biot_check: { biot_number: number; lumped_capacitance_strictly_valid: boolean; interpretation: string };
  literature_calibration: { source: string; fitted_k_ref_per_hour: number; fitted_activation_energy_j_mol: number; mae_days: number };
  gov_market: {
    destination: string; market: string; modal_price_inr_per_quintal: number; batch_market_value_inr: number;
    projected_value_at_risk_48h_inr: number; rent_48h_inr?: number; sell_today_net_inr?: number;
    hold_48h_net_inr?: number; economic_verdict?: string; price_source: string; weather_source: string;
  };
  readings: Reading[]; disclaimer: string;
}

export default function PredictionsPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [pred, setPred] = useState<Prediction | null>(null);
  const [sim, setSim] = useState<Simulation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Situation Advisor state
  const [sitComm, setSitComm] = useState("mango");
  const [sitWeight, setSitWeight] = useState(800);
  const [sitInitT, setSitInitT] = useState(30);
  const [sitStoreT, setSitStoreT] = useState(12.5);
  const [sitRh, setSitRh] = useState(88);
  const [sitDest, setSitDest] = useState("Lucknow");
  const [sitRent, setSitRent] = useState(150);
  const [sitBusy, setSitBusy] = useState(false);
  const [sit, setSit] = useState<SituationResult | null>(null);

  const runSituation = async () => {
    setSitBusy(true); setError("");
    try {
      setSit(await api.post<SituationResult>("/api/predictions/situation", {
        commodity: sitComm, weight_kg: sitWeight, initial_temperature_c: sitInitT,
        storage_temperature_c: sitStoreT, relative_humidity: sitRh, destination: sitDest,
        use_gov_weather: true, storage_rent_inr_per_day: sitRent,
      }));
    } catch (e) { setError(e instanceof Error ? e.message : "Situation advisor failed"); }
    finally { setSitBusy(false); }
  };

  useEffect(() => {
    api.get<Batch[]>("/api/batches").then((bs) => { setBatches(bs); if (bs[0]) setBatchId(bs[0].id); }).catch((e) => setError(e.message));
  }, []);

  const run = async () => {
    if (!batchId) return;
    setBusy(true); setError("");
    try {
      setPred(await api.post<Prediction>("/api/predictions/run", { batch_id: batchId }));
      const sims = await api.get<Simulation[]>(`/api/batches/${batchId}/simulations`);
      setSim(sims[0] ? await api.get<Simulation>(`/api/simulation/${sims[0].id}`) : null);
    } catch (e) { setError(e instanceof Error ? e.message : "Prediction failed"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0f2440]">Predictions</h1>
        <p className="text-sm text-slate-500">Remaining shelf life extrapolated from the latest simulation&apos;s degradation rate (physics-based), with a ±30% rate sensitivity range. Isolation Forest is used only as a synthetic-data outlier flag.</p>
      </div>
      {error && <ErrorState message={error} retry={() => setError("")} />}

      <Card title="Quick Situation Advisor — When should I remove / dispatch it?">
        <p className="mb-3 text-xs text-slate-500">Enter your current storage conditions to get a literature-calibrated safe hold window, Biot-number check, and ₹ market value at risk (AGMARKNET + Open-Meteo).</p>
        <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <label className="block"><span className={labelCls}>Commodity</span>
            <select className={inputCls} value={sitComm} onChange={(e) => setSitComm(e.target.value)}>
              <option value="mango">Mango (Dasheri)</option><option value="banana">Banana</option>
              <option value="tomato">Tomato</option><option value="potato">Potato</option>
            </select></label>
          <label className="block"><span className={labelCls}>Weight (kg)</span>
            <input type="number" min={10} className={inputCls} value={sitWeight} onChange={(e) => setSitWeight(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Initial temp (°C)</span>
            <input type="number" step={0.5} className={inputCls} value={sitInitT} onChange={(e) => setSitInitT(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Storage temp (°C)</span>
            <input type="number" step={0.5} className={inputCls} value={sitStoreT} onChange={(e) => setSitStoreT(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Humidity (%)</span>
            <input type="number" min={10} max={100} className={inputCls} value={sitRh} onChange={(e) => setSitRh(Number(e.target.value))} /></label>
          <label className="block"><span className={labelCls}>Destination mandi</span>
            <select className={inputCls} value={sitDest} onChange={(e) => setSitDest(e.target.value)}>
              <option>Lucknow</option><option>Kanpur</option><option>Sitapur</option><option>Barabanki</option><option>Ayodhya</option>
            </select></label>
          <label className="block"><span className={labelCls}>Storage rent (₹/day)</span>
            <input type="number" min={0} step={50} className={inputCls} value={sitRent} onChange={(e) => setSitRent(Number(e.target.value))} /></label>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <button className={btnPrimary} disabled={sitBusy} onClick={runSituation}>{sitBusy ? "Analyzing situation…" : "Check safe hold & removal window"}</button>
          {sit && <button className={btnGhost} onClick={() => window.print()}><Printer className="h-4 w-4" /> Print Report</button>}
        </div>
        {sit && (
          <div className="mt-4 space-y-4 border-t border-slate-200 pt-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard label="Recommended action" value={sit.action.replaceAll("_", " ")} sub={sit.risk_level.toUpperCase() + " risk"} tone={sit.risk_level === "high" ? "text-red-600" : sit.risk_level === "medium" ? "text-amber-600" : "text-emerald-700"} />
              <StatCard label="Safe hold window" value={`${sit.safe_hold_days} days`} sub={`${sit.safe_hold_hours} h (${sit.safe_hold_range_hours[0]}–${sit.safe_hold_range_hours[1]} h)`} />
              <StatCard label="Remove / dispatch by" value={new Date(sit.recommended_remove_by).toLocaleDateString()} sub={new Date(sit.recommended_remove_by).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} />
              <StatCard label="Batch value / 48h risk" value={`₹${sit.gov_market.batch_market_value_inr.toLocaleString()}`} sub={`48h risk ₹${sit.gov_market.projected_value_at_risk_48h_inr.toLocaleString()} @₹${sit.gov_market.modal_price_inr_per_quintal}/qtl`} />
            </div>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700 ring-1 ring-slate-200"><b>Guidance:</b> {sit.action_summary}</p>
            {sit.gov_market.economic_verdict && (
              <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 ring-1 ring-emerald-200">
                <b>Hold vs. Sell Today:</b> {sit.gov_market.economic_verdict} (Sell today: ₹{(sit.gov_market.sell_today_net_inr ?? 0).toLocaleString()} · Hold 48h net: ₹{(sit.gov_market.hold_48h_net_inr ?? 0).toLocaleString()})
              </p>
            )}
            <div className="grid gap-3 text-xs text-slate-500 lg:grid-cols-2">
              <p><b>Biot Check:</b> {sit.biot_check.interpretation}</p>
              <p><b>Literature Fit:</b> {sit.literature_calibration.source} (MAE ±{sit.literature_calibration.mae_days} d) · Weather: {sit.gov_market.weather_source}</p>
            </div>
            <SimChart readings={sit.readings} mode="quality" />
          </div>
        )}
      </Card>

      <Card>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block min-w-64 flex-1"><span className={labelCls}>Batch</span>
            <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.commodity} · {b.variety}</option>)}
            </select></label>
          <button className={btnPrimary} disabled={busy || !batchId} onClick={run}>{busy ? "Computing…" : "Run prediction"}</button>
        </div>
      </Card>

      {!pred && !busy && <EmptyState message="Select a batch and run a prediction. If the batch has no stored simulation, a baseline in-memory run is used and labelled as such." />}
      {busy && <Spinner label="Computing physics-based prediction…" />}

      {pred && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatCard label="Risk level" value={<span className="inline-flex items-center gap-2"><SeverityBadge level={pred.risk_level} /></span>} sub={pred.method_class.split("(")[0]} />
            <StatCard label="Current quality index" value={pred.current_quality_index.toFixed(1)} sub={`threshold ${pred.quality_threshold}`} />
            <StatCard label="Remaining shelf life" value={`${pred.remaining_shelf_life_hours.toFixed(0)} h`} sub={`range ${pred.remaining_shelf_life_range_hours[0].toFixed(0)}–${pred.remaining_shelf_life_range_hours[1].toFixed(0)} h (±30% rate)`} />
            <StatCard label="Degradation rate now" value={`${pred.current_degradation_rate_per_hour.toFixed(5)}/h`} sub={`mean product ${pred.mean_product_temperature_c.toFixed(1)} °C`} />
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Main risk factors (from retrieved simulation data)">
              <ul className="list-disc space-y-2 pl-5 text-sm text-slate-700">
                {pred.factors.map((f, i) => <li key={i}>{f}</li>)}
              </ul>
              <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-500 ring-1 ring-slate-200">{pred.disclaimer}</p>
            </Card>
            <Card title="Method transparency">
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Method</dt><dd className="text-right font-medium">{pred.method}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Source</dt><dd className="text-right font-medium">{(pred as unknown as Record<string, string>)["source_simulation"] || "latest stored simulation"}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Parameter status</dt><dd className="text-right font-medium">{pred.parameter_status}</dd></div>
                {pred.gov_provenance && (
                  <>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Envelope source</dt><dd className="text-right font-medium">{pred.gov_provenance.envelope_source || "ICAR-CISH / NHB"}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Mandi price ({pred.gov_provenance.agmarknet_market})</dt><dd className="text-right font-medium">₹{pred.gov_provenance.modal_price_inr_per_quintal.toLocaleString()}/qtl</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Batch value / at risk</dt><dd className="text-right font-medium">₹{pred.gov_provenance.batch_market_value_inr.toLocaleString()} / <span className="text-red-600">₹{pred.gov_provenance.estimated_value_at_risk_inr.toLocaleString()}</span></dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-slate-500">Price source</dt><dd className="text-right text-xs text-slate-600">{pred.gov_provenance.price_source}</dd></div>
                  </>
                )}
              </dl>
              <p className="mt-3 text-xs leading-relaxed text-slate-500">{pred.ml_outlier_note}</p>
              <p className="mt-2 text-xs leading-relaxed text-slate-400">Honest labelling: this is a physics-based estimate on illustrative parameters plus a demonstration-only outlier check — not a validated ML accuracy claim. With little data, the range above is the uncertainty communication.</p>
            </Card>
          </div>
          {sim?.readings && (
            <Card title={`Quality trajectory from latest simulation of ${batchId}`}>
              <SimChart readings={sim.readings} mode="quality" />
            </Card>
          )}
        </div>
      )}
    </div>
  );
}
