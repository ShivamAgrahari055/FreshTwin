# API reference (base: backend origin, e.g. http://localhost:8000)

Interactive OpenAPI/Swagger UI: `GET /docs`. All errors use FastAPI conventions
(`{"detail": ...}`) with 404/409/422 as appropriate. If `API_TOKEN` is set, send
`X-API-Token: <token>` (health exempt).

| Method & path | Purpose |
|---|---|
| GET `/api/health` | Liveness + synthetic-data disclaimer |
| GET `/api/dashboard/summary` | KPIs, commodity/status distribution, quality trends, recent alerts & simulations (all from DB) |
| GET `/api/batches?commodity=&status=&facility_id=&search=` | List/filter batches |
| POST `/api/batches` (201) | Create batch (409 on duplicate ID) |
| GET/PUT/DELETE `/api/batches/{id}` | Read / update / delete (204) |
| GET `/api/batches/{id}/simulations` | Simulation history (summaries) |
| POST `/api/simulation/run` | Run + persist twin simulation (returns readings, summary, alerts) |
| POST `/api/simulation/generate` | Alias of run |
| POST `/api/simulation/compare` | In-memory what-if: current vs improved (envelope min) vs failure |
| GET `/api/simulation/{id}` | Stored run with readings & alerts |
| POST `/api/predictions/run` `{batch_id}` | Compute + store physics-based RSL prediction |
| GET `/api/predictions/{batch_id}` | Latest stored prediction (or computed on demand) |
| GET `/api/alerts?batch_id=&severity=&acknowledged=&limit=` | Alert list |
| POST `/api/alerts/{id}/acknowledge` | Acknowledge alert |
| POST `/api/optimization/run` `{batch_id, duration_hours, tariff_inr_per_kwh, quality_weight, minimum_quality}` | Constrained setpoint optimization |
| GET `/api/optimization/{run_id}` or `?batch_id=` | Stored optimization result |
| POST `/api/dispatch/optimize` | Compute + store dispatch priority plan |
| GET `/api/dispatch/latest` | Latest plan (computes if none) |
| POST `/api/copilot/chat` `{message, language: hi\|en, batch_id?}` | Grounded Hindi/English assistant |
| GET `/api/commodities` | Per-commodity parameter sets |
| POST `/api/commodities/{commodity}/calibrate` | Back-calculate k_ref from reference quality observations (estimate only) |
| GET `/api/facilities` | Seeded facilities with coordinates |
| POST `/api/admin/reset-demo` | Reseed demo data (requires `ENABLE_DEMO_RESET=true`, else 403) |

Simulation request fields: `batch_id, scenario (normal|spike|failure|humidity), duration_hours,
interval_minutes, temperature_c?, outside_temperature_c, humidity?, initial_temperature_c?,
cooling_coefficient, mass_kg?, severity, seed, purpose (operational|what_if)`.
Max 2,000 intervals per run (422 otherwise).
