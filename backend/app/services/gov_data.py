"""Public government & open meteorological data ingestion with DB caching.

Sources:
- AGMARKNET via data.gov.in OGD API (resource 9ef84268-d588-465a-a308-a864a43d0070)
  for Uttar Pradesh mandi prices (INR/quintal). Falls back to a documented UP
  reference snapshot when DATA_GOV_API_KEY is unset or the API is unreachable.
- Open-Meteo hourly forecast (IMD/GFS-aligned) for UP facility coordinates.
  Falls back to a diurnal UP summer curve when offline or disabled.
- NHB / NCCD Uttar Pradesh cold-storage infrastructure context (~2,450+ units,
  ~15.09M MT capacity statewide; 38-40% of India's cold storage capacity).
"""
from datetime import datetime, timezone, timedelta
import json
import logging
import math
import urllib.parse
import urllib.request
from app.core.config import DATA_GOV_API_KEY, GOV_WEATHER_ENABLED, GOV_CACHE_TTL_HOURS
from app.models.entities import GovDataSnapshot, StorageFacility

log = logging.getLogger("freshtwin.gov_data")

AGMARKNET_RESOURCE = "https://api.data.gov.in/resource/9ef84268-d588-465a-a308-a864a43d0070"
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"

COMMODITY_API_NAMES = {
    "mango": "Mango",
    "banana": "Banana",
    "tomato": "Tomato",
    "potato": "Potato",
}

# Documented UP mandi reference prices (INR/quintal) used only when live data.gov.in API is unavailable.
FALLBACK_MANDI_PRICES = {
    "mango": {
        "Lucknow": {"modal_price": 4800.0, "min_price": 3800.0, "max_price": 5600.0, "variety": "Dasheri", "market": "Lucknow"},
        "Kanpur": {"modal_price": 5100.0, "min_price": 4200.0, "max_price": 6000.0, "variety": "Dasheri", "market": "Kanpur(Grain)"},
        "Sitapur": {"modal_price": 4400.0, "min_price": 3500.0, "max_price": 5100.0, "variety": "Dasheri", "market": "Sitapur"},
        "Barabanki": {"modal_price": 4550.0, "min_price": 3700.0, "max_price": 5200.0, "variety": "Dasheri", "market": "Barabanki"},
        "Ayodhya": {"modal_price": 4950.0, "min_price": 4000.0, "max_price": 5700.0, "variety": "Dasheri", "market": "Faizabad"},
    },
    "banana": {
        "Lucknow": {"modal_price": 2400.0, "min_price": 1900.0, "max_price": 2900.0, "variety": "Robusta", "market": "Lucknow"},
        "Kanpur": {"modal_price": 2550.0, "min_price": 2100.0, "max_price": 3000.0, "variety": "Robusta", "market": "Kanpur"},
        "Sitapur": {"modal_price": 2250.0, "min_price": 1800.0, "max_price": 2700.0, "variety": "Robusta", "market": "Sitapur"},
        "Barabanki": {"modal_price": 2300.0, "min_price": 1850.0, "max_price": 2800.0, "variety": "Robusta", "market": "Barabanki"},
        "Ayodhya": {"modal_price": 2500.0, "min_price": 2000.0, "max_price": 2950.0, "variety": "Robusta", "market": "Faizabad"},
    },
    "tomato": {
        "Lucknow": {"modal_price": 2800.0, "min_price": 2200.0, "max_price": 3400.0, "variety": "Hybrid", "market": "Lucknow"},
        "Kanpur": {"modal_price": 2900.0, "min_price": 2300.0, "max_price": 3500.0, "variety": "Hybrid", "market": "Kanpur"},
        "Sitapur": {"modal_price": 2500.0, "min_price": 2000.0, "max_price": 3100.0, "variety": "Local", "market": "Sitapur"},
        "Barabanki": {"modal_price": 2600.0, "min_price": 2100.0, "max_price": 3200.0, "variety": "Hybrid", "market": "Barabanki"},
        "Ayodhya": {"modal_price": 2750.0, "min_price": 2200.0, "max_price": 3300.0, "variety": "Local", "market": "Faizabad"},
    },
    "potato": {
        "Lucknow": {"modal_price": 1650.0, "min_price": 1400.0, "max_price": 1900.0, "variety": "Desi", "market": "Lucknow"},
        "Kanpur": {"modal_price": 1600.0, "min_price": 1350.0, "max_price": 1850.0, "variety": "Desi", "market": "Kanpur"},
        "Sitapur": {"modal_price": 1520.0, "min_price": 1300.0, "max_price": 1750.0, "variety": "Desi", "market": "Sitapur"},
        "Barabanki": {"modal_price": 1580.0, "min_price": 1350.0, "max_price": 1800.0, "variety": "Desi", "market": "Barabanki"},
        "Ayodhya": {"modal_price": 1680.0, "min_price": 1420.0, "max_price": 1950.0, "variety": "Desi", "market": "Faizabad"},
    },
}

