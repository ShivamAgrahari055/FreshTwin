"""Illustrative engineering parameters, NOT experimentally validated constants."""

DISCLAIMER = "SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS. Illustrative, unvalidated quality estimates; not food-safety advice."


def parameters():
    # Different operational envelopes are scenario assumptions for mature produce,
    # not universal prescriptions: cultivar, ripeness, end use and duration matter.
    profiles = {
        "mango": (10, 13, 85, 95, 3650, 45000, 0.0018, 10),
        "banana": (13, 15, 90, 95, 3500, 42000, 0.0025, 12),
        "tomato": (10, 15, 85, 95, 3900, 38000, 0.0030, 10),
        "potato": (7, 10, 90, 95, 3400, 35000, 0.0007, 6),
    }
    return {name: {
        "min_storage_c": lo, "max_storage_c": hi, "humidity_min": rh_lo,
        "humidity_max": rh_hi, "cp_j_kg_k": cp, "activation_energy_j_mol": ea,
        "k_ref_per_hour": k, "reference_temperature_c": 12,
        "chilling_threshold_c": chilling, "quality_threshold": 50,
        "area_coefficient_m2_kg_two_thirds": 0.65, "cop": 2.5,
        "envelope_ua_w_k_per_kg": 0.035, "base_power_w_per_kg": 0.12,
        "parameter_status": "illustrative_not_experimentally_validated",
        "calibration_source": None,
    } for name, (lo, hi, rh_lo, rh_hi, cp, ea, k, chilling) in profiles.items()}