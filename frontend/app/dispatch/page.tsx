"use client";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { api } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, SeverityBadge, btnPrimary } from "@/components/ui";

const MapView = dynamic(() => import("@/components/MapView"), { ssr: false, loading: () => <Spinner label="Loading map…" /> });

interface Item {
  batch_id: string; commodity: string; destination: string; facility_name: string | null;
  facility_coords: [number, number] | null; destination_coords: [number, number];
  distance_km: number; estimated_travel_hours: number; weight_kg: number; priority_score: number;
  score_breakdown: Record<string, number>; remaining_shelf_life_hours: number;
  current_quality_index: number; risk_level: string; reasons: string[];
}
interface Plan { method: string; assumptions: string; order: string[]; items: Item[] }

export default function DispatchPage() {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const run = () => {
    setBusy(true); setError("");
    api.post<Plan>("/api/dispatch/optimize").then(setPlan)
      .catch((e) => setError(e.message)).finally(() => setBusy(false));
  };
  useEffect(() => { run(); }, []);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0f2440]">Smart Dispatch</h1>
          <p className="text-sm text-slate-500">Transparent priority = 40·RSL urgency + 30·quality risk + 20·deadline urgency + 10·weight. Sample UP locations only — no live traffic/GPS.</p>
        </div>
        <button className={btnPrimary} disabled={busy} onClick={run}>{busy ? "Computing…" : "Recompute dispatch plan"}</button>
      </div>
      {error && <ErrorState message={error} retry={run} />}
      {!plan && !error && <Spinner label="Computing priority order…" />}
      {plan && plan.items.length === 0 && <EmptyState message="No active (non-delivered) batches to dispatch." />}
      {plan && plan.items.length > 0 && (
        <div className="grid gap-6 xl:grid-cols-[1fr_1.1fr]">
          <Card title="Recommended dispatch order">
            <ol className="space-y-3">
              {plan.items.map((it, i) => (
                <li key={it.batch_id} className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#0f2440] text-xs font-bold text-white">{i + 1}</span>
                    <b className="text-[#0f2440]">{it.batch_id}</b>
                    <span className="capitalize text-sm text-slate-600">{it.commodity}</span>
                    <SeverityBadge level={it.risk_level} />
                    <span className="ml-auto rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-bold text-white">{it.priority_score}/100</span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {it.facility_name} → {it.destination} · {it.distance_km} km · ~{it.estimated_travel_hours} h @38 km/h · {it.weight_kg} kg · RSL {it.remaining_shelf_life_hours.toFixed(0)} h · Q {it.current_quality_index.toFixed(0)}
                  </p>
                  <p className="mt-1 text-xs text-slate-600"><b>Why:</b> {it.reasons.join("; ")}</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Score = RSL {it.score_breakdown.shelf_life_urgency} + quality {it.score_breakdown.quality_risk} + deadline {it.score_breakdown.deadline_urgency} + weight {it.score_breakdown.weight}
                  </p>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-xs text-slate-400">{plan.assumptions}</p>
          </Card>
          <Card title="Illustrative locations around Uttar Pradesh (sample routes)">
            <MapView items={plan.items} />
            <p className="mt-2 text-xs text-slate-400">Green = facility, amber = sample destination city. Dashed lines are illustrative straight-line routes, not roads/traffic.</p>
          </Card>
        </div>
      )}
    </div>
  );
}
