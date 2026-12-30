"""Units: hours, deg C (converted to K for Arrhenius), kg, W, kWh.

Lumped produce mass is an effective aggregate, not a resolved pallet model.
Humidity/chilling penalties are illustrative sensitivity terms, not validated kinetics.
"""
import numpy as np
from scipy.integrate import solve_ivp, cumulative_trapezoid

R = 8.314462618


def degradation_rate(temperature_c, p, humidity=None):
    temperature = np.asarray(temperature_c, dtype=float)
    if np.any(~np.isfinite(temperature)) or np.any(temperature <= -273.15):
        raise ValueError("Temperature must be finite and above absolute zero")
    # Algebraically identical to A0 exp(-Ea/RT), anchored at a reference rate.
    rate = p["k_ref_per_hour"] * np.exp(p["activation_energy_j_mol"] / R *
        (1 / (p["reference_temperature_c"] + 273.15) - 1 / (temperature + 273.15)))
    if humidity is not None:
        deficit = np.maximum(p["humidity_min"] - np.asarray(humidity), 0)
        excess = np.maximum(np.asarray(humidity) - p["humidity_max"], 0)
        rate = rate * (1 + 0.015 * deficit + 0.01 * excess)
    return rate


def simulate(*, p, mass_kg, initial_temperature_c, initial_quality, setpoint_c,
             humidity=90, duration_hours=48, interval_minutes=30, scenario="normal",
             severity=0.7, seed=42, cooling_coefficient=12, outside_temperature_c=32,
             outside_temperature_profile=None):
    values = [mass_kg, initial_temperature_c, initial_quality, setpoint_c, humidity,
              duration_hours, interval_minutes, severity, cooling_coefficient, outside_temperature_c]
    if not all(np.isfinite(v) for v in values):
        raise ValueError("All model inputs must be finite")
    if mass_kg <= 0 or cooling_coefficient <= 0 or duration_hours <= 0 or interval_minutes <= 0:
        raise ValueError("Mass, cooling coefficient, duration and interval must be positive")
    if min(initial_temperature_c, setpoint_c, outside_temperature_c) <= -273.15:
        raise ValueError("Invalid physical temperature")
    if not 0 < initial_quality <= 100 or not 0 <= humidity <= 100 or not 0 <= severity <= 1:
        raise ValueError("Quality, humidity or severity outside valid range")
    n = int(np.ceil(duration_hours * 60 / interval_minutes)) + 1
    if n > 2001:
        raise ValueError("Maximum 2,001 readings")
    if scenario not in {"normal", "spike", "failure", "humidity"}:
        raise ValueError("Unknown scenario")
    t = np.linspace(0, duration_hours, n)
    if outside_temperature_profile and len(outside_temperature_profile) >= 2:
        prof = np.asarray(outside_temperature_profile, dtype=float)
        if np.any(~np.isfinite(prof)) or np.any(prof <= -273.15):
            raise ValueError("Invalid temperature in outside_temperature_profile")
        t_prof = np.linspace(0, min(duration_hours, float(len(prof) - 1)), len(prof))
        t_out_arr = np.interp(t % max(t_prof[-1], 1.0), t_prof, prof)
    else:
        t_out_arr = np.full(n, float(outside_temperature_c))
    rng = np.random.default_rng(seed)
    air = setpoint_c + 0.3 * np.sin(t * np.pi / 3) + rng.normal(0, 0.12, n)
    rh = np.clip(humidity + rng.normal(0, 0.7, n), 0, 100)
    disturbance = (t >= duration_hours * 0.35) & (t <= duration_hours * 0.65)
    if scenario == "spike":
        air[disturbance] += 14 * severity
    elif scenario == "failure":
        air[disturbance] += (t_out_arr[disturbance] - setpoint_c) * severity
    elif scenario == "humidity":
        rh[disturbance] = np.clip(rh[disturbance] - 35 * severity, 0, 100)
    area = p["area_coefficient_m2_kg_two_thirds"] * mass_kg ** (2 / 3)
    coefficient = cooling_coefficient * area / (mass_kg * p["cp_j_kg_k"]) * 3600
    solution = solve_ivp(lambda hour, temp: coefficient * (np.interp(hour, t, air) - temp),
        (0, duration_hours), [initial_temperature_c], t_eval=t,
        max_step=min(interval_minutes / 60, 0.25), rtol=1e-6, atol=1e-7)
    if not solution.success:
        raise ValueError("Heat-transfer integration failed")
    product = solution.y[0]
    rate = degradation_rate(product, p, rh)
    # Cold injury is separate from Arrhenius warm-temperature deterioration.
    chilling = 0.0005 * np.maximum(p["chilling_threshold_c"] - product, 0)
    rate = rate + chilling
    dose = cumulative_trapezoid(rate, t, initial=0)
    quality = initial_quality * np.exp(-dose)
    # Allocate an illustrative facility envelope/base load to the batch by mass.
    envelope_w = p["envelope_ua_w_k_per_kg"] * mass_kg * np.maximum(t_out_arr - air, 0)
    extraction_w = np.maximum(cooling_coefficient * area * (product - air), 0)
    power = (envelope_w + extraction_w) / (1000 * p["cop"]) + p["base_power_w_per_kg"] * mass_kg / 1000
    if scenario == "failure":
        power[disturbance] *= 1 - severity
    energy = cumulative_trapezoid(power, t, initial=0)
    exposure = float(np.trapezoid(np.maximum(product - p["reference_temperature_c"], 0), t)) if hasattr(np, "trapezoid") else float(np.trapz(np.maximum(product - p["reference_temperature_c"], 0), t))
    readings = [{"elapsed_hours": float(t[i]), "ambient_temperature_c": float(air[i]),
        "product_temperature_c": float(product[i]), "relative_humidity": float(rh[i]),
        "quality_index": float(quality[i]), "degradation_rate_per_hour": float(rate[i]),
        "cumulative_degradation": float(dose[i]), "cumulative_energy_kwh": float(energy[i]),
        "power_kw": float(power[i])} for i in range(n)]
    summary = {"initial_quality": initial_quality, "final_quality": float(quality[-1]),
        "final_temperature_c": float(product[-1]), "energy_kwh": float(energy[-1]),
        "mean_temperature_c": float(np.mean(air)), "thermal_exposure_degree_hours": exposure,
        "cumulative_degradation": float(dose[-1]), "final_rate_per_hour": float(rate[-1]),
        "quality_range": [float(initial_quality * np.exp(-1.3 * dose[-1])), float(initial_quality * np.exp(-0.7 * dose[-1]))],
        "uncertainty_method": "Sensitivity to ±30% total degradation rate; NOT a statistical confidence interval",
        "effective_area_m2": float(area), "parameter_status": p["parameter_status"],
        "chilling_exposure_hours": float(np.sum(np.diff(t) * (product[1:] < p["chilling_threshold_c"]))),
        "model": "lumped_heat_transfer_first_order_arrhenius", "synthetic": True}
    return {"summary": summary, "readings": readings}