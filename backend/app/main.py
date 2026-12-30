import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.core.config import CORS_ORIGINS, API_TOKEN, SEED_DEMO
from app.database.session import Base, engine, SessionLocal
from app.api.routes import router
from app.services.seed import seed_all
from app.models.entities import AgriculturalBatch  # noqa: F401 - register models

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("freshtwin")


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    if SEED_DEMO:
        with SessionLocal() as db:
            if db.query(AgriculturalBatch).count() == 0:
                log.info("Seeding demonstration data (synthetic)...")
                seed_all(db)
    yield


app = FastAPI(title="FreshTwin AI", version="1.0.0", lifespan=lifespan,
              description="Physics-informed digital twin for agricultural cold-chain intelligence. SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS.")
app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    allow_private_network=True,
)
app.include_router(router)


@app.middleware("http")
async def token_guard(request: Request, call_next):
    if API_TOKEN and request.url.path.startswith("/api") and request.url.path != "/api/health":
        provided = request.headers.get("x-api-token") or request.headers.get("authorization", "").removeprefix("Bearer ").strip()
        if provided != API_TOKEN:
            return JSONResponse({"detail": "Unauthorized: missing or invalid API token"}, status_code=401)
    return await call_next(request)


@app.exception_handler(ValueError)
async def value_error_handler(_req, exc):
    return JSONResponse({"detail": str(exc)}, status_code=422)


@app.get("/")
def root():
    return {"service": "freshtwin-ai", "docs": "/docs", "health": "/api/health"}
