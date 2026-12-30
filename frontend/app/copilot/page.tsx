"use client";
import { useEffect, useRef, useState } from "react";
import { Send, Bot, User, Mic, MicOff } from "lucide-react";
import { api, type Batch } from "@/lib/api";
import { Card, ErrorState, inputCls, labelCls, btnPrimary, btnGhost } from "@/components/ui";

interface Msg { role: "user" | "assistant"; text: string; meta?: string; dataUsed?: unknown }

const QUICK = [
  "Is batch MAL-002 at risk?",
  "Why is MAL-001 losing quality?",
  "Which batch should be dispatched first?",
  "MAL-004 के लिए ऊर्जा कैसे घटाएँ?",
  "Explain the temperature graph in Hindi — तापमान ग्राफ़ समझाएँ",
];

export default function CopilotPage() {
  const [messages, setMessages] = useState<Msg[]>([
    { role: "assistant", text: "Namaste! मैं FreshTwin AI सहायक हूँ। Ask about any batch (e.g. “Is MAL-002 at risk?”) — I answer only from retrieved simulation & prediction data. कोई भी बैच ID पूछें।" },
  ]);
  const [input, setInput] = useState("");
  const [lang, setLang] = useState<"hi" | "en">("hi");
  const [batchId, setBatchId] = useState("");
  const [batches, setBatches] = useState<Batch[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const toggleVoice = () => {
    const w = window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setError("Voice input requires Chrome or Edge (Web Speech API).");
      return;
    }
    const rec = new SR() as { lang: string; interimResults: boolean; onresult: (e: { results: { [k: number]: { [k: number]: { transcript: string } } } }) => void; onerror: () => void; onend: () => void; start: () => void };
    rec.lang = lang === "hi" ? "hi-IN" : "en-IN";
    rec.interimResults = false;
    setListening(true);
    rec.onresult = (e) => {
      const txt = e.results?.[0]?.[0]?.transcript || "";
      if (txt) setInput((prev) => (prev ? `${prev} ${txt}` : txt));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    rec.start();
  };

  useEffect(() => { api.get<Batch[]>("/api/batches").then(setBatches).catch(() => undefined); }, []);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    setMessages((m) => [...m, { role: "user", text: message }]);
    setInput(""); setBusy(true); setError("");
    try {
      const r = await api.post<{ answer: string; language: string; batch_id: string | null; mode: string; data_used: unknown; disclaimer: string }>(
        "/api/copilot/chat", { message, language: lang, batch_id: batchId || null });
      setMessages((m) => [...m, {
        role: "assistant", text: r.answer,
        meta: `${r.mode === "llm_grounded" ? "LLM (grounded)" : "rule-based"} · ${r.language === "hi" ? "हिंदी" : "English"}${r.batch_id ? ` · ${r.batch_id}` : ""}`,
        dataUsed: r.data_used,
      }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Copilot request failed");
      setMessages((m) => [...m, { role: "assistant", text: "Sorry — the backend didn't respond. Check the API is running and try again." }]);
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-[#0f2440]">Hindi AI Copilot</h1>
        <p className="text-sm text-slate-500">Grounded assistant: every number comes from the batch, latest simulation, prediction and alerts retrieved from the backend. Works without any LLM key (deterministic rule mode); if <span className="font-mono">LLM_API_KEY</span> is configured server-side, answers are LLM-phrased over the same retrieved data.</p>
      </div>
      {error && <ErrorState message={error} retry={() => setError("")} />}
      <Card>
        <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
          <label className="block"><span className={labelCls}>Optional batch focus</span>
            <select className={inputCls} value={batchId} onChange={(e) => setBatchId(e.target.value)}>
              <option value="">Auto-detect from message</option>
              {batches.map((b) => <option key={b.id} value={b.id}>{b.id} · {b.commodity}</option>)}
            </select></label>
          <label className="block"><span className={labelCls}>Language</span>
            <select className={inputCls} value={lang} onChange={(e) => setLang(e.target.value as "hi" | "en")}>
              <option value="hi">हिंदी (Hindi)</option><option value="en">English</option>
            </select></label>
          <div className="flex items-end"><span className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500 ring-1 ring-slate-200">No API keys in browser</span></div>
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <button key={q} onClick={() => send(q)} disabled={busy} className="rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100 disabled:opacity-50">{q}</button>
          ))}
        </div>

        <div className="h-96 space-y-3 overflow-y-auto rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
          {messages.map((m, i) => (
            <div key={i} className={`flex gap-2 ${m.role === "user" ? "flex-row-reverse" : ""}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${m.role === "user" ? "bg-[#0f2440] text-white" : "bg-emerald-600 text-white"}`}>
                {m.role === "user" ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </span>
              <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "bg-[#0f2440] text-white" : "bg-white text-slate-800 ring-1 ring-slate-200"}`}>
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.meta && <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-400">{m.meta}</p>}
                {!!m.dataUsed && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-[11px] font-semibold text-emerald-700">Data used (retrieved)</summary>
                    <pre className="mt-1 max-h-48 overflow-auto rounded-lg bg-slate-900 p-2 text-[10px] leading-snug text-emerald-100">{JSON.stringify(m.dataUsed, null, 1).slice(0, 4000)}</pre>
                  </details>
                )}
              </div>
            </div>
          ))}
          {busy && <p className="text-xs text-slate-400">Retrieving batch &amp; simulation data…</p>}
          <div ref={endRef} />
        </div>

        <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); send(input); }}>
          <input className={inputCls} placeholder='Ask or speak: "Is MAL-002 at risk?" / "MAL-001 की गुणवत्ता क्यों घट रही है?"'
            value={input} onChange={(e) => setInput(e.target.value)} disabled={busy} />
          <button type="button" onClick={toggleVoice} disabled={busy || listening} title="Speak in Hindi or English" className={btnGhost}>
            {listening ? <MicOff className="h-4 w-4 text-red-600" /> : <Mic className="h-4 w-4" />}
            <span className="hidden sm:inline">{listening ? "Listening…" : "Voice"}</span>
          </button>
          <button type="submit" className={btnPrimary} disabled={busy || !input.trim()}><Send className="h-4 w-4" /> Send</button>
        </form>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-400">The copilot never invents sensor readings or parameters. If a batch is not found it asks for a valid batch ID. SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS.</p>
      </Card>
    </div>
  );
}
