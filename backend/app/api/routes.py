import logging, math
from datetime import timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from app.database.session import get_db
from app.models.entities import (AgriculturalBatch, StorageFacility, CommodityParameter, SimulationRun,
                                 PredictionResult, AnomalyAlert, OptimizationRun, DispatchPlan)
from app.schemas.requests import BatchInput, SimulationInput, BatchReference, OptimizationInput, ChatInput, CalibrationInput, SituationInput, IoTTelemetryInput, VirtualTickInput
from app.simulation.parameters import parameters, DISCLAIMER
from app.simulation.physics import simulate, R
from app.simulation.calibration import fit_arrhenius_to_literature
from app.services.serializers import batch_to_dict, facility_to_dict, sim_to_dict, alert_to_dict
from app.services.seed import run_and_store, reset_demo
from app.services.predictions import predict_for_batch, latest_simulation
from app.services.advisor import advise_situation
from app.services import iot as iot_service
from app.services.optimization import optimize_batch
from app.services.dispatch import build_plan, DESTINATIONS
from app.services import copilot
from app.services.gov_data import get_gov_status, sync_gov_data, get_weather_profile, get_market_price
from app.core.config import ENABLE_DEMO_RESET

log = logging.getLogger("freshtwin")
router = APIRouter(prefix="/api")
PARAMS = parameters()


def get_batch_or_404(db, bid):
    b = db.get(AgriculturalBatch, bid)
    if not b:
        raise HTTPException(404, f"Batch {bid} not found")
    return b


def check_facility(db, fid):
    if not db.get(StorageFacility, fid):
        raise HTTPException(422, f"Unknown facility_id: {fid}")


@router.get("/health")
def health():
    return {"status": "ok", "service": "freshtwin-ai", "synthetic_data": True, "disclaimer": DISCLAIMER}


@router.get("/commodities")
def commodities():
    return [{"commodity": k, **v} for k, v in PARAMS.items()]


@router.get("/commodities/{commodity}/literature-fit")
def literature_fit(commodity: str):
    if commodity not in PARAMS:
        raise HTTPException(404, "Unknown commodity")
    return fit_arrhenius_to_literature(commodity, PARAMS[commodity])


@router.post("/commodities/{commodity}/calibrate")
def calibrate(commodity: str, body: CalibrationInput):
    if commodity not in PARAMS:
        raise HTTPException(404, "Unknown commodity")
    p = PARAMS[commodity]
    k_obs = -math.log(body.final_quality / body.initial_quality) / body.elapsed_hours
    Tobs, Tref = body.temperature_c + 273.15, p["reference_temperature_c"] + 273.15
    k_ref = k_obs * math.exp(-p["activation_energy_j_mol"] / R * (1 / Tref - 1 / Tobs))
    return {"commodity": commodity, "observed_k_per_hour": k_obs, "estimated_k_ref_per_hour": k_ref,
            "current_k_ref_per_hour": p["k_ref_per_hour"], "reference_temperature_c": p["reference_temperature_c"],
            "activation_energy_j_mol": p["activation_energy_j_mol"], "source": body.source,
            "note": "Estimate only — parameters are NOT overwritten. Promotion requires documented review.",
            "parameter_status": "illustrative_not_experimentally_validated"}


@router.get("/gov-data/status")
def gov_data_status(db: Session = Depends(get_db)):
    return get_gov_status(db)


@router.post("/gov-data/sync")
def gov_data_sync(db: Session = Depends(get_db)):
    return sync_gov_data(db, force=True)


@router.get("/facilities")
def facilities(db: Session = Depends(get_db)):
    return [facility_to_dict(f) for f in db.query(StorageFacility).order_by(StorageFacility.id).all()]


