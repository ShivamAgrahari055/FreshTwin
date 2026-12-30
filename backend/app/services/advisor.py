"""Situation Advisor: one-step 'when should I remove/dispatch it?' prediction."""
from datetime import datetime, timezone, timedelta
import math
from app.simulation.calibration import fit_arrhenius_to_literature, biot_number_check
from app.simulation.physics import simulate, degradation_rate
from app.services.gov_data import get_market_price, get_weather_profile


def advise_situation(db, body, base_params: dict) -> dict:
    p = dict(base_params)
    lit_fit = fit_arrhenius_to_literature(body.commodity, p)
    p["k_ref_per_hour"] = lit_fit["fitted_k_ref_per_hour"]
    p["activation_energy_j_mol"] = lit_fit["fitted_activation_energy_j_mol"]

    weather_prof = None
    weather_source = f"User-supplied constant {body.outside_temperature_c:.1f} °C"
    if body.use_gov_weather:
        w = get_weather_profile(db, "FAC-MAL-01", 26.8340, 80.7370)
        if w.get("temperature_2m"):
            weather_prof = w["temperature_2m"]
            weather_source = w["source"]

    sim = simulate(
        p=p,
        mass_kg=body.weight_kg,
        initial_temperature_c=body.initial_temperature_c,
        initial_quality=body.initial_quality,
        setpoint_c=body.storage_temperature_c,
        humidity=body.relative_humidity,
        duration_hours=body.horizon_hours,
        interval_minutes=60,
        scenario="normal",
        seed=42,
        cooling_coefficient=body.cooling_coefficient,
        outside_temperature_c=body.outside_temperature_c,
        outside_temperature_profile=weather_prof,
    )
    readings = sim["readings"]
    threshold = float(p.get("quality_threshold", 50.0))

    # Find exact crossing hour within horizon, or extrapolate isothermally from end of horizon
    crossed = next((r for r in readings if r["quality_index"] <= threshold), None)
    if crossed:
        safe_hours = float(crossed["elapsed_hours"])
        rate_end = float(crossed["degradation_rate_per_hour"])
    else:
        q_end = float(readings[-1]["quality_index"])
        t_end = float(readings[-1]["product_temperature_c"])
        rate_end = float(degradation_rate([t_end], p, [body.relative_humidity])[0])
        rate_end += 0.0005 * max(p["chilling_threshold_c"] - t_end, 0)
        extra = math.log(q_end / threshold) / rate_end if (rate_end > 0 and q_end > threshold) else 0.0
        safe_hours = float(body.horizon_hours) + extra

    safe_low = round(safe_hours / 1.3, 1)
    safe_high = round(safe_hours / 0.7, 1)
    now = datetime.now(timezone.utc)
    remove_by = now + timedelta(hours=safe_hours)

    q_48h = next((r["quality_index"] for r in readings if r["elapsed_hours"] >= 48), readings[-1]["quality_index"])
    if safe_hours < 24 or q_48h < 65:
        action = "DISPATCH_IMMEDIATELY"
        action_summary = "High spoilage urgency: dispatch or sell immediately before quality crosses threshold."
        risk = "high"
    elif body.storage_temperature_c < p["chilling_threshold_c"]:
        action = "CHECK_CHILLING"
        action_summary = f"Setpoint {body.storage_temperature_c} °C is below chilling threshold ({p['chilling_threshold_c']} °C). Raise to {p['min_storage_c']}–{p['max_storage_c']} °C."
        risk = "medium"
    elif body.storage_temperature_c > p["max_storage_c"] or body.relative_humidity < p["humidity_min"]:
        action = "OPTIMIZE_SETPOINT"
        action_summary = f"Conditions outside {p['envelope_source']} ({p['min_storage_c']}–{p['max_storage_c']} °C, {p['humidity_min']}–{p['humidity_max']}% RH). Adjust cooling/RH to extend shelf life."
        risk = "medium" if safe_hours >= 72 else "high"
    else:
        action = "STORE_AND_MONITOR"
        action_summary = f"Inside recommended envelope. Safe to hold up to ~{safe_hours / 24:.1f} days; plan dispatch before {remove_by.strftime('%Y-%m-%d %H:%M UTC')}."
        risk = "low" if safe_hours >= 72 else "medium"

    mkt = get_market_price(db, body.commodity, body.destination)
    batch_value = round((body.weight_kg / 100.0) * mkt["modal_price_inr_per_quintal"], 2)
    loss_frac_48h = min(1.0, max(0.0, (body.initial_quality - q_48h) / max(1.0, body.initial_quality - threshold)))
    value_at_risk_48h = round(batch_value * loss_frac_48h, 2)
    rent_48h = round(float(body.storage_rent_inr_per_day) * 2.0, 2)
    hold_48h_net = round(batch_value - rent_48h - value_at_risk_48h, 2)
    verdict = (
        f"Sell / dispatch now: holding 48h loses ~₹{rent_48h + value_at_risk_48h:,.0f} in rent + spoilage risk."
        if (action == "DISPATCH_IMMEDIATELY" or value_at_risk_48h > rent_48h * 3)
        else f"Safe to hold 48h: net value ~₹{hold_48h_net:,.0f} after ₹{rent_48h:,.0f} rent & ₹{value_at_risk_48h:,.0f} risk."
    )

    return {
        "commodity": body.commodity,
        "variety": body.variety,
        "risk_level": risk,
        "action": action,
        "action_summary": action_summary,
        "safe_hold_hours": round(safe_hours, 1),
        "safe_hold_days": round(safe_hours / 24.0, 2),
        "safe_hold_range_hours": [safe_low, safe_high],
        "recommended_remove_by": remove_by.isoformat(),
        "quality_after_48h": round(float(q_48h), 2),
        "quality_threshold": threshold,
        "energy_kwh_over_horizon": round(float(sim["summary"]["energy_kwh"]), 2),
        "biot_check": biot_number_check(body.cooling_coefficient),
        "literature_calibration": {
            "source": lit_fit["source"],
            "fitted_k_ref_per_hour": lit_fit["fitted_k_ref_per_hour"],
            "fitted_activation_energy_j_mol": lit_fit["fitted_activation_energy_j_mol"],
            "mae_days": lit_fit["mae_days"],
        },
        "gov_market": {
            "destination": body.destination,
            "market": mkt["market"],
            "modal_price_inr_per_quintal": mkt["modal_price_inr_per_quintal"],
            "batch_market_value_inr": batch_value,
            "projected_value_at_risk_48h_inr": value_at_risk_48h,
            "rent_48h_inr": rent_48h,
            "sell_today_net_inr": batch_value,
            "hold_48h_net_inr": hold_48h_net,
            "economic_verdict": verdict,
            "price_source": mkt["source"],
            "weather_source": weather_source,
        },
        "readings": readings[:49],
        "disclaimer": "SIMULATED / LITERATURE-CALIBRATED ESTIMATE — NOT A LABORATORY OR PHYSICAL SENSOR MEASUREMENT.",
    }
