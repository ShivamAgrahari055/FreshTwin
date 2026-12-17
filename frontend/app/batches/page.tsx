"use client";
import { useEffect, useMemo, useState } from "react";
import { Pencil, Plus, Trash2, X, History } from "lucide-react";
import { api, type Batch, type Facility, type Simulation } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";
import SimChart from "@/components/SimChart";

const DESTINATIONS = ["Lucknow", "Kanpur", "Sitapur", "Barabanki", "Ayodhya"];
const COMMODITIES = ["mango", "banana", "tomato", "potato"];

type Form = Record<string, string>;
const emptyForm = (facilities: Facility[]): Form => ({
  id: "", commodity: "mango", variety: "", origin: "Malihabad, UP", weight_kg: "500",
  harvest_date: new Date().toISOString().slice(0, 10), initial_temperature_c: "30",
  storage_temperature_c: "12", relative_humidity: "90", storage_duration_hours: "96",
  initial_quality: "98", facility_id: facilities[0]?.id || "", status: "stored",
  delivery_deadline: "", destination: "Lucknow",
});

export default function BatchesPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [commodity, setCommodity] = useState("");
  const [status, setStatus] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<Form>({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailSims, setDetailSims] = useState<Simulation[]>([]);
  const [activeSim, setActiveSim] = useState<Simulation | null>(null);

  const load = () => {
    setError(""); setLoading(true);
    Promise.all([api.get<Batch[]>("/api/batches"), api.get<Facility[]>("/api/facilities")])
      .then(([b, f]) => { setBatches(b); setFacilities(f); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = useMemo(() => batches.filter((b) =>
    (!commodity || b.commodity === commodity) && (!status || b.status === status) &&
    (!search || `${b.id} ${b.variety} ${b.origin}`.toLowerCase().includes(search.toLowerCase()))
  ), [batches, commodity, status, search]);

  const openCreate = () => { setEditing(null); setForm(emptyForm(facilities)); setFormError(""); setFormOpen(true); };
  const openEdit = (b: Batch) => {
    setEditing(b.id);
    setForm({ id: b.id, commodity: b.commodity, variety: b.variety, origin: b.origin, weight_kg: String(b.weight_kg),
      harvest_date: b.harvest_date, initial_temperature_c: String(b.initial_temperature_c),
      storage_temperature_c: String(b.storage_temperature_c), relative_humidity: String(b.relative_humidity),
      storage_duration_hours: String(b.storage_duration_hours), initial_quality: String(b.initial_quality),
      facility_id: b.facility_id, status: b.status, delivery_deadline: b.delivery_deadline || "", destination: b.destination });
    setFormError(""); setFormOpen(true);
  };

  const submit = async () => {
    setFormError(""); setBusy(true);
    const payload = {
      id: form.id.trim(), commodity: form.commodity, variety: form.variety, origin: form.origin,
      weight_kg: Number(form.weight_kg), harvest_date: form.harvest_date,
      initial_temperature_c: Number(form.initial_temperature_c), storage_temperature_c: Number(form.storage_temperature_c),
      relative_humidity: Number(form.relative_humidity), storage_duration_hours: Number(form.storage_duration_hours),
      initial_quality: Number(form.initial_quality), facility_id: form.facility_id, status: form.status,
      delivery_deadline: form.delivery_deadline ? new Date(form.delivery_deadline).toISOString() : null,
      destination: form.destination,
    };
    try {
      if (editing) await api.put(`/api/batches/${editing}`, payload);
      else await api.post("/api/batches", payload);
      setFormOpen(false); load();
    } catch (e) { setFormError(e instanceof Error ? e.message : "Save failed"); }
    finally { setBusy(false); }
  };

  const remove = async (id: string) => {
    if (!confirm(`Delete batch ${id}? Its simulations and alerts will be removed.`)) return;
    try { await api.del(`/api/batches/${id}`); load(); } catch (e) { setError(e instanceof Error ? e.message : "Delete failed"); }
  };

  const openDetail = async (id: string) => {
    setDetailId(id); setActiveSim(null);
    try {
      const sims = await api.get<Simulation[]>(`/api/batches/${id}/simulations`);
      setDetailSims(sims);
      if (sims[0]) setActiveSim(await api.get<Simulation>(`/api/simulation/${sims[0].id}`));
    } catch (e) { setError(e instanceof Error ? e.message : "Failed to load history"); }
  };

  const field = (label: string, key: string, opts?: { type?: string; min?: string; max?: string; step?: string }) => (
    <label className="block"><span className={labelCls}>{label}</span>
      <input type={opts?.type || "text"} step={opts?.step} min={opts?.min} max={opts?.max} required
        className={inputCls} value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>
  );

  if (loading) return <Spinner label="Loading batches…" />;
  if (error && batches.length === 0) return <ErrorState message={error} retry={load} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0f2440]">Batch Management</h1>
          <p className="text-sm text-slate-500">Create, edit and inspect agricultural batches. Commodity parameters differ per produce type.</p>
        </div>
        <button onClick={openCreate} className={btnPrimary}><Plus className="h-4 w-4" /> New batch</button>
      </div>
      {error && <ErrorState message={error} retry={load} />}

      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          <input className={inputCls} placeholder="Search ID, variety, origin…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className={inputCls} value={commodity} onChange={(e) => setCommodity(e.target.value)}>
            <option value="">All commodities</option>{COMMODITIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option><option>stored</option><option>in_transit</option><option>delivered</option>
          </select>
        </div>
        {filtered.length === 0 ? <EmptyState message="No batches match. Create one with “New batch”." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-400">
                <th className="py-2 pr-3">Batch</th><th className="pr-3">Commodity</th><th className="pr-3">Weight</th>
                <th className="pr-3">Storage</th><th className="pr-3">Facility</th><th className="pr-3">Destination</th><th className="pr-3">Status</th><th>Actions</th>
              </tr></thead>
              <tbody>
                {filtered.map((b) => (
                  <tr key={b.id} className="border-b border-slate-100 hover:bg-slate-50">
                    <td className="py-2.5 pr-3"><button onClick={() => openDetail(b.id)} className="font-semibold text-emerald-700 hover:underline">{b.id}</button>
                      <span className="block text-xs text-slate-500">{b.variety} · {b.origin}</span></td>
                    <td className="pr-3 capitalize">{b.commodity}</td>
                    <td className="pr-3 tabular-nums">{b.weight_kg.toLocaleString()} kg</td>
                    <td className="pr-3 tabular-nums">{b.storage_temperature_c} °C · {b.relative_humidity}% RH</td>
                    <td className="pr-3 text-xs text-slate-500">{b.facility_name || b.facility_id}</td>
                    <td className="pr-3">{b.destination}</td>
                    <td className="pr-3"><span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold">{b.status}</span></td>
                    <td><div className="flex gap-1">
                      <button title="History" onClick={() => openDetail(b.id)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><History className="h-4 w-4" /></button>
                      <button title="Edit" onClick={() => openEdit(b)} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"><Pencil className="h-4 w-4" /></button>
                      <button title="Delete" onClick={() => remove(b.id)} className="rounded-md p-1.5 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {detailId && (
        <Card title={`History — ${detailId}`} right={<button onClick={() => setDetailId(null)} className="text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>}>
          {detailSims.length === 0 ? <p className="text-sm text-slate-500">No simulations yet for this batch. Run one in the Digital Twin lab.</p> : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                {detailSims.map((s) => (
                  <button key={s.id} onClick={() => api.get<Simulation>(`/api/simulation/${s.id}`).then(setActiveSim)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ring-1 ${activeSim?.id === s.id ? "bg-emerald-600 text-white ring-emerald-600" : "bg-white ring-slate-300 hover:bg-slate-50"}`}>
                    {String(s.config.scenario || "run")} · Q {s.summary.final_quality.toFixed(1)}
                  </button>
                ))}
              </div>
              {activeSim?.readings && <SimChart readings={activeSim.readings} mode="temp" />}
              {activeSim?.readings && <SimChart readings={activeSim.readings} mode="quality" />}
            </div>
          )}
        </Card>
      )}

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4" onClick={() => setFormOpen(false)}>
          <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-6 shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#0f2440]">{editing ? `Edit ${editing}` : "New agricultural batch"}</h2>
              <button onClick={() => setFormOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="h-5 w-5" /></button>
            </div>
            {formError && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {field("Batch ID", "id")}
              <label className="block"><span className={labelCls}>Commodity</span>
                <select className={inputCls} value={form.commodity} onChange={(e) => setForm({ ...form, commodity: e.target.value })}>
                  {COMMODITIES.map((c) => <option key={c}>{c}</option>)}</select></label>
              {field("Variety", "variety")}
              {field("Origin", "origin")}
              {field("Weight (kg)", "weight_kg", { type: "number", min: "0.1", step: "any" })}
              {field("Harvest date", "harvest_date", { type: "date" })}
              {field("Initial product temp (°C)", "initial_temperature_c", { type: "number", step: "any" })}
              {field("Storage temp (°C)", "storage_temperature_c", { type: "number", step: "any" })}
              {field("Relative humidity (%)", "relative_humidity", { type: "number", min: "0", max: "100", step: "any" })}
              {field("Storage duration (h)", "storage_duration_hours", { type: "number", min: "1", step: "any" })}
              {field("Initial quality (0–100)", "initial_quality", { type: "number", min: "1", max: "100", step: "any" })}
              <label className="block"><span className={labelCls}>Facility</span>
                <select className={inputCls} value={form.facility_id} onChange={(e) => setForm({ ...form, facility_id: e.target.value })}>
                  {facilities.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label>
              <label className="block"><span className={labelCls}>Status</span>
                <select className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  <option>stored</option><option>in_transit</option><option>delivered</option></select></label>
              <label className="block"><span className={labelCls}>Destination</span>
                <select className={inputCls} value={form.destination} onChange={(e) => setForm({ ...form, destination: e.target.value })}>
                  {DESTINATIONS.map((d) => <option key={d}>{d}</option>)}</select></label>
              <label className="block"><span className={labelCls}>Delivery deadline (optional)</span>
                <input type="datetime-local" className={inputCls} value={form.delivery_deadline || ""} onChange={(e) => setForm({ ...form, delivery_deadline: e.target.value })} /></label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button className={btnGhost} onClick={() => setFormOpen(false)}>Cancel</button>
              <button className={btnPrimary} disabled={busy} onClick={submit}>{busy ? "Saving…" : editing ? "Save changes" : "Create batch"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
