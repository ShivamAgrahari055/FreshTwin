"""Constrained setpoint optimization balancing quality retention vs energy.

Scipy minimize_scalar over the commodity's assumed storage envelope.
Hard constraint: candidate setpoint must stay inside [min_storage_c, max_storage_c]
and predicted final quality must be >= minimum_quality when feasible.
Energy uses the explicit assumptions in simulation/physics.py.
"""
import numpy as np
from scipy.optimize import minimize_scalar
from app.simulation.physics import simulate


def _eval(batch, p, setpoint, duration, tariff):
    interval = max(60.0, duration * 60 / 96)
    out = simulate(p=p, mass_kg=batch.weight_kg, initial_temperature_c=batch.initial_temperature_c,
                   initial_quality=batch.initial_quality, setpoint_c=float(setpoint),
                   humidity=batch.relative_humidity, duration_hours=duration,
                   interval_minutes=interval, scenario="normal", seed=7)
    s = out["summary"]
    return {"setpoint_c": round(float(setpoint), 2), "final_quality": round(s["final_quality"], 2),
            "energy_kwh": round(s["energy_kwh"], 3), "cost_inr": round(s["energy_kwh"] * tariff, 2),
            "final_temperature_c": round(s["final_temperature_c"], 2)}


def optimize_batch(batch, p, duration_hours=48, tariff=8.0, quality_weight=0.7, minimum_quality=50.0,
                   modal_price_inr_per_quintal=None):
    lo, hi = float(p["min_storage_c"]), float(p["max_storage_c"])
    current_sp = min(max(batch.storage_temperature_c, lo), hi)
    candidates = [_eval(batch, p, sp, duration_hours, tariff)
                  for sp in np.arange(lo, hi + 0.01, 1.0)]
    current = _eval(batch, p, current_sp, duration_hours, tariff)
    emax = max(c["energy_kwh"] for c in candidates) or 1.0

    def objective(sp):
        c = _eval(batch, p, sp, duration_hours, tariff)
        return quality_weight * (100 - c["final_quality"]) / 100 + (1 - quality_weight) * c["energy_kwh"] / emax

    res = minimize_scalar(objective, bounds=(lo, hi), method="bounded", options={"xatol": 0.25})
    refined = _eval(batch, p, res.x, duration_hours, tariff)
    pool = candidates + [refined]
    feasible = [c for c in pool if c["final_quality"] >= minimum_quality]
    def score(c):
        return quality_weight * (100 - c["final_quality"]) / 100 + (1 - quality_weight) * c["energy_kwh"] / emax
    best = min(feasible, key=score) if feasible else max(pool, key=lambda c: c["final_quality"])
    market_val = round((batch.weight_kg / 100.0) * modal_price_inr_per_quintal, 2) if modal_price_inr_per_quintal else None
    return {
        "batch_id": batch.id,
        "method": "scipy_minimize_scalar_bounded_over_commodity_envelope",
        "objective": f"{quality_weight}·quality_loss_fraction + {1-quality_weight:.2f}·energy_fraction",
        "constraints": {"setpoint_range_c": [lo, hi], "minimum_final_quality": minimum_quality,
                        "humidity_fixed_pct": batch.relative_humidity},
        "current": current,
        "recommended": best,
        "feasible": bool(feasible),
        "quality_tradeoff": round(best["final_quality"] - current["final_quality"], 2),
        "energy_change_pct": round(100 * (best["energy_kwh"] - current["energy_kwh"]) / current["energy_kwh"], 1) if current["energy_kwh"] else 0,
        "cost_change_inr": round(best["cost_inr"] - current["cost_inr"], 2),
        "market_value_inr": market_val,
        "candidates": candidates,
        "assumptions": "Energy from physics.py envelope+extraction/COP model with illustrative coefficients; tariff user-supplied. Setpoint never leaves the commodity envelope.",
        "synthetic": True,
    }
