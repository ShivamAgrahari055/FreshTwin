"""Reproducible demonstration seed: Malihabad mango chain (synthetic)."""
from datetime import datetime, timezone, timedelta, date
from app.models.entities import CommodityParameter, StorageFacility, AgriculturalBatch, SimulationRun, SimulatedSensorReading, AnomalyAlert
from app.simulation.parameters import parameters
from app.simulation.physics import simulate
from app.services.anomalies import detect

FACILITIES = [
    ("FAC-MAL-01", "Malihabad Cold Store A", 26.8340, 80.7370),
    ("FAC-LKO-01", "Lucknow Agri Cold Store", 26.8500, 80.9100),
    ("FAC-SIT-01", "Sitapur Packhouse Cold Room", 27.5646, 80.6800),
]

# id, commodity, variety, origin, kg, harvest_days_ago, init_temp, storage_temp, rh, duration_h, quality, facility, deadline_days, destination, scenario
SEED_BATCHES = [
    ("MAL-001", "mango", "Dasheri", "Malihabad, UP", 850, 2, 31.0, 12.0, 90, 96, 98, "FAC-MAL-01", 3, "Lucknow", "normal"),
    ("MAL-002", "mango", "Dasheri", "Malihabad, UP", 620, 3, 33.0, 13.0, 88, 120, 96, "FAC-MAL-01", 2, "Kanpur", "spike"),
    ("MAL-003", "mango", "Chaunsa", "Malihabad, UP", 1100, 1, 29.5, 11.0, 92, 72, 99, "FAC-LKO-01", 5, "Lucknow", "normal"),
    ("MAL-004", "mango", "Langra", "Malihabad, UP", 430, 4, 34.0, 12.5, 85, 144, 94, "FAC-MAL-01", 1, "Barabanki", "failure"),
    ("MAL-005", "mango", "Dasheri", "Malihabad, UP", 760, 2, 30.0, 10.0, 95, 96, 97, "FAC-SIT-01", 6, "Sitapur", "humidity"),
    ("BAN-101", "banana", "Robusta", "Lucknow district, UP", 980, 2, 30.0, 14.0, 92, 96, 98, "FAC-LKO-01", 4, "Ayodhya", "normal"),
    ("BAN-102", "banana", "Robusta", "Lucknow district, UP", 540, 3, 32.0, 15.5, 90, 120, 95, "FAC-LKO-01", 2, "Kanpur", "spike"),
    ("TOM-201", "tomato", "Arka Rakshak", "Barabanki, UP", 420, 1, 28.0, 12.0, 88, 72, 99, "FAC-LKO-01", 3, "Lucknow", "normal"),
    ("TOM-202", "tomato", "Pusa Ruby", "Sitapur, UP", 300, 3, 31.0, 13.0, 84, 96, 93, "FAC-SIT-01", 1, "Sitapur", "failure"),
    ("POT-301", "potato", "Kufri Jyoti", "Agra belt, UP", 2400, 6, 24.0, 8.0, 92, 240, 99, "FAC-SIT-01", 14, "Kanpur", "normal"),
    ("POT-302", "potato", "Kufri Pokhraj", "Agra belt, UP", 1800, 5, 26.0, 9.0, 90, 180, 98, "FAC-MAL-01", 10, "Lucknow", "humidity"),
    ("MAL-006", "mango", "Dasheri", "Malihabad, UP", 510, 2, 32.5, 12.0, 90, 96, 97, "FAC-MAL-01", 2, "Lucknow", "spike"),
]


