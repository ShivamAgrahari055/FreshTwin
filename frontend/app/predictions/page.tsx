"use client";
import { useEffect, useState } from "react";
import { api, type Batch, type Prediction, type Simulation } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, StatCard, SeverityBadge, inputCls, labelCls, btnPrimary } from "@/components/ui";
import SimChart from "@/components/SimChart";

export default function PredictionsPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [pred, setPred] = useState<Prediction | null>(null);
  const [sim, setSim] = useState<Simulation | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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
