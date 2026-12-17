"""Rule-based anomaly episodes over simulated readings (transparent thresholds)."""
from datetime import timedelta


def detect(readings: list[dict], p: dict, start) -> list[dict]:
    alerts: list[dict] = []
    if len(readings) < 3:
        return alerts

    def ts(i):
        return start + timedelta(hours=float(readings[i]["elapsed_hours"]))

    def episodes(condition, parameter, expected, severity_fn, explain, action):
        run = []
        for i, r in enumerate(readings + [None]):
            hit = r is not None and condition(r, i)
            if hit:
                run.append(i)
            elif run:
                peak = max(run, key=lambda j: abs(readings[j][parameter]) if isinstance(readings[j][parameter], (int, float)) else 0)
                val = float(readings[peak]["ambient_temperature_c"] if parameter == "ambient_temperature_c" else readings[peak][parameter])
                alerts.append({
                    "timestamp": ts(run[0]), "parameter": parameter, "observed_value": val,
                    "expected_range": expected, "severity": severity_fn(val),
                    "explanation": explain(val), "suggested_action": action,
                })
                run = []

    hi, lo = p["max_storage_c"], p["min_storage_c"]
    episodes(lambda r, i: r["product_temperature_c"] > hi + 1.5, "product_temperature_c",
             f"≤ {hi + 1.5} °C (commodity max {hi} °C + margin)",
             lambda v: "high" if v > hi + 5 else "medium",
             lambda v: f"Product temperature reached {v:.1f} °C, above the assumed storage envelope; Arrhenius degradation accelerates with temperature.",
             "Check cooling unit and door seals; prioritise dispatch if quality is falling.")
    episodes(lambda r, i: r["product_temperature_c"] < lo - 2, "product_temperature_c",
             f"≥ {lo - 2} °C (commodity min {lo} °C - margin)",
             lambda v: "medium",
             lambda v: f"Product temperature {v:.1f} °C is below the assumed envelope; chilling-injury risk for this commodity profile.",
             "Raise setpoint toward the commodity envelope and inspect the thermostat.")
    episodes(lambda r, i: r["relative_humidity"] < p["humidity_min"] - 3 or r["relative_humidity"] > p["humidity_max"] + 3,
             "relative_humidity", f"{p['humidity_min'] - 3}–{p['humidity_max'] + 3} %RH",
             lambda v: "medium",
             lambda v: f"Relative humidity {v:.0f} % is outside the assumed operating band, increasing moisture-loss or condensation sensitivity.",
             "Inspect humidifier / door discipline and re-check RH sensor placement in simulation.")
    # Power outliers vs rolling median proxy (global median)
    import statistics
    powers = [r["power_kw"] for r in readings]
    med = statistics.median(powers)
    if med > 0:
        episodes(lambda r, i: r["power_kw"] > 2.5 * med and r["power_kw"] > med + 0.3, "power_kw",
                 f"≤ {2.5 * med:.2f} kW (2.5× median {med:.2f} kW)",
                 lambda v: "medium",
                 lambda v: f"Power draw {v:.2f} kW spikes well above the run median, suggesting compressor cycling or instability.",
                 "Inspect compressor staging and setpoint deadband in simulation.")
    # Sudden ambient jumps
    for i in range(1, len(readings)):
        d = readings[i]["ambient_temperature_c"] - readings[i - 1]["ambient_temperature_c"]
        if abs(d) > 4:
            alerts.append({
                "timestamp": ts(i), "parameter": "ambient_temperature_c",
                "observed_value": float(readings[i]["ambient_temperature_c"]),
                "expected_range": "step change ≤ 4 °C per sample",
                "severity": "high" if abs(d) > 8 else "medium",
                "explanation": f"Ambient temperature jumped {d:+.1f} °C between samples — consistent with a simulated disturbance or cooling failure window.",
                "suggested_action": "Review disturbance timeline; increase sampling in replay to localise the event.",
            })
    alerts.sort(key=lambda a: a["timestamp"])
    return alerts[:80]
