"""Physics-based remaining-shelf-life estimation with honest uncertainty.

Method: isothermal extrapolation at the most recent degradation rate from the
latest simulation, plus a ±30% rate sensitivity band. Isolation Forest is used
only as an outlier flag over simulated readings when enough samples exist.
It is NOT presented as an accuracy-validated ML model.
"""
import math
import numpy as np
from app.simulation.physics import degradation_rate


def latest_simulation(db, batch_id):
    from app.models.entities import SimulationRun
    return (db.query(SimulationRun).filter_by(batch_id=batch_id)
            .order_by(SimulationRun.created_at.desc()).first())


def predict_for_batch(db, batch, p: dict) -> dict:
    sim = latest_simulation(db, batch.id)
    factors = []
    if sim is None:
        # In-memory normal run so predictions still work before any stored sim.
        from app.simulation.physics import simulate
        sim = simulate(p=p, mass_kg=batch.weight_kg, initial_temperature_c=batch.initial_temperature_c,
                       initial_quality=batch.initial_quality, setpoint_c=batch.storage_temperature_c,
                       humidity=batch.relative_humidity, duration_hours=batch.storage_duration_hours,
                       interval_minutes=60, scenario="normal", seed=42)
        readings, summary = sim["readings"], sim["summary"]
        source = "in_memory_baseline_simulation (no stored run yet)"
    else:
        readings = [{k: getattr(r, k) for k in ("elapsed_hours", "ambient_temperature_c", "product_temperature_c",
                    "relative_humidity", "quality_index", "degradation_rate_per_hour",
                    "cumulative_degradation", "cumulative_energy_kwh", "power_kw")} for r in sim.readings]
        summary = sim.summary
        source = f"stored simulation {sim.id}"

    temps = np.array([r["product_temperature_c"] for r in readings])
    quality = float(readings[-1]["quality_index"]) if readings else batch.initial_quality
    threshold = float(p.get("quality_threshold", 50))
    rate_now = float(degradation_rate(temps[-1:], p, [readings[-1]["relative_humidity"]])[0]) if len(readings) else 0.0
    # Add chilling term to match physics module
    rate_now += 0.0005 * max(p["chilling_threshold_c"] - float(temps[-1]), 0) if len(temps) else 0

    def rsl(rate):
        if rate <= 0 or quality <= threshold:
            return 0.0
        return math.log(quality / threshold) / rate

    rsl_h = rsl(rate_now)
    rsl_low = rsl(rate_now * 1.3)   # faster degradation -> shorter life
    rsl_high = rsl(rate_now * 0.7)

    mean_t = float(np.mean(temps)) if len(temps) else batch.storage_temperature_c
    if mean_t > p["reference_temperature_c"] + 2:
        factors.append(f"Mean product temperature {mean_t:.1f} °C is above the {p['reference_temperature_c']} °C reference; Arrhenius rate is elevated.")
    if summary.get("chilling_exposure_hours", 0) > 1:
        factors.append(f"Chilling exposure ~{summary['chilling_exposure_hours']:.1f} h below {p['chilling_threshold_c']} °C adds a separate chilling-injury term.")
    rh = np.array([r["relative_humidity"] for r in readings]) if readings else np.array([batch.relative_humidity])
    if float(np.mean(rh)) < p["humidity_min"] or float(np.mean(rh)) > p["humidity_max"]:
        factors.append(f"Mean humidity {float(np.mean(rh)):.0f} %RH is outside the assumed {p['humidity_min']}–{p['humidity_max']} % band.")
    if quality < 80:
        factors.append(f"Estimated quality has fallen to {quality:.1f}/100; less margin remains before the {threshold:.0f} threshold.")
    if not factors:
        factors.append("No dominant risk factor in the latest run; temperature and humidity stayed near assumed setpoints.")

    # Optional Isolation Forest outlier flag (synthetic-data method check only)
    ml_note = "Not enough readings for Isolation Forest outlier flag."
    outlier_share = None
    if len(readings) >= 20:
        try:
            from sklearn.ensemble import IsolationForest
            X = np.array([[r["ambient_temperature_c"], r["product_temperature_c"], r["relative_humidity"], r["power_kw"]] for r in readings])
            clf = IsolationForest(n_estimators=80, contamination=0.05, random_state=42).fit(X)
            pred = clf.predict(X)
            outlier_share = float(np.mean(pred == -1))
            ml_note = (f"Isolation Forest (contamination=0.05) flagged {outlier_share*100:.1f}% of simulated samples as outliers. "
                       "Demonstration-only synthetic check — not an accuracy-validated model.")
        except Exception as exc:  # pragma: no cover
            ml_note = f"Isolation Forest unavailable ({exc})."

    if rsl_h < 24 or quality < 65:
        risk = "high"
    elif rsl_h < 72 or quality < 80:
        risk = "medium"
    else:
        risk = "low"

    from app.services.gov_data import get_market_price
    mkt = get_market_price(db, batch.commodity, batch.destination)
    batch_value_inr = round((batch.weight_kg / 100.0) * mkt["modal_price_inr_per_quintal"], 2)
    loss_frac = min(1.0, max(0.0, (batch.initial_quality - quality) / max(1.0, batch.initial_quality - threshold)))
    value_at_risk_inr = round(batch_value_inr * loss_frac, 2)

    return {
        "batch_id": batch.id, "method": "physics_based_first_order_arrhenius_extrapolation",
        "method_class": "physics_based_estimate (with ±30% rate sensitivity; not a statistical confidence interval)",
        "source_simulation": source,
        "current_quality_index": round(quality, 2),
        "quality_threshold": threshold,
        "current_degradation_rate_per_hour": round(rate_now, 6),
        "remaining_shelf_life_hours": round(rsl_h, 1),
        "remaining_shelf_life_range_hours": [round(rsl_low, 1), round(rsl_high, 1)],
        "risk_level": risk,
        "factors": factors,
        "ml_outlier_note": ml_note,
        "outlier_share": outlier_share,
        "mean_product_temperature_c": round(mean_t, 2),
        "parameter_status": p.get("parameter_status"),
        "gov_provenance": {
            "envelope_source": p.get("envelope_source"),
            "agmarknet_market": mkt["market"],
            "modal_price_inr_per_quintal": mkt["modal_price_inr_per_quintal"],
            "batch_market_value_inr": batch_value_inr,
            "estimated_value_at_risk_inr": value_at_risk_inr,
            "price_source": mkt["source"],
            "is_fallback": mkt["is_fallback"],
        },
        "synthetic": True,
        "disclaimer": "SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS. Illustrative estimate only; parameters are unvalidated assumptions, not measured spoilage.",
    }