def seed_all(db):
    params = parameters()
    for name, p in params.items():
        if not db.get(CommodityParameter, name):
            db.add(CommodityParameter(commodity=name, parameters=p))
    for fid, name, lat, lon in FACILITIES:
        if not db.get(StorageFacility, fid):
            db.add(StorageFacility(id=fid, name=name, latitude=lat, longitude=lon))
    db.flush()
    now = datetime.now(timezone.utc)
    for (bid, comm, var, origin, kg, days_ago, t0, ts, rh, dur, q0, fac, dl_days, dest, scen) in SEED_BATCHES:
        if db.get(AgriculturalBatch, bid):
            continue
        b = AgriculturalBatch(id=bid, commodity=comm, variety=var, origin=origin, weight_kg=kg,
                              harvest_date=date.today() - timedelta(days=days_ago),
                              initial_temperature_c=t0, storage_temperature_c=ts, relative_humidity=rh,
                              storage_duration_hours=dur, initial_quality=q0, facility_id=fac,
                              status="stored", delivery_deadline=now + timedelta(days=dl_days), destination=dest)
        db.add(b)
        db.flush()
        run_and_store(db, b, params[comm], scenario=scen, duration=dur, seed=1000 + int(bid.split("-")[1]))
    db.commit()


def run_and_store(db, batch, p, scenario="normal", duration=48, seed=42, temperature_c=None,
                  humidity=None, initial_temperature_c=None, cooling_coefficient=12, mass_kg=None,
                  severity=0.7, interval_minutes=30, purpose="operational", outside_temperature_c=32,
                  outside_temperature_profile=None):
    out = simulate(p=p, mass_kg=mass_kg or batch.weight_kg,
                   initial_temperature_c=initial_temperature_c if initial_temperature_c is not None else batch.initial_temperature_c,
                   initial_quality=batch.initial_quality,
                   setpoint_c=temperature_c if temperature_c is not None else batch.storage_temperature_c,
                   humidity=humidity if humidity is not None else batch.relative_humidity,
                   duration_hours=duration, interval_minutes=interval_minutes,
                   scenario=scenario, seed=seed, cooling_coefficient=cooling_coefficient,
                   outside_temperature_c=outside_temperature_c,
                   outside_temperature_profile=outside_temperature_profile, severity=severity)
    config = {"scenario": scenario, "duration_hours": duration, "seed": seed, "purpose": purpose,
              "temperature_c": temperature_c, "humidity": humidity,
              "initial_temperature_c": initial_temperature_c, "cooling_coefficient": cooling_coefficient,
              "mass_kg": mass_kg, "severity": severity, "interval_minutes": interval_minutes,
              "outside_temperature_c": outside_temperature_c}
    start = datetime.now(timezone.utc) - timedelta(hours=duration)
    run = SimulationRun(batch_id=batch.id, config=config, summary=out["summary"])
    db.add(run)
    db.flush()
    db.bulk_insert_mappings(
        SimulatedSensorReading,
        [
            {
                "simulation_id": run.id,
                "elapsed_hours": r["elapsed_hours"],
                "timestamp": start + timedelta(hours=r["elapsed_hours"]),
                "ambient_temperature_c": r["ambient_temperature_c"],
                "product_temperature_c": r["product_temperature_c"],
                "relative_humidity": r["relative_humidity"],
                "quality_index": r["quality_index"],
                "degradation_rate_per_hour": r["degradation_rate_per_hour"],
                "cumulative_degradation": r["cumulative_degradation"],
                "cumulative_energy_kwh": r["cumulative_energy_kwh"],
                "power_kw": r["power_kw"],
            }
            for r in out["readings"]
        ],
    )
    db.flush()
    derived = detect(out["readings"], p, start)
    for a in derived:
        db.add(AnomalyAlert(batch_id=batch.id, simulation_id=run.id, severity=a["severity"], timestamp=a["timestamp"],
                            parameter=a["parameter"], observed_value=a["observed_value"],
                            expected_range=a["expected_range"], explanation=a["explanation"],
                            suggested_action=a["suggested_action"]))
    db.commit()
    db.refresh(run)
    return run


def reset_demo(db):
    db.query(AnomalyAlert).delete()
    db.query(SimulatedSensorReading).delete()
    db.query(SimulationRun).delete()
    from app.models.entities import PredictionResult, OptimizationRun, DispatchPlan
    db.query(PredictionResult).delete(); db.query(OptimizationRun).delete(); db.query(DispatchPlan).delete()
    db.query(AgriculturalBatch).delete()
    db.commit()
    seed_all(db)
