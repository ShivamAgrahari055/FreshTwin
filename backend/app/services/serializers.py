from app.models.entities import AgriculturalBatch, StorageFacility, SimulationRun, AnomalyAlert


def batch_to_dict(b: AgriculturalBatch) -> dict:
    return {
        "id": b.id, "commodity": b.commodity, "variety": b.variety, "origin": b.origin,
        "weight_kg": b.weight_kg, "harvest_date": b.harvest_date.isoformat(),
        "initial_temperature_c": b.initial_temperature_c, "storage_temperature_c": b.storage_temperature_c,
        "relative_humidity": b.relative_humidity, "storage_duration_hours": b.storage_duration_hours,
        "initial_quality": b.initial_quality, "facility_id": b.facility_id,
        "facility_name": b.facility.name if b.facility else None,
        "status": b.status,
        "delivery_deadline": b.delivery_deadline.isoformat() if b.delivery_deadline else None,
        "destination": b.destination,
        "created_at": b.created_at.isoformat() if b.created_at else None,
    }


def facility_to_dict(f: StorageFacility) -> dict:
    return {"id": f.id, "name": f.name, "latitude": f.latitude, "longitude": f.longitude}


def sim_to_dict(s: SimulationRun, include_readings: bool = False) -> dict:
    out = {"id": s.id, "batch_id": s.batch_id, "created_at": s.created_at.isoformat() if s.created_at else None,
           "config": s.config, "summary": s.summary}
    if include_readings:
        out["readings"] = [{k: getattr(r, k) for k in (
            "elapsed_hours", "ambient_temperature_c", "product_temperature_c", "relative_humidity",
            "quality_index", "degradation_rate_per_hour", "cumulative_degradation",
            "cumulative_energy_kwh", "power_kw")} for r in s.readings]
        out["readings"] = [{**r, "timestamp": r["elapsed_hours"]} for r in out["readings"]]
    return out


def alert_to_dict(a: AnomalyAlert) -> dict:
    return {"id": a.id, "batch_id": a.batch_id, "simulation_id": a.simulation_id,
            "severity": a.severity, "timestamp": a.timestamp.isoformat() if a.timestamp else None,
            "parameter": a.parameter, "observed_value": a.observed_value,
            "expected_range": a.expected_range, "explanation": a.explanation,
            "suggested_action": a.suggested_action, "acknowledged": a.acknowledged}
