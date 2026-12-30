"""Transparent dispatch prioritisation over demonstration locations (UP).

Score (0-100): 40·remaining-shelf-life urgency + 30·quality risk +
20·deadline urgency + 10·weight factor. Distances are haversine between the
batch facility and the destination city (illustrative coordinates).
"""
import math
from datetime import datetime, timezone
from app.services.predictions import predict_for_batch

DESTINATIONS = {
    "Lucknow": (26.8467, 80.9462), "Kanpur": (26.4651, 80.9486),
    "Sitapur": (27.5646, 80.6800), "Barabanki": (26.9322, 81.1965),
    "Ayodhya": (26.8001, 82.1980),
}


def haversine_km(a, b):
    R = 6371.0
    p1, p2 = math.radians(a[0]), math.radians(b[0])
    dp = math.radians(b[0] - a[0]); dl = math.radians(b[1] - a[1])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def clamp01(x):
    return max(0.0, min(1.0, x))


def build_plan(db, batches, params_by_commodity):
    now = datetime.now(timezone.utc)
    items = []
    for b in batches:
        if b.status == "delivered":
            continue
        pred = predict_for_batch(db, b, params_by_commodity[b.commodity])
        rsl_c = clamp01(1 - pred["remaining_shelf_life_hours"] / 168) * 40
        q_c = clamp01((90 - pred["current_quality_index"]) / 40) * 30
        if b.delivery_deadline:
            dl = b.delivery_deadline if b.delivery_deadline.tzinfo else b.delivery_deadline.replace(tzinfo=timezone.utc)
            hours_left = (dl - now).total_seconds() / 3600
            d_c = clamp01(1 - hours_left / 120) * 20
        else:
            hours_left, d_c = None, 0.0
        w_c = clamp01(b.weight_kg / 2000) * 10
        score = round(rsl_c + q_c + d_c + w_c, 1)
        fac = b.facility
        dest = DESTINATIONS.get(b.destination, DESTINATIONS["Lucknow"])
        dist = haversine_km((fac.latitude, fac.longitude), dest) if fac else 0.0
        reasons = []
        if rsl_c >= 25:
            reasons.append(f"Short remaining shelf life (~{pred['remaining_shelf_life_hours']:.0f} h)")
        if q_c >= 15:
            reasons.append(f"Elevated quality risk (index {pred['current_quality_index']:.0f})")
        if d_c >= 10:
            reasons.append("Delivery deadline approaching")
        if not reasons:
            reasons.append("Stable quality; standard priority")
        items.append({
            "batch_id": b.id, "commodity": b.commodity, "destination": b.destination,
            "facility_id": b.facility_id, "facility_name": fac.name if fac else None,
            "facility_coords": [fac.latitude, fac.longitude] if fac else None,
            "destination_coords": list(dest), "distance_km": round(dist, 1),
            "estimated_travel_hours": round(dist / 38, 2),
            "weight_kg": b.weight_kg, "priority_score": score,
            "score_breakdown": {"shelf_life_urgency": round(rsl_c, 1), "quality_risk": round(q_c, 1),
                                "deadline_urgency": round(d_c, 1), "weight": round(w_c, 1)},
            "remaining_shelf_life_hours": pred["remaining_shelf_life_hours"],
            "current_quality_index": pred["current_quality_index"],
            "risk_level": pred["risk_level"], "reasons": reasons,
            "modal_price_inr_per_quintal": pred["gov_provenance"]["modal_price_inr_per_quintal"],
            "batch_market_value_inr": pred["gov_provenance"]["batch_market_value_inr"],
            "estimated_value_at_risk_inr": pred["gov_provenance"]["estimated_value_at_risk_inr"],
            "price_source": pred["gov_provenance"]["price_source"],
        })
    items.sort(key=lambda x: (-x["priority_score"], x["batch_id"]))
    return {
        "method": "transparent weighted priority score (40/30/20/10) + haversine distance at assumed 38 km/h",
        "assumptions": "Illustrative UP coordinates; no live traffic or GPS. Travel time = haversine distance / 38 km/h.",
        "order": [i["batch_id"] for i in items], "items": items, "synthetic": True,
    }