NHB_UP_CONTEXT = {
    "source": "NHB / NCCD Public Cold Storage Registry Context (Uttar Pradesh)",
    "state": "Uttar Pradesh",
    "approx_units_statewide": 2450,
    "approx_capacity_mt": 15090000,
    "national_share_pct": "38-40%",
    "notes": "UP holds the largest cold-storage capacity in India, predominantly potato-oriented; multi-chamber modernization follows NCCD standards.",
}


def _http_json(url: str, timeout: int = 8) -> dict:
    req = urllib.request.Request(url, headers={"User-Agent": "FreshTwin-AI/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _latest_snapshot(db, source: str, key: str):
    return (db.query(GovDataSnapshot)
            .filter_by(source=source, key=key)
            .order_by(GovDataSnapshot.fetched_at.desc())
            .first())


def _is_fresh(snap) -> bool:
    if not snap or not snap.fetched_at:
        return False
    ts = snap.fetched_at if snap.fetched_at.tzinfo else snap.fetched_at.replace(tzinfo=timezone.utc)
    return (datetime.now(timezone.utc) - ts) < timedelta(hours=GOV_CACHE_TTL_HOURS)


def _fetch_agmarknet(commodity: str) -> tuple[dict, bool]:
    api_comm = COMMODITY_API_NAMES.get(commodity, commodity.title())
    fallback = FALLBACK_MANDI_PRICES.get(commodity, FALLBACK_MANDI_PRICES["mango"])
    if not DATA_GOV_API_KEY:
        return {
            "commodity": commodity,
            "markets": fallback,
            "record_count": len(fallback),
            "source_name": "AGMARKNET (UP Reference Fallback — set DATA_GOV_API_KEY for live data.gov.in feed)",
            "resource_url": AGMARKNET_RESOURCE,
        }, True

    qs = urllib.parse.urlencode({
        "api-key": DATA_GOV_API_KEY,
        "format": "json",
        "filters[state.keyword]": "Uttar Pradesh",
        "filters[commodity]": api_comm,
        "limit": 100,
    })
    try:
        data = _http_json(f"{AGMARKNET_RESOURCE}?{qs}")
        records = data.get("records") or []
        markets = dict(fallback)
        for rec in records:
            mkt = str(rec.get("market") or "").strip()
            modal = rec.get("modal_price")
            if not mkt or modal is None:
                continue
            try:
                modal_f = float(modal)
                min_f = float(rec.get("min_price") or modal_f)
                max_f = float(rec.get("max_price") or modal_f)
            except (TypeError, ValueError):
                continue
            for dest in ("Lucknow", "Kanpur", "Sitapur", "Barabanki", "Ayodhya"):
                if dest.lower() in mkt.lower() or (dest == "Ayodhya" and "faizabad" in mkt.lower()):
                    markets[dest] = {
                        "modal_price": modal_f,
                        "min_price": min_f,
                        "max_price": max_f,
                        "variety": rec.get("variety") or "Standard",
                        "market": mkt,
                        "arrival_date": rec.get("arrival_date"),
                    }
        return {
            "commodity": commodity,
            "markets": markets,
            "record_count": len(records),
            "source_name": "AGMARKNET / data.gov.in (live OGD API)",
            "resource_url": AGMARKNET_RESOURCE,
        }, False
    except Exception as exc:
        log.warning("AGMARKNET fetch failed for %s: %s; using fallback", commodity, exc)
        return {
            "commodity": commodity,
            "markets": fallback,
            "record_count": len(fallback),
            "source_name": f"AGMARKNET (UP Reference Fallback — live fetch failed: {exc})",
            "resource_url": AGMARKNET_RESOURCE,
        }, True


def _diurnal_fallback_weather(lat: float, lon: float) -> tuple[dict, bool]:
    hours = list(range(48))
    # Typical UP May-June mango-season diurnal ambient profile (28 C night to 40 C afternoon)
    temps = [round(34.0 + 6.0 * math.sin((h - 9) * math.pi / 12), 2) for h in hours]
    rhs = [round(max(25.0, min(85.0, 52.0 - 18.0 * math.sin((h - 9) * math.pi / 12))), 1) for h in hours]
    return {
        "latitude": lat,
        "longitude": lon,
        "hours": hours,
        "temperature_2m": temps,
        "relative_humidity_2m": rhs,
        "source_name": "UP Seasonal Diurnal Ambient Fallback (28–40 °C)",
    }, True


def _fetch_weather(lat: float, lon: float) -> tuple[dict, bool]:
    if not GOV_WEATHER_ENABLED:
        return _diurnal_fallback_weather(lat, lon)
    qs = urllib.parse.urlencode({
        "latitude": lat,
        "longitude": lon,
        "hourly": "temperature_2m,relative_humidity_2m",
        "forecast_days": 2,
        "timezone": "Asia/Kolkata",
    })
    try:
        data = _http_json(f"{OPEN_METEO_URL}?{qs}")
        hourly = data.get("hourly") or {}
        temps = hourly.get("temperature_2m") or []
        rhs = hourly.get("relative_humidity_2m") or []
        if len(temps) < 24:
            raise ValueError("Incomplete hourly weather response")
        return {
            "latitude": lat,
            "longitude": lon,
            "hours": list(range(len(temps))),
            "temperature_2m": [float(x) for x in temps],
            "relative_humidity_2m": [float(x) for x in rhs] if len(rhs) == len(temps) else [],
            "source_name": "Open-Meteo Hourly Forecast (Asia/Kolkata)",
        }, False
    except Exception as exc:
        log.warning("Weather fetch failed for (%.3f, %.3f): %s; using diurnal fallback", lat, lon, exc)
        return _diurnal_fallback_weather(lat, lon)


def get_market_price(db, commodity: str, destination: str = "Lucknow") -> dict:
    snap = _latest_snapshot(db, "agmarknet", commodity)
    if not _is_fresh(snap):
        payload, is_fb = _fetch_agmarknet(commodity)
        snap = GovDataSnapshot(source="agmarknet", key=commodity, is_fallback=is_fb, payload=payload)
        db.add(snap)
        db.commit()
        db.refresh(snap)
    markets = snap.payload.get("markets", {})
    entry = markets.get(destination) or markets.get("Lucknow") or next(iter(markets.values()), {})
    return {
        "commodity": commodity,
        "destination": destination,
        "market": entry.get("market", destination),
        "variety": entry.get("variety", "Standard"),
        "modal_price_inr_per_quintal": float(entry.get("modal_price", 0.0)),
        "min_price_inr_per_quintal": float(entry.get("min_price", 0.0)),
        "max_price_inr_per_quintal": float(entry.get("max_price", 0.0)),
        "arrival_date": entry.get("arrival_date"),
        "source": snap.payload.get("source_name", "AGMARKNET"),
        "is_fallback": snap.is_fallback,
        "fetched_at": snap.fetched_at.isoformat() if snap.fetched_at else None,
    }


def get_weather_profile(db, facility_id: str, lat: float, lon: float) -> dict:
    snap = _latest_snapshot(db, "weather", facility_id)
    if not _is_fresh(snap):
        payload, is_fb = _fetch_weather(lat, lon)
        snap = GovDataSnapshot(source="weather", key=facility_id, is_fallback=is_fb, payload=payload)
        db.add(snap)
        db.commit()
        db.refresh(snap)
    return {
        "facility_id": facility_id,
        "hours": snap.payload.get("hours", []),
        "temperature_2m": snap.payload.get("temperature_2m", []),
        "relative_humidity_2m": snap.payload.get("relative_humidity_2m", []),
        "source": snap.payload.get("source_name", "Weather"),
        "is_fallback": snap.is_fallback,
        "fetched_at": snap.fetched_at.isoformat() if snap.fetched_at else None,
    }


def sync_gov_data(db, force: bool = True) -> dict:
    results = {"agmarknet": [], "weather": [], "nhb_context": NHB_UP_CONTEXT}
    for comm in COMMODITY_API_NAMES:
        if force or not _is_fresh(_latest_snapshot(db, "agmarknet", comm)):
            payload, is_fb = _fetch_agmarknet(comm)
            snap = GovDataSnapshot(source="agmarknet", key=comm, is_fallback=is_fb, payload=payload)
            db.add(snap)
        else:
            snap = _latest_snapshot(db, "agmarknet", comm)
        results["agmarknet"].append({
            "commodity": comm, "is_fallback": snap.is_fallback,
            "source": snap.payload.get("source_name"),
            "record_count": snap.payload.get("record_count"),
        })
    for fac in db.query(StorageFacility).all():
        if force or not _is_fresh(_latest_snapshot(db, "weather", fac.id)):
            payload, is_fb = _fetch_weather(fac.latitude, fac.longitude)
            snap = GovDataSnapshot(source="weather", key=fac.id, is_fallback=is_fb, payload=payload)
            db.add(snap)
        else:
            snap = _latest_snapshot(db, "weather", fac.id)
        results["weather"].append({
            "facility_id": fac.id, "is_fallback": snap.is_fallback,
            "source": snap.payload.get("source_name"),
            "hours_count": len(snap.payload.get("temperature_2m", [])),
        })
    db.commit()
    return results


def get_gov_status(db) -> dict:
    markets = [get_market_price(db, comm, "Lucknow") for comm in COMMODITY_API_NAMES]
    weather = []
    for fac in db.query(StorageFacility).order_by(StorageFacility.id).all():
        w = get_weather_profile(db, fac.id, fac.latitude, fac.longitude)
        temps = w["temperature_2m"]
        weather.append({
            "facility_id": fac.id, "facility_name": fac.name,
            "min_temp_c": min(temps) if temps else None,
            "max_temp_c": max(temps) if temps else None,
            "source": w["source"], "is_fallback": w["is_fallback"],
            "fetched_at": w["fetched_at"],
        })
    return {
        "data_gov_api_key_configured": bool(DATA_GOV_API_KEY),
        "weather_enabled": GOV_WEATHER_ENABLED,
        "agmarknet_lucknow": markets,
        "facility_weather": weather,
        "nhb_context": NHB_UP_CONTEXT,
    }
