"""Literature-anchored Arrhenius calibration & Biot number validity check.

Uses scipy.optimize.least_squares to fit (k_ref_per_hour, activation_energy_j_mol)
against published post-harvest temperature-vs-shelf-life benchmarks (ICAR-CISH,
NHB, ICAR-CPRI, FAO). These are literature-derived reference points, not
project-conducted laboratory experiments.
"""
import math
import numpy as np
from scipy.optimize import least_squares
from app.simulation.physics import R

# Published / guideline shelf-life benchmarks: (temperature_c, shelf_life_days, source_note)
LITERATURE_BENCHMARKS = {
    "mango": {
        "source": "ICAR-CISH Lucknow / Post-Harvest Dasheri Guidelines",
        "points": [
            (10.0, 18.0, "Near chilling threshold (~18 d)"),
            (12.5, 17.5, "ICAR-CISH ideal cold storage 12-13 C (14-21 d)"),
            (20.0, 9.0, "Intermediate ripening (~8-10 d)"),
            (30.0, 5.5, "Warm ambient (~5-6 d)"),
            (35.0, 4.0, "UP summer ambient (~4 d)"),
        ],
    },
    "banana": {
        "source": "NHB / ICAR Banana Post-Harvest Guidelines",
        "points": [
            (13.5, 21.0, "Ideal cold storage 13-15 C (14-28 d)"),
            (18.0, 12.0, "Ripening room (~10-14 d)"),
            (25.0, 7.0, "Moderate ambient (~6-8 d)"),
            (32.0, 4.0, "Warm ambient (~3-5 d)"),
        ],
    },
    "tomato": {
        "source": "NHB / ICAR Tomato Post-Harvest Guidelines",
        "points": [
            (12.0, 12.0, "Mature-green/breaker cold storage 10-15 C (7-14 d)"),
            (18.0, 8.0, "Cool ambient (~7-9 d)"),
            (25.0, 5.0, "Room temperature (~4-6 d)"),
            (32.0, 3.0, "Hot ambient (~2.5-3.5 d)"),
        ],
    },
    "potato": {
        "source": "ICAR-CPRI / NHB Cold Storage Guidelines",
        "points": [
            (8.0, 120.0, "Cold storage 7-10 C (90-180 d)"),
            (15.0, 45.0, "Intermediate store (~40-50 d)"),
            (25.0, 20.0, "Ambient storage (~15-25 d)"),
            (32.0, 11.0, "Hot ambient (~10-12 d)"),
        ],
    },
}


def fit_arrhenius_to_literature(commodity: str, p: dict) -> dict:
    """Fit k_ref and Ea to published shelf-life benchmarks (Q: 100 -> quality_threshold)."""
    bench = LITERATURE_BENCHMARKS.get(commodity)
    if not bench:
        raise ValueError(f"No literature benchmarks for {commodity}")

    q_ratio = 100.0 / float(p.get("quality_threshold", 50.0))
    ln_q = math.log(q_ratio)
    t_ref_k = float(p.get("reference_temperature_c", 12.0)) + 273.15
    pts = bench["points"]
    temps_c = np.array([pt[0] for pt in pts], dtype=float)
    obs_hours = np.array([pt[1] * 24.0 for pt in pts], dtype=float)
    obs_k = ln_q / obs_hours
    temps_k = temps_c + 273.15

    def residuals(x):
        k_ref, ea = x
        pred_k = k_ref * np.exp((ea / R) * (1.0 / t_ref_k - 1.0 / temps_k))
        pred_hours = ln_q / np.maximum(pred_k, 1e-9)
        return (pred_hours - obs_hours) / np.maximum(obs_hours, 1.0)

    x0 = np.array([float(p["k_ref_per_hour"]), float(p["activation_energy_j_mol"])])
    res = least_squares(residuals, x0, bounds=([1e-5, 10000.0], [0.1, 120000.0]))
    k_fit, ea_fit = float(res.x[0]), float(res.x[1])

    pred_k = k_fit * np.exp((ea_fit / R) * (1.0 / t_ref_k - 1.0 / temps_k))
    pred_hours = ln_q / pred_k
    err_h = pred_hours - obs_hours
    mae_h = float(np.mean(np.abs(err_h)))
    rmse_h = float(np.sqrt(np.mean(err_h ** 2)))

    return {
        "commodity": commodity,
        "source": bench["source"],
        "fitted_k_ref_per_hour": round(k_fit, 6),
        "fitted_activation_energy_j_mol": round(ea_fit, 1),
        "current_k_ref_per_hour": p["k_ref_per_hour"],
        "current_activation_energy_j_mol": p["activation_energy_j_mol"],
        "mae_hours": round(mae_h, 1),
        "rmse_hours": round(rmse_h, 1),
        "mae_days": round(mae_h / 24.0, 2),
        "points": [
            {
                "temperature_c": float(temps_c[i]),
                "benchmark_days": float(pts[i][1]),
                "fitted_days": round(float(pred_hours[i] / 24.0), 2),
                "note": pts[i][2],
            }
            for i in range(len(pts))
        ],
        "method": "scipy_least_squares_relative_shelf_life_fit",
        "note": "Fitted to published post-harvest guideline ranges; not a substitute for cultivar-specific lab validation.",
    }


def biot_number_check(h_w_m2k: float, characteristic_length_m: float = 0.04, k_thermal_w_mk: float = 0.55) -> dict:
    """Evaluate Biot number Bi = h * Lc / k_thermal for lumped-capacitance validity.

    For a single fruit (e.g. Dasheri mango radius ~0.04-0.05 m, k ~ 0.55 W/mK),
    Bi < 0.1 indicates uniform internal temperature; Bi >= 0.1 means internal
    conduction gradients exist and lumped capacitance is an effective aggregate.
    """
    bi = (float(h_w_m2k) * float(characteristic_length_m)) / float(k_thermal_w_mk)
    valid = bi < 0.1
    return {
        "biot_number": round(bi, 3),
        "lumped_capacitance_strictly_valid": valid,
        "characteristic_length_m": characteristic_length_m,
        "assumed_thermal_conductivity_w_mk": k_thermal_w_mk,
        "interpretation": (
            f"Bi = {bi:.2f} < 0.1: uniform internal fruit temperature assumption holds well."
            if valid
            else f"Bi = {bi:.2f} >= 0.1: internal core-to-surface temperature gradients exist; lumped model represents an effective aggregate batch temperature."
        ),
    }
