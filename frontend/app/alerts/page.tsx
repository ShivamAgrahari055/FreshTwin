"use client";
import { useEffect, useMemo, useState } from "react";
import { Check, Copy, MessageCircle } from "lucide-react";
import { api, type Alert, type Batch } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, SeverityBadge, inputCls, btnGhost } from "@/components/ui";

export default function AlertsPage() {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [batchId, setBatchId] = useState("");
  const [severity, setSeverity] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [ackBusy, setAckBusy] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [copiedMsg, setCopiedMsg] = useState("");

  const copyHindiAlert = async (a: Alert) => {
    const sev = a.severity === "high" ? "उच्च चेतावनी" : "चेतावनी";
    const msg = `${sev} (FreshTwin AI): बैच ${a.batch_id} में ${a.parameter.replaceAll("_", " ")} = ${a.observed_value.toFixed(1)} दर्ज हुआ (अपेक्षित: ${a.expected_range})। ${a.suggested_action}`;
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(msg);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const ta = document.createElement("textarea");
        ta.value = msg;
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    setCopiedId(a.id);
    setCopiedMsg(msg);
    setTimeout(() => setCopiedId(""), 3500);
  };

  const load = () => {
    setLoading(true); setError("");
    api.get<Alert[]>("/api/alerts?limit=300").then(setAlerts)
      .catch((e) => setError(e.message)).finally(() => setLoading(false));
  };
  useEffect(() => {
    load();
    api.get<Batch[]>("/api/batches").then(setBatches).catch(() => undefined);
  }, []);

  const shown = useMemo(() => alerts.filter((a) =>
    (!batchId || a.batch_id === batchId) && (!severity || a.severity === severity) && (!onlyOpen || !a.acknowledged)
  ), [alerts, batchId, severity, onlyOpen]);

  const ack = async (id: string) => {
    setAckBusy(id);
    try {
      const updated = await api.post<Alert>(`/api/alerts/${id}/acknowledge`);
      setAlerts((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (e) { setError(e instanceof Error ? e.message : "Acknowledge failed"); }
    finally { setAckBusy(""); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0f2440]">Anomaly Monitoring</h1>
        <p className="text-sm text-slate-500">Rule-based episodes over simulated readings: temperature spikes/drops beyond the commodity envelope, humidity excursions, power outliers, and sudden ambient jumps.</p>
      </div>
      {error && <ErrorState message={error} retry={load} />}
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <select className={inputCls + " w-52"} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
            <option value="">All batches</option>{batches.map((b) => <option key={b.id}>{b.id}</option>)}
          </select>
          <select className={inputCls + " w-40"} value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">All severities</option><option>high</option><option>medium</option><option>low</option>
          </select>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} className="accent-emerald-600" /> Unacknowledged only
          </label>
          <span className="ml-auto text-xs text-slate-400">{shown.length} of {alerts.length} alerts</span>
        </div>
        {loading ? <Spinner label="Loading alerts…" /> : shown.length === 0 ? <EmptyState message="No alerts match these filters." /> : (
          <div className="space-y-3">
            {shown.map((a) => (
              <article key={a.id} className={`rounded-xl ring-1 p-4 ${a.acknowledged ? "bg-slate-50 ring-slate-200 opacity-70" : "bg-white ring-slate-200"}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <SeverityBadge level={a.severity} />
                  <b className="text-sm text-[#0f2440]">{a.batch_id}</b>
                  <span className="text-sm text-slate-700">{a.parameter.replaceAll("_", " ")}</span>
                  <span className="font-semibold tabular-nums">{a.observed_value.toFixed(1)}</span>
                  <span className="text-xs text-slate-400">expected: {a.expected_range}</span>
                  <span className="text-xs text-slate-400">{new Date(a.timestamp).toLocaleString()}</span>
                  <div className="ml-auto flex items-center gap-2">
                    <button onClick={() => copyHindiAlert(a)} className={btnGhost + " !py-1.5 text-xs"} title="Copy Hindi WhatsApp/SMS alert">
                      <Copy className="h-3.5 w-3.5" />{copiedId === a.id ? "Copied!" : "Hindi SMS"}
                    </button>
                    {!a.acknowledged ? (
                      <button disabled={ackBusy === a.id} onClick={() => ack(a.id)} className={btnGhost + " !py-1.5 text-xs"}>
                        <Check className="h-3.5 w-3.5" />{ackBusy === a.id ? "…" : "Acknowledge"}
                      </button>
                    ) : (
                      <span className="text-[11px] font-semibold text-emerald-700">ACKNOWLEDGED</span>
                    )}
                  </div>
                </div>
                <p className="mt-2 text-sm text-slate-600">{a.explanation}</p>
                <p className="mt-1 text-xs text-emerald-800"><b>Suggested action:</b> {a.suggested_action}</p>
                {copiedId === a.id && copiedMsg && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900 ring-1 ring-emerald-200">
                    <span><b>Copied Hindi Alert:</b> {copiedMsg}</span>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(copiedMsg)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" /> Open WhatsApp
                    </a>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