@router.get("/dashboard/summary")
def dashboard(db: Session = Depends(get_db)):
    batches = db.query(AgriculturalBatch).all()
    total_weight = sum(b.weight_kg for b in batches)
    facilities_used = len({b.facility_id for b in batches})
    latest, sims_list, preds = [], [], {}
    energy = 0.0
    for b in batches:
        sim = latest_simulation(db, b.id)
        if sim:
            latest.append(sim)
            energy += sim.summary.get("energy_kwh", 0)
        preds[b.id] = predict_for_batch(db, b, PARAMS[b.commodity])
    high_risk = sum(1 for p in preds.values() if p["risk_level"] == "high")
    total_market_value = sum((p.get("gov_provenance") or {}).get("batch_market_value_inr", 0) for p in preds.values())
    total_value_at_risk = sum((p.get("gov_provenance") or {}).get("estimated_value_at_risk_inr", 0) for p in preds.values())
    unack_alerts = db.query(AnomalyAlert).filter_by(acknowledged=False).count()
    avg_temp = (sum(s.summary.get("mean_temperature_c", 0) for s in latest) / len(latest)) if latest else \
        (sum(b.storage_temperature_c for b in batches) / len(batches) if batches else 0)
    avg_rsl = (sum(p["remaining_shelf_life_hours"] for p in preds.values()) / len(preds)) if preds else 0
    alerts = db.query(AnomalyAlert).order_by(AnomalyAlert.timestamp.desc()).limit(8).all()
    recent_sims = db.query(SimulationRun).order_by(SimulationRun.created_at.desc()).limit(8).all()
    # Quality trend: latest sim per batch, sampled readings (elapsed vs quality)
    trend = []
    for s in latest[:12]:
        pts = [{"elapsed_hours": r.elapsed_hours, "quality_index": r.quality_index,
                "product_temperature_c": r.product_temperature_c} for r in s.readings[::max(1, len(s.readings)//24)]]
        trend.append({"batch_id": s.batch_id, "simulation_id": s.id, "points": pts})
    return {
        "total_batches": len(batches), "total_weight_kg": round(total_weight, 1),
        "active_facilities": facilities_used, "high_risk_batches": high_risk,
        "total_unacknowledged_alerts": unack_alerts,
        "total_market_value_inr": round(total_market_value, 2),
        "total_value_at_risk_inr": round(total_value_at_risk, 2),
        "average_storage_temperature_c": round(avg_temp, 2),
        "average_remaining_shelf_life_hours": round(avg_rsl, 1),
        "total_energy_kwh_latest_runs": round(energy, 2),
        "by_commodity": {c: sum(1 for b in batches if b.commodity == c) for c in PARAMS},
        "by_status": {s: sum(1 for b in batches if b.status == s) for s in ("stored", "in_transit", "delivered")},
        "quality_trend": trend,
        "recent_alerts": [alert_to_dict(a) for a in alerts],
        "recent_simulations": [{"id": s.id, "batch_id": s.batch_id, "scenario": s.config.get("scenario"),
                                "final_quality": s.summary.get("final_quality"), "energy_kwh": s.summary.get("energy_kwh"),
                                "created_at": s.created_at.isoformat() if s.created_at else None} for s in recent_sims],
        "disclaimer": DISCLAIMER, "synthetic": True,
    }


# ---- Batches CRUD ----
@router.get("/batches")
def list_batches(db: Session = Depends(get_db), commodity: str | None = None, status: str | None = None,
                 facility_id: str | None = None, search: str | None = None):
    q = db.query(AgriculturalBatch)
    if commodity: q = q.filter_by(commodity=commodity)
    if status: q = q.filter_by(status=status)
    if facility_id: q = q.filter_by(facility_id=facility_id)
    items = q.order_by(AgriculturalBatch.created_at.desc()).all()
    if search:
        s = search.lower()
        items = [b for b in items if s in b.id.lower() or s in b.variety.lower() or s in b.origin.lower()]
    return [batch_to_dict(b) for b in items]


@router.post("/batches", status_code=201)
def create_batch(body: BatchInput, db: Session = Depends(get_db)):
    if db.get(AgriculturalBatch, body.id):
        raise HTTPException(409, f"Batch {body.id} already exists")
    check_facility(db, body.facility_id)
    b = AgriculturalBatch(**body.model_dump())
    db.add(b); db.commit(); db.refresh(b)
    return batch_to_dict(b)


@router.get("/batches/{batch_id}")
def get_batch(batch_id: str, db: Session = Depends(get_db)):
    return batch_to_dict(get_batch_or_404(db, batch_id))


@router.put("/batches/{batch_id}")
def update_batch(batch_id: str, body: BatchInput, db: Session = Depends(get_db)):
    b = get_batch_or_404(db, batch_id)
    check_facility(db, body.facility_id)
    if body.id != batch_id:
        raise HTTPException(422, "Batch id in body must match URL")
    for k, v in body.model_dump().items():
        setattr(b, k, v)
    db.commit(); db.refresh(b)
    return batch_to_dict(b)


@router.delete("/batches/{batch_id}", status_code=204)
def delete_batch(batch_id: str, db: Session = Depends(get_db)):
    b = get_batch_or_404(db, batch_id)
    db.delete(b); db.commit()
    return None


@router.get("/batches/{batch_id}/simulations")
def batch_sims(batch_id: str, db: Session = Depends(get_db)):
    get_batch_or_404(db, batch_id)
    sims = (db.query(SimulationRun).filter_by(batch_id=batch_id)
            .order_by(SimulationRun.created_at.desc()).all())
    return [sim_to_dict(s) for s in sims]


# ---- Simulation ----
def _run_body(db, body: SimulationInput, persist=True):
    batch = get_batch_or_404(db, body.batch_id)
    p = PARAMS[batch.commodity]
    weather_prof = None
    if body.use_gov_weather and batch.facility:
        w = get_weather_profile(db, batch.facility.id, batch.facility.latitude, batch.facility.longitude)
        weather_prof = w.get("temperature_2m") or None
    if persist:
        run = run_and_store(db, batch, p, scenario=body.scenario, duration=body.duration_hours, seed=body.seed,
                            temperature_c=body.temperature_c, humidity=body.humidity,
                            initial_temperature_c=body.initial_temperature_c,
                            cooling_coefficient=body.cooling_coefficient, mass_kg=body.mass_kg,
                            severity=body.severity, interval_minutes=body.interval_minutes,
                            purpose=body.purpose, outside_temperature_c=body.outside_temperature_c,
                            outside_temperature_profile=weather_prof)
        alerts = db.query(AnomalyAlert).filter_by(simulation_id=run.id).all()
        out = sim_to_dict(run, include_readings=True)
        out["alerts"] = [alert_to_dict(a) for a in alerts]
        return out
    out = simulate(p=p, mass_kg=body.mass_kg or batch.weight_kg,
                   initial_temperature_c=body.initial_temperature_c or batch.initial_temperature_c,
                   initial_quality=batch.initial_quality,
                   setpoint_c=body.temperature_c if body.temperature_c is not None else batch.storage_temperature_c,
                   humidity=body.humidity if body.humidity is not None else batch.relative_humidity,
                   duration_hours=body.duration_hours, interval_minutes=body.interval_minutes,
                   scenario=body.scenario, seed=body.seed, cooling_coefficient=body.cooling_coefficient,
                   outside_temperature_c=body.outside_temperature_c,
                   outside_temperature_profile=weather_prof, severity=body.severity)
    return {"batch_id": batch.id, "config": body.model_dump(), "summary": out["summary"], "readings": out["readings"]}


@router.post("/simulation/run")
def run_sim(body: SimulationInput, db: Session = Depends(get_db)):
    try:
        return _run_body(db, body, persist=True)
    except ValueError as e:
        raise HTTPException(422, str(e))


@router.post("/simulation/generate")
def generate_sim(body: SimulationInput, db: Session = Depends(get_db)):
    return run_sim(body, db)


@router.post("/simulation/compare")
def compare_sims(body: SimulationInput, db: Session = Depends(get_db)):
    batch = get_batch_or_404(db, body.batch_id)
    p = PARAMS[batch.commodity]
    lo = p["min_storage_c"]
    scenarios = []
    for name, kw in [
        ("current", dict(scenario="normal", temperature_c=body.temperature_c)),
        ("improved_cooling", dict(scenario="normal", temperature_c=lo)),
        ("fluctuation_failure", dict(scenario="failure", temperature_c=body.temperature_c)),
    ]:
        b2 = body.model_copy(update={**kw, "purpose": "what_if"})
        try:
            r = _run_body(db, b2, persist=False)
            s = r["summary"]
            scenarios.append({"name": name, "final_quality": round(s["final_quality"], 2),
                              "final_temperature_c": round(s["final_temperature_c"], 2),
                              "energy_kwh": round(s["energy_kwh"], 3),
                              "quality_range": [round(x, 2) for x in s["quality_range"]],
                              "chilling_exposure_hours": round(s["chilling_exposure_hours"], 2)})
        except ValueError as e:
            raise HTTPException(422, str(e))
    return {"batch_id": batch.id, "commodity": batch.commodity, "scenarios": scenarios,
            "envelope_c": [lo, p["max_storage_c"]], "disclaimer": DISCLAIMER, "synthetic": True,
            "note": "What-if comparison on illustrative parameters — not experimental performance."}


@router.get("/simulation/{simulation_id}")
def get_sim(simulation_id: str, db: Session = Depends(get_db)):
    s = db.get(SimulationRun, simulation_id)
    if not s:
        raise HTTPException(404, "Simulation not found")
    out = sim_to_dict(s, include_readings=True)
    out["alerts"] = [alert_to_dict(a) for a in db.query(AnomalyAlert).filter_by(simulation_id=s.id).all()]
    return out


# ---- Predictions ----
@router.post("/predictions/situation")
def situation_advisor(body: SituationInput, db: Session = Depends(get_db)):
    return advise_situation(db, body, PARAMS[body.commodity])


@router.post("/predictions/run")
def run_prediction(body: BatchReference, db: Session = Depends(get_db)):
    batch = get_batch_or_404(db, body.batch_id)
    result = predict_for_batch(db, batch, PARAMS[batch.commodity])
    row = PredictionResult(batch_id=batch.id, result=result)
    db.add(row); db.commit(); db.refresh(row)
    return {**result, "prediction_id": row.id}


@router.get("/predictions/{batch_id}")
def get_prediction(batch_id: str, db: Session = Depends(get_db)):
    batch = get_batch_or_404(db, batch_id)
    row = (db.query(PredictionResult).filter_by(batch_id=batch_id)
           .order_by(PredictionResult.created_at.desc()).first())
    if row:
        return {**row.result, "prediction_id": row.id}
    return predict_for_batch(db, batch, PARAMS[batch.commodity])


# ---- Alerts ----
@router.get("/alerts")
def list_alerts(db: Session = Depends(get_db), batch_id: str | None = None,
                severity: str | None = None, acknowledged: bool | None = None, limit: int = Query(100, le=500)):
    q = db.query(AnomalyAlert)
    if batch_id: q = q.filter_by(batch_id=batch_id)
    if severity: q = q.filter_by(severity=severity)
    if acknowledged is not None: q = q.filter_by(acknowledged=acknowledged)
    return [alert_to_dict(a) for a in q.order_by(AnomalyAlert.timestamp.desc()).limit(limit).all()]


@router.post("/alerts/{alert_id}/acknowledge")
def ack_alert(alert_id: str, db: Session = Depends(get_db)):
    a = db.get(AnomalyAlert, alert_id)
    if not a:
        raise HTTPException(404, "Alert not found")
    a.acknowledged = True
    db.commit(); db.refresh(a)
    return alert_to_dict(a)


# ---- Optimization ----
@router.post("/optimization/run")
def run_opt(body: OptimizationInput, db: Session = Depends(get_db)):
    batch = get_batch_or_404(db, body.batch_id)
    p = PARAMS[batch.commodity]
    mkt = get_market_price(db, batch.commodity, batch.destination)
    result = optimize_batch(batch, p, body.duration_hours, body.tariff_inr_per_kwh,
                            body.quality_weight, body.minimum_quality,
                            modal_price_inr_per_quintal=mkt["modal_price_inr_per_quintal"])
    row = OptimizationRun(batch_id=batch.id, result=result)
    db.add(row); db.commit(); db.refresh(row)
    return {**result, "run_id": row.id}


@router.get("/optimization/{run_id}")
def get_opt(run_id: str, db: Session = Depends(get_db), batch_id: str | None = None):
    row = db.get(OptimizationRun, run_id)
    if row:
        return {**row.result, "run_id": row.id}
    if batch_id:
        row = (db.query(OptimizationRun).filter_by(batch_id=batch_id)
               .order_by(OptimizationRun.created_at.desc()).first())
        if row:
            return {**row.result, "run_id": row.id}
    raise HTTPException(404, "Optimization run not found")


# ---- Dispatch ----
@router.post("/dispatch/optimize")
def dispatch_opt(db: Session = Depends(get_db)):
    batches = db.query(AgriculturalBatch).all()
    plan = build_plan(db, batches, PARAMS)
    row = DispatchPlan(result=plan)
    db.add(row); db.commit(); db.refresh(row)
    return {**plan, "plan_id": row.id, "destinations": {k: list(v) for k, v in DESTINATIONS.items()}}


@router.get("/dispatch/latest")
def dispatch_latest(db: Session = Depends(get_db)):
    row = db.query(DispatchPlan).order_by(DispatchPlan.created_at.desc()).first()
    if row:
        return {**row.result, "plan_id": row.id}
    return dispatch_opt(db)


# ---- Copilot ----
@router.post("/copilot/chat")
def chat(body: ChatInput, db: Session = Depends(get_db)):
    return copilot.answer(db, body.message, body.language, body.batch_id, PARAMS)


# ---- Virtual IoT & Soft-Sensor Telemetry ----
@router.post("/iot/telemetry")
def iot_ingest(body: IoTTelemetryInput, db: Session = Depends(get_db)):
    batch = get_batch_or_404(db, body.batch_id)
    return iot_service.ingest_telemetry(
        db, batch, PARAMS[batch.commodity],
        device_id=body.device_id,
        ambient_temperature_c=body.ambient_temperature_c,
        relative_humidity=body.relative_humidity,
        power_kw=body.power_kw,
        step_hours=body.step_hours,
        is_virtual=body.is_virtual,
    )


@router.post("/iot/virtual-sensor/tick")
def iot_virtual_tick(body: VirtualTickInput, db: Session = Depends(get_db)):
    batch = get_batch_or_404(db, body.batch_id)
    return iot_service.emit_virtual_tick(
        db, batch, PARAMS[batch.commodity],
        device_id=body.device_id,
        fault_mode=body.fault_mode,
        step_hours=body.step_hours,
    )


@router.get("/iot/stream/{batch_id}")
def iot_stream(batch_id: str, limit: int = Query(60, le=300), db: Session = Depends(get_db)):
    get_batch_or_404(db, batch_id)
    return iot_service.get_stream(db, batch_id, limit=limit)


@router.delete("/iot/stream/{batch_id}")
def iot_clear(batch_id: str, db: Session = Depends(get_db)):
    get_batch_or_404(db, batch_id)
    return {"batch_id": batch_id, "deleted": iot_service.clear_stream(db, batch_id)}


@router.post("/admin/reset-demo")
def reset(db: Session = Depends(get_db)):
    if not ENABLE_DEMO_RESET:
        raise HTTPException(403, "Demo reset disabled (set ENABLE_DEMO_RESET=true)")
    reset_demo(db)
    return {"status": "reset", "batches": db.query(AgriculturalBatch).count()}
