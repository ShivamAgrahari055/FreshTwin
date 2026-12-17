import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
os.environ.setdefault("DATABASE_URL", "sqlite:///./test_freshtwin.db")
os.environ.setdefault("SEED_DEMO", "false")
os.environ.setdefault("ENABLE_DEMO_RESET", "true")

import pytest
from fastapi.testclient import TestClient
from app.database.session import Base, engine, SessionLocal
from app.main import app
from app.services.seed import seed_all


@pytest.fixture(scope="session", autouse=True)
def _tables():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_all(db)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    return TestClient(app)


BATCH = {
    "id": "TST-001", "commodity": "mango", "variety": "Dasheri", "origin": "Malihabad, UP",
    "weight_kg": 500, "harvest_date": "2026-12-10", "initial_temperature_c": 30,
    "storage_temperature_c": 12, "relative_humidity": 90, "storage_duration_hours": 96,
    "initial_quality": 98, "facility_id": "FAC-MAL-01", "status": "stored",
    "delivery_deadline": "2026-12-20T00:00:00+00:00", "destination": "Lucknow",
}
