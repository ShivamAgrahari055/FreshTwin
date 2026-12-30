"""Virtual IoT Sensor & Soft-Sensor Telemetry Pipeline.

Accepts real or virtual chamber air sensor packets (ambient_temperature_c,
relative_humidity, power_kw) and runs a 1-step lumped-capacitance + Arrhenius
soft-sensor to estimate internal produce core temperature Tp and quality Q.
"""
from datetime import datetime, timezone
import math
import random
from app.models.entities import IoTTelemetry, AnomalyAlert
from app.simulation.physics import degradation_rate
from app.services.predictions import latest_simulation


def _serialize(row: IoTTelemetry) -> dict:
    return {
        "id": row.id,
        "batch_id": row.batch_id,
        "device_id": row.device_id,
        "is_virtual": row.is_virtual,
        "timestamp": row.timestamp.isoformat() if row.timestamp else None,
        "ambient_temperature_c": round(row.ambient_temperature_c, 2),
        "relative_humidity": round(row.relative_humidity, 1),
        "power_kw": round(row.power_kw, 3),
        "virtual_product_temperature_c": round(row.virtual_product_temperature_c, 2),
        "virtual_quality_index": round(row.virtual_quality_index, 2),
        "alert_triggered": row.alert_triggered,
        "source": "virtual_sensor_emulator" if row.is_virtual else "iot_http_ingest",
    }


def ingest_telemetry(db, batch, p: dict, *, device_id: str, ambient_temperature_c: float,
                     relative_humidity: float, power_kw: float, step_hours: float = 0.5,
                     is_virtual: bool = True) -> dict:
    prev = (db.query(IoTTelemetry)
            .filter_by(batch_id=batch.id)
            .order_by(IoTTelemetry.timestamp.desc())
            .first())
    tp_prev = prev.virtual_product_temperature_c if prev else batch.storage_temperature_c
    q_prev = prev.virtual_quality_index if prev else batch.initial_quality

    # 1-step lumped-capacitance analytical update: Tp(t+dt) = Ta + (Tp - Ta)*exp(-k_cool * dt)
    area = p["area_coefficient_m2_kg_two_thirds"] * (batch.weight_kg ** (2.0 / 3.0))
    k_cool = 12.0 * area / (batch.weight_kg * p["cp_j_kg_k"]) * 3600.0
    tp_next = ambient_temperature_c + (tp_prev - ambient_temperature_c) * math.exp(-k_cool * step_hours)

    rate = float(degradation_rate([tp_next], p, [relative_humidity])[0])
    rate += 0.0005 * max(p["chilling_threshold_c"] - tp_next, 0.0)
    q_next = max(0.0, q_prev * math.exp(-rate * step_hours))

    alert_msg = None
    severity = None
    param = None
    obs = None
    exp_range = None
    if ambient_temperature_c > p["max_storage_c"] + 1.5:
        alert_msg = f"Chamber air {ambient_temperature_c:.1f} °C exceeds {p['max_storage_c']} °C envelope"
        severity = "high" if ambient_temperature_c > p["max_storage_c"] + 5 else "medium"
        param, obs, exp_range = "ambient_temperature_c", ambient_temperature_c, f"≤ {p['max_storage_c'] + 1.5} °C"
    elif ambient_temperature_c < p["min_storage_c"] - 2.0:
        alert_msg = f"Chamber air {ambient_temperature_c:.1f} °C risks chilling injury"
        severity = "medium"
        param, obs, exp_range = "ambient_temperature_c", ambient_temperature_c, f"≥ {p['min_storage_c'] - 2.0} °C"
    elif relative_humidity < p["humidity_min"] - 3 or relative_humidity > p["humidity_max"] + 3:
        alert_msg = f"Humidity {relative_humidity:.0f}% outside {p['humidity_min']}–{p['humidity_max']}% band"
        severity = "medium"
        param, obs, exp_range = "relative_humidity", relative_humidity, f"{p['humidity_min']}–{p['humidity_max']} %RH"

    row = IoTTelemetry(
        batch_id=batch.id,
        device_id=device_id,
        is_virtual=is_virtual,
        timestamp=datetime.now(timezone.utc),
        ambient_temperature_c=ambient_temperature_c,
        relative_humidity=relative_humidity,
        power_kw=power_kw,
        virtual_product_temperature_c=tp_next,
        virtual_quality_index=q_next,
        alert_triggered=alert_msg,
    )
    db.add(row)

    if alert_msg:
        sim = latest_simulation(db, batch.id)
        if sim:
            db.add(AnomalyAlert(
                batch_id=batch.id,
                simulation_id=sim.id,
                severity=severity or "medium",
                timestamp=row.timestamp,
                parameter=param or "ambient_temperature_c",
                observed_value=float(obs or ambient_temperature_c),
                expected_range=exp_range or "within commodity envelope",
                explanation=f"[{'VIRTUAL SENSOR' if is_virtual else 'IOT'} {device_id}] {alert_msg}.",
                suggested_action="Inspect chamber door seals / compressor setpoint.",
            ))

    db.commit()
    db.refresh(row)
    return _serialize(row)


def emit_virtual_tick(db, batch, p: dict, *, device_id: str, fault_mode: str = "normal", step_hours: float = 0.5) -> dict:
    base_t = batch.storage_temperature_c
    base_rh = batch.relative_humidity
    power = 0.75 + 0.0005 * batch.weight_kg
    if fault_mode == "door_spike":
        t_air = base_t + random.uniform(7.5, 11.5)
        rh = max(35.0, base_rh - random.uniform(12.0, 20.0))
        power *= 1.8
    elif fault_mode == "compressor_fault":
        t_air = base_t + random.uniform(10.0, 15.0)
        rh = max(40.0, base_rh - random.uniform(8.0, 14.0))
        power = 0.12
    else:
        t_air = base_t + random.gauss(0.0, 0.25)
        rh = min(100.0, max(0.0, base_rh + random.gauss(0.0, 0.8)))
        power = max(0.1, power + random.gauss(0.0, 0.04))

    return ingest_telemetry(
        db, batch, p,
        device_id=device_id,
        ambient_temperature_c=round(t_air, 2),
        relative_humidity=round(rh, 1),
        power_kw=round(power, 3),
        step_hours=step_hours,
        is_virtual=True,
    )


def get_stream(db, batch_id: str, limit: int = 60) -> dict:
    rows = (db.query(IoTTelemetry)
            .filter_by(batch_id=batch_id)
            .order_by(IoTTelemetry.timestamp.desc())
            .limit(limit)
            .all())
    rows.reverse()
    return {
        "batch_id": batch_id,
        "count": len(rows),
        "stream_disclaimer": "VIRTUAL SENSOR STREAM — SIMULATED TELEMETRY (accepts real HTTP IoT packets at POST /api/iot/telemetry)",
        "readings": [_serialize(r) for r in rows],
    }


def clear_stream(db, batch_id: str) -> int:
    deleted = db.query(IoTTelemetry).filter_by(batch_id=batch_id).delete()
    db.commit()
    return deleted
