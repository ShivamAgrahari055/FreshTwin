"""Server-only configuration; never send credentials to the browser."""
import os
from dotenv import load_dotenv

load_dotenv()
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./freshtwin.db")
CORS_ORIGINS = [s.strip().rstrip("/") for s in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000").split(",") if s.strip()]
API_TOKEN = os.getenv("API_TOKEN", "")
SEED_DEMO = os.getenv("SEED_DEMO", "true").lower() == "true"
ENABLE_DEMO_RESET = os.getenv("ENABLE_DEMO_RESET", "false").lower() == "true"
DATA_GOV_API_KEY = os.getenv("DATA_GOV_API_KEY", "")
GOV_WEATHER_ENABLED = os.getenv("GOV_WEATHER_ENABLED", "true").lower() == "true"
GOV_CACHE_TTL_HOURS = float(os.getenv("GOV_CACHE_TTL_HOURS", "6"))