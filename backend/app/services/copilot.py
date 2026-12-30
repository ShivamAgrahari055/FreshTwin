"""Grounded copilot: rule-based by default; optional LLM only with retrieved data.

The assistant never invents readings: every number comes from the batch row,
latest stored simulation, physics prediction, or alert table.
"""
import os
import re
import json
import urllib.request
from app.services.predictions import predict_for_batch, latest_simulation
from app.services.dispatch import build_plan
from app.models.entities import AnomalyAlert

DEVANAGARI = re.compile(r"[\u0900-\u097F]")


def _gather(db, batch, p):
    sim = latest_simulation(db, batch.id)
    pred = predict_for_batch(db, batch, p)
    alerts = db.query(AnomalyAlert).filter_by(batch_id=batch.id).order_by(AnomalyAlert.timestamp.desc()).limit(5).all()
    return {"batch_id": batch.id, "commodity": batch.commodity, "variety": batch.variety,
            "weight_kg": batch.weight_kg, "storage_temperature_c": batch.storage_temperature_c,
            "relative_humidity": batch.relative_humidity, "facility_id": batch.facility_id,
            "destination": batch.destination, "prediction": pred,
            "latest_simulation_summary": sim.summary if sim else None,
            "recent_alerts": [{"severity": a.severity, "parameter": a.parameter,
                               "observed_value": a.observed_value, "explanation": a.explanation} for a in alerts]}


def _find_batch(db, message, batch_id):
    from app.models.entities import AgriculturalBatch
    if batch_id:
        b = db.get(AgriculturalBatch, batch_id)
        if b:
            return b
    m = re.search(r"\b([A-Za-z]{2,4}-\d{1,4})\b", message or "")
    if m:
        b = db.get(AgriculturalBatch, m.group(1).upper())
        if b:
            return b
    ids = [k for (k,) in db.query(AgriculturalBatch.id).all()]
    for i in ids:
        if i.lower() in (message or "").lower():
            return db.get(AgriculturalBatch, i)
    return None


