"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Play, Square, Flame, Snowflake, Trash2, Radio } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, Legend } from "recharts";
import { api, API_URL, type Batch } from "@/lib/api";
import { Card, ErrorState, Spinner, EmptyState, StatCard, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";

interface TelemetryPoint {
  id: string;
  batch_id: string;
  device_id: string;
  is_virtual: boolean;
  timestamp: string;
  ambient_temperature_c: number;
  relative_humidity: number;
  power_kw: number;
  virtual_product_temperature_c: number;
  virtual_quality_index: number;
  alert_triggered: string | null;
  source: string;
}

export default function IoTPage() {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [batchId, setBatchId] = useState("");
  const [deviceId, setDeviceId] = useState("VIRT-ESP32-MAL-01");
  const [readings, setReadings] = useState<TelemetryPoint[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStream = useCallback((bid: string) => {
    if (!bid) return;
    api.get<{ readings: TelemetryPoint[] }>(`/api/iot/stream/${bid}`)
      .then((res) => setReadings(res.readings))
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    api.get<Batch[]>("/api/batches").then((bs) => {
      setBatches(bs);
      if (bs[0]) {
        setBatchId(bs[0].id);
        loadStream(bs[0].id);
      }
    }).catch((e) => setError(e.message));
  }, [loadStream]);

  const emitTick = useCallback(async (faultMode: "normal" | "door_spike" | "compressor_fault" = "normal") => {
    if (!batchId) return;
    setBusy(true);
    setError("");
    try {
      const pt = await api.post<TelemetryPoint>("/api/iot/virtual-sensor/tick", {
        batch_id: batchId,
        device_id: deviceId,
        fault_mode: faultMode,
        step_hours: 0.5,
      });
      setReadings((prev) => [...prev.slice(-59), pt]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Telemetry tick failed");
      setStreaming(false);
    } finally {
      setBusy(false);
    }
  }, [batchId, deviceId]);

  useEffect(() => {
    if (streaming && batchId) {
      timerRef.current = setInterval(() => {
        void emitTick("normal");
      }, 2500);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [streaming, batchId, emitTick]);

  const clear = async () => {
    if (!batchId) return;
    setStreaming(false);
    await api.del(`/api/iot/stream/${batchId}`);
    setReadings([]);
  };

  const latest = readings[readings.length - 1];
  const chartData = readings.map((r, i) => ({
    tick: i + 1,
    Air: r.ambient_temperature_c,
    Core: r.virtual_product_temperature_c,
    Quality: r.virtual_quality_index,
  }));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[#0f2440]">Virtual IoT Sensor &amp; Soft-Sensor Stream</h1>
          <p className="text-sm text-slate-500">
            Emulates chamber air telemetry (ESP32/MQTT-style) and runs FreshTwin&apos;s 1-step physics soft-sensor to estimate internal produce core temperature &amp; quality in real time.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">
          <Radio className="h-3.5 w-3.5" /> VIRTUAL SENSOR STREAM — SIMULATED TELEMETRY
        </span>
      </div>

      {error && <ErrorState message={error} retry={() => setError("")} />}

      <Card title="Virtual sensor node controls">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className={labelCls}>Target Batch</span>
            <select
              className={inputCls}
              value={batchId}
              onChange={(e) => {
                setStreaming(false);
                setBatchId(e.target.value);
                loadStream(e.target.value);
              }}
            >
              {batches.map((b) => (
                <option key={b.id} value={b.id}>{b.id} · {b.commodity} ({b.variety})</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={labelCls}>Virtual Device ID</span>
            <input className={inputCls} value={deviceId} onChange={(e) => setDeviceId(e.target.value)} />
          </label>
          <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
            <button className={btnPrimary} onClick={() => setStreaming((s) => !s)} disabled={!batchId}>
              {streaming ? <><Square className="h-4 w-4" /> Pause Stream</> : <><Play className="h-4 w-4" /> Start Live Stream</>}
            </button>
            <button className={btnGhost} onClick={() => emitTick("normal")} disabled={busy || !batchId}>+1 Normal Tick</button>
            <button className={btnGhost + " !text-amber-700 ring-amber-300 hover:bg-amber-50"} onClick={() => emitTick("door_spike")} disabled={busy || !batchId}>
              <Flame className="h-4 w-4" /> Inject Door Spike
            </button>
            <button className={btnGhost + " !text-red-700 ring-red-300 hover:bg-red-50"} onClick={() => emitTick("compressor_fault")} disabled={busy || !batchId}>
              <Snowflake className="h-4 w-4" /> Inject Fault
            </button>
            <button className={btnGhost} onClick={clear} disabled={!batchId || readings.length === 0}>
              <Trash2 className="h-4 w-4" /> Clear
            </button>
          </div>
        </div>
      </Card>

      {latest ? (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Chamber Air (Sensor)" value={`${latest.ambient_temperature_c.toFixed(1)} °C`} sub={`${latest.relative_humidity.toFixed(0)}% RH · ${latest.device_id}`} />
            <StatCard label="Virtual Core Temp (Soft-Sensor)" value={`${latest.virtual_product_temperature_c.toFixed(1)} °C`} sub="lumped-capacitance estimate" />
            <StatCard label="Virtual Quality Index" value={latest.virtual_quality_index.toFixed(2)} sub="Arrhenius 1-step decay" tone={latest.virtual_quality_index < 65 ? "text-red-600" : "text-emerald-700"} />
            <StatCard label="Power Draw" value={`${latest.power_kw.toFixed(2)} kW`} sub={latest.alert_triggered ? "ALERT TRIGGERED" : "Normal operation"} tone={latest.alert_triggered ? "text-red-600" : "text-slate-800"} />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Live chamber air vs. virtual core temperature (°C)">
              <div className="h-64">
                <ResponsiveContainer>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="tick" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip /><Legend />
                    <Line type="monotone" dataKey="Air" stroke="#d97706" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="Core" stroke="#0f766e" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
            <Card title="Virtual quality index trajectory">
              <div className="h-64">
                <ResponsiveContainer>
                  <LineChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="tick" tick={{ fontSize: 11 }} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                    <Tooltip /><Legend />
                    <Line type="monotone" dataKey="Quality" stroke="#059669" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card title={`Recent telemetry stream (${readings.length} packets)`}>
            <div className="max-h-56 overflow-y-auto">
              <table className="w-full text-left text-xs">
                <thead><tr className="border-b border-slate-200 text-slate-400">
                  <th className="py-1.5 pr-3">Time</th><th className="pr-3">Air °C</th><th className="pr-3">Core °C</th>
                  <th className="pr-3">RH %</th><th className="pr-3">Quality</th><th className="pr-3">Power kW</th><th>Status</th>
                </tr></thead>
                <tbody>{[...readings].reverse().slice(0, 15).map((r) => (
                  <tr key={r.id} className="border-b border-slate-100">
                    <td className="py-1.5 pr-3 tabular-nums text-slate-500">{new Date(r.timestamp).toLocaleTimeString()}</td>
                    <td className="pr-3 tabular-nums">{r.ambient_temperature_c.toFixed(1)}</td>
                    <td className="pr-3 tabular-nums font-semibold text-teal-700">{r.virtual_product_temperature_c.toFixed(1)}</td>
                    <td className="pr-3 tabular-nums">{r.relative_humidity.toFixed(0)}</td>
                    <td className="pr-3 tabular-nums">{r.virtual_quality_index.toFixed(2)}</td>
                    <td className="pr-3 tabular-nums">{r.power_kw.toFixed(2)}</td>
                    <td className={r.alert_triggered ? "font-semibold text-red-600" : "text-emerald-700"}>{r.alert_triggered || "OK"}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
        </>
      ) : (
        <EmptyState message="No telemetry packets yet for this batch. Click 'Start Live Stream' or '+1 Normal Tick' to begin streaming virtual sensor data." />
      )}

      <Card title="Hardware-Ready IoT Ingest Contract (ESP32 / Raspberry Pi / MQTT Bridge)">
        <p className="mb-2 text-xs text-slate-500">
          Any physical sensor gateway can stream real readings to the exact same soft-sensor pipeline via HTTP POST:
        </p>
        <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-emerald-200">{`POST ${API_URL}/api/iot/telemetry
Content-Type: application/json

{
  "batch_id": "${batchId || "MAL-001"}",
  "device_id": "ESP32-MAL-CHAMBER-01",
  "ambient_temperature_c": 12.6,
  "relative_humidity": 89.0,
  "power_kw": 1.15,
  "step_hours": 0.5,
  "is_virtual": false
}`}</pre>
      </Card>
    </div>
  );
}
