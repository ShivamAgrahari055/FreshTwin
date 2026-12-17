# Architecture

## Overview

```
Browser (Next.js) ──REST/JSON──▶ FastAPI ──▶ SQLAlchemy ──▶ SQLite (demo) / PostgreSQL
                                      │
                                      ├─ simulation/physics.py  (SciPy solve_ivp + cumulative trapezoid)
                                      ├─ services/predictions.py (physics extrapolation + Isolation Forest flag)
                                      ├─ services/optimization.py (SciPy minimize_scalar, bounded)
                                      ├─ services/dispatch.py     (transparent weighted score + haversine)
                                      ├─ services/anomalies.py    (threshold episodes over readings)
                                      └─ services/copilot.py      (grounded rule-based; optional LLM via httpx/urllib)
```

## Key design decisions

1. **Physics first, ML second.** Shelf-life and quality come from the Arrhenius model; ML is only an outlier flag on synthetic data, honestly labelled. The system works end-to-end with no training data and no LLM key.
2. **Persistence of every run.** Each simulation stores its config, summary, full readings and derived alerts, so dashboard/prediction/copilot always read real stored records.
3. **Reproducibility.** All randomness flows from an explicit `seed` (NumPy `default_rng`), stored on the run. Same inputs + seed ⇒ identical readings.
4. **Constraints as safety.** The optimizer's search space is the commodity envelope; recommendations can never leave it.
5. **Grounded copilot.** The assistant assembles a JSON evidence pack (batch row, latest sim, prediction, alerts) and answers from it; the UI exposes the exact `data_used`.
6. **Demo-data hygiene.** Seed data is created only when the batches table is empty; `POST /api/admin/reset-demo` (guarded by `ENABLE_DEMO_RESET`) rebuilds it deterministically.
7. **Auth (demo-grade).** Optional `API_TOKEN` header guard on all `/api/*` except health; CORS restricted to configured origins. Secrets live only in backend env.

## Data model

`CommodityParameter` (PK commodity, JSON params) · `StorageFacility` · `AgriculturalBatch`
(PK human ID e.g. MAL-001, FK facility/commodity) · `SimulationRun` (config+summary JSON) →
`SimulatedSensorReading` (unique run+elapsed) · `AnomalyAlert` (FK run) · `PredictionResult`,
`OptimizationRun`, `DispatchPlan` (result JSON + timestamps). Cascading deletes from batch.

## Frontend

App Router pages mirror the API modules. The API base comes from `NEXT_PUBLIC_API_URL`.
Leaflet map is loaded client-only (`next/dynamic`, `ssr:false`) using circle markers/polylines
to avoid marker-icon asset issues. Charts use Recharts with unit-labelled axes.