def _try_llm(message, data, lang):
    key = os.getenv("LLM_API_KEY", "")
    if not key:
        return None
    base = os.getenv("LLM_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("LLM_MODEL", "gpt-4o-mini")
    system = ("You are FreshTwin AI copilot. Answer ONLY from the JSON data provided. "
              "Never invent readings or parameters. State that data is simulated. "
              + ("Reply in Hindi (Devanagari)." if lang == "hi" else "Reply in English."))
    payload = json.dumps({"model": model, "temperature": 0.2, "messages": [
        {"role": "system", "content": system},
        {"role": "user", "content": f"Question: {message}\n\nRetrieved data:\n{json.dumps(data, default=str)[:6000]}"},
    ]}).encode()
    req = urllib.request.Request(base + "/chat/completions", data=payload, method="POST",
                                 headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        return json.loads(resp.read())["choices"][0]["message"]["content"]


def answer(db, message: str, language: str, batch_id, params):
    lang = "hi" if (language == "hi" or DEVANAGARI.search(message or "")) else "en"
    override = os.getenv("LLM_API_KEY", "") != ""
    batch = _find_batch(db, message, batch_id)
    low = (message or "").lower()
    data_used = {}

    if batch is None and any(k in low for k in ("dispatch", "first", "पहले", "priority", "prioriti")):
        batches = db.query(__import__("app.models.entities", fromlist=["AgriculturalBatch"]).AgriculturalBatch).all()
        plan = build_plan(db, batches, params)
        data_used = {"dispatch_order": plan["order"], "top": plan["items"][:3]}
        if lang == "hi":
            txt = (f"सबसे पहले {plan['order'][0]} भेजें। क्रम: {', '.join(plan['order'][:5])}। "
                   f"शीर्ष बैच का स्कोर {plan['items'][0]['priority_score']}/100 है — कारण: {'; '.join(plan['items'][0]['reasons'])}। "
                   "यह अनुकरण-आधारित पारदर्शी स्कोर है, वास्तविक ट्रैफ़िक नहीं।")
        else:
            txt = (f"Dispatch {plan['order'][0]} first. Order: {', '.join(plan['order'][:5])}. "
                   f"Top batch scores {plan['items'][0]['priority_score']}/100 — reasons: {'; '.join(plan['items'][0]['reasons'])}. "
                   "This is a transparent simulation-based score, not live traffic.")
        return {"answer": txt, "language": lang, "batch_id": None, "mode": "rule_based",
                "data_used": data_used, "disclaimer": "SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS."}

    if batch is None:
        txt = ("कृपया बैच ID बताएँ (जैसे MAL-001), या batch_id भेजें। मैं केवल डेटाबेस से प्राप्त वास्तविक अनुकरण डेटा का उपयोग करता हूँ।"
               if lang == "hi" else
               "Please provide a batch ID (e.g. MAL-001) or set batch_id. I only use retrieved simulation data from the database.")
        return {"answer": txt, "language": lang, "batch_id": None, "mode": "rule_based",
                "data_used": {}, "disclaimer": "SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS."}

    p = params[batch.commodity]
    data = _gather(db, batch, p)
    pred, summ = data["prediction"], data["latest_simulation_summary"] or {}

    prov = pred.get("gov_provenance") or {}
    if any(k in low for k in ("risk", "at risk", "जोखिम", "खतरा", "price", "mandi", "भाव", "कीमत")):
        val_txt_hi = f" बाज़ार मूल्य ~₹{prov.get('batch_market_value_inr', 0):,.0f} (जोखिम में ~₹{prov.get('estimated_value_at_risk_inr', 0):,.0f}, मंडी भाव ₹{prov.get('modal_price_inr_per_quintal', 0):,.0f}/क्विंटल)।" if prov else ""
        val_txt_en = f" Market value ~₹{prov.get('batch_market_value_inr', 0):,.0f} (value at risk ~₹{prov.get('estimated_value_at_risk_inr', 0):,.0f} at ₹{prov.get('modal_price_inr_per_quintal', 0):,.0f}/quintal)." if prov else ""
        if lang == "hi":
            txt = (f"बैच {batch.id} का जोखिम स्तर {pred['risk_level'].upper()} है। अनुमानित गुणवत्ता {pred['current_quality_index']:.1f}/100, "
                   f"शेष शेल्फ़ लाइफ़ ~{pred['remaining_shelf_life_hours']:.0f} घंटे (रेंज {pred['remaining_shelf_life_range_hours'][0]:.0f}–{pred['remaining_shelf_life_range_hours'][1]:.0f} घंटे)। "
                   f"मुख्य कारक: {pred['factors'][0]}{val_txt_hi}")
        else:
            txt = (f"Batch {batch.id} risk level is {pred['risk_level'].upper()}. Estimated quality {pred['current_quality_index']:.1f}/100, "
                   f"remaining shelf life ~{pred['remaining_shelf_life_hours']:.0f} h (range {pred['remaining_shelf_life_range_hours'][0]:.0f}–{pred['remaining_shelf_life_range_hours'][1]:.0f} h). "
                   f"Main factor: {pred['factors'][0]}{val_txt_en}")
    elif any(k in low for k in ("why", "losing", "degrad", "quality", "गुणवत्ता", "क्यों", "graph", "temperature", "तापमान")):
        if lang == "hi":
            txt = (f"{batch.id} की गुणवत्ता इसलिए घट रही है: औसत उत्पाद तापमान {pred['mean_product_temperature_c']:.1f} °C, "
                   f"वर्तमान क्षय दर {pred['current_degradation_rate_per_hour']:.5f}/घंटा। तापमान बढ़ने से Arrhenius दर तेज़ होती है। "
                   f"अनुमानित गुणवत्ता {pred['current_quality_index']:.1f}/100।")
        else:
            txt = (f"Batch {batch.id} is losing quality because its mean product temperature is {pred['mean_product_temperature_c']:.1f} °C "
                   f"with a current degradation rate of {pred['current_degradation_rate_per_hour']:.5f}/h. "
                   "Higher temperature exponentially raises the Arrhenius rate. "
                   f"Estimated quality is now {pred['current_quality_index']:.1f}/100.")
    elif any(k in low for k in ("energy", "cost", "ऊर्जा", "लागत", "बिजली")):
        e = summ.get("energy_kwh")
        if lang == "hi":
            txt = (f"Energy Optimization पेज पर सेटपॉइंट अनुकूलन चलाएँ। नवीनतम अनुकरण ऊर्जा: {e:.2f} kWh (यदि उपलब्ध) — "
                   "सिफ़ारिश हमेशा कमोडिटी तापमान सीमा के भीतर रहेगी; ऊर्जा बचाने के लिए असुरक्षित तापमान कभी नहीं सुझाया जाएगा।"
                   if e is not None else "Energy Optimization पेज पर सेटपॉइंट अनुकूलन चलाएँ। सिफ़ारिश हमेशा कमोडिटी तापमान सीमा के भीतर रहेगी।")
        else:
            txt = (f"Latest simulated energy use for {batch.id}: {e:.2f} kWh." if e is not None else f"No stored simulation yet for {batch.id}.") + \
                  " Run the optimizer on the Energy Optimization page — recommendations always stay inside the commodity temperature envelope; unsafe setpoints are never suggested just to save energy."
    else:
        if lang == "hi":
            txt = (f"{batch.id} ({batch.variety} {batch.commodity}, {batch.weight_kg:.0f} kg) {batch.facility_id} में {batch.destination} के लिए रखा है। "
                   f"जोखिम: {pred['risk_level']}। गुणवत्ता: {pred['current_quality_index']:.1f}/100। शेष जीवन ~{pred['remaining_shelf_life_hours']:.0f} घंटे।")
        else:
            txt = (f"Batch {batch.id} ({batch.variety} {batch.commodity}, {batch.weight_kg:.0f} kg) is stored at {batch.facility_id} "
                   f"for {batch.destination}. Risk: {pred['risk_level']}. Quality: {pred['current_quality_index']:.1f}/100. "
                   f"Remaining shelf life ~{pred['remaining_shelf_life_hours']:.0f} h.")

    mode = "rule_based"
    if override:
        try:
            llm = _try_llm(message, data, lang)
            if llm:
                txt, mode = llm, "llm_grounded"
        except Exception:
            pass
    data_used = {"prediction": pred, "latest_simulation_summary": summ, "recent_alerts": data["recent_alerts"]}
    return {"answer": txt, "language": lang, "batch_id": batch.id, "mode": mode,
            "data_used": data_used,
            "disclaimer": "SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS. Illustrative unvalidated estimates."}
