from tests.conftest import BATCH


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"
    assert "SIMULATED" in r.json()["disclaimer"]


def test_batch_crud(client):
    r = client.post("/api/batches", json=BATCH)
    assert r.status_code == 201, r.text
    assert r.json()["id"] == "TST-001"
    # duplicate -> 409
    assert client.post("/api/batches", json=BATCH).status_code == 409
    # get / filter / search
    assert client.get("/api/batches/TST-001").status_code == 200
    assert any(b["id"] == "TST-001" for b in client.get("/api/batches", params={"search": "TST"}).json())
    assert any(b["id"] == "TST-001" for b in client.get("/api/batches", params={"commodity": "mango"}).json())
    # update
    upd = {**BATCH, "storage_temperature_c": 11.0}
    assert client.put("/api/batches/TST-001", json=upd).json()["storage_temperature_c"] == 11.0
    # validation: negative weight
    bad = {**BATCH, "id": "TST-002", "weight_kg": -5}
    assert client.post("/api/batches", json=bad).status_code == 422
    # unknown facility
    bad2 = {**BATCH, "id": "TST-003", "facility_id": "NOPE"}
    assert client.post("/api/batches", json=bad2).status_code == 422
    # delete
    assert client.delete("/api/batches/TST-001").status_code == 204
    assert client.get("/api/batches/TST-001").status_code == 404


def test_simulation_and_compare(client):
    r = client.post("/api/simulation/run", json={"batch_id": "MAL-001", "scenario": "normal",
                                                  "duration_hours": 48, "interval_minutes": 60, "seed": 5})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["summary"]["final_quality"] < 98
    assert len(body["readings"]) >= 40
    sid = body["id"]
    assert client.get(f"/api/simulation/{sid}").status_code == 200
    cmp = client.post("/api/simulation/compare", json={"batch_id": "MAL-001", "duration_hours": 48,
                                                       "interval_minutes": 60})
    assert cmp.status_code == 200, cmp.text
    names = [s["name"] for s in cmp.json()["scenarios"]]
    assert names == ["current", "improved_cooling", "fluctuation_failure"]
    assert client.post("/api/simulation/run", json={"batch_id": "NOPE-999"}).status_code == 404


def test_predictions(client):
    r = client.post("/api/predictions/run", json={"batch_id": "MAL-002"})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["risk_level"] in ("low", "medium", "high")
    assert j["remaining_shelf_life_hours"] >= 0
    assert j["remaining_shelf_life_range_hours"][0] <= j["remaining_shelf_life_hours"]
    assert client.get("/api/predictions/MAL-002").status_code == 200


def test_alerts_and_ack(client):
    alerts = client.get("/api/alerts", params={"batch_id": "MAL-002"}).json()
    assert isinstance(alerts, list)
    if alerts:
        a = alerts[0]
        assert {"severity", "parameter", "observed_value", "expected_range", "explanation", "suggested_action"} <= set(a)
        r = client.post(f"/api/alerts/{a['id']}/acknowledge")
        assert r.status_code == 200 and r.json()["acknowledged"] is True


def test_optimization_respects_envelope(client):
    r = client.post("/api/optimization/run", json={"batch_id": "MAL-001", "duration_hours": 48})
    assert r.status_code == 200, r.text
    j = r.json()
    lo, hi = j["constraints"]["setpoint_range_c"]
    assert lo <= j["recommended"]["setpoint_c"] <= hi
    if j["feasible"]:
        assert j["recommended"]["final_quality"] >= j["constraints"]["minimum_final_quality"]


def test_dispatch(client):
    r = client.post("/api/dispatch/optimize")
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["order"] and len(j["order"]) == len(j["items"])
    scores = [i["priority_score"] for i in j["items"]]
    assert scores == sorted(scores, reverse=True)
    assert all(i["distance_km"] >= 0 for i in j["items"])


def test_copilot_grounded(client):
    r = client.post("/api/copilot/chat", json={"message": "Is batch MAL-002 at risk?", "language": "en"})
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["batch_id"] == "MAL-002" and j["mode"] == "rule_based"
    assert "MAL-002" in j["answer"]
    r2 = client.post("/api/copilot/chat", json={"message": "MAL-001 की गुणवत्ता क्यों घट रही है?", "language": "hi"})
    assert r2.status_code == 200 and r2.json()["batch_id"] == "MAL-001"


def test_dashboard(client):
    r = client.get("/api/dashboard/summary")
    assert r.status_code == 200, r.text
    j = r.json()
    assert j["total_batches"] >= 10 and j["total_weight_kg"] > 0
    assert j["by_commodity"]["mango"] >= 3


def test_calibration(client):
    r = client.post("/api/commodities/mango/calibrate", json={
        "temperature_c": 12, "elapsed_hours": 48, "initial_quality": 100,
        "final_quality": 90, "source": "Laboratory reference batch, 2026-01-01 (demo)"})
    assert r.status_code == 200, r.text
    assert r.json()["estimated_k_ref_per_hour"] > 0
