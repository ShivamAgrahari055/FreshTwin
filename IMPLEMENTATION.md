# FreshTwin AI implementation checklist

- [x] Inspect repository (partial backend existed: models, physics, schemas — preserved and completed).
- [x] Day 1: database, validation, CRUD, virtual readings, heat transfer.
- [x] Day 2: quality kinetics, scenario comparison, engineering documentation.
- [x] Day 3: predictions, anomalies, constrained optimization, dispatch.
- [x] Day 4: responsive frontend (9 pages) connected to REST API.
- [x] Day 5: deterministic bilingual assistant, optional LLM workflow, deployment files and tests.
- [x] Backend tests executed: 17 passed (physics sanity, CRUD/validation, simulation, what-if compare,
      predictions, alerts+ack, optimization envelope constraint, dispatch ordering, grounded copilot EN/HI,
      calibration, dashboard) — `backend/tests`.
- [x] Backend live E2E smoke via uvicorn on :8000: health, seeded dashboard (12 batches/3 facilities),
      create batch → spike sim (73 readings, 6 alerts) → compare → predict → ack → optimize → dispatch →
      copilot EN+HI → delete. Lifespan seeding bug found and fixed (`app` shadowing in main.py).
- [x] Frontend dependencies installed (`npm install`, 94 packages; required removing the dead
      proxy from the user `~/.npmrc` — root cause of ETIMEDOUTs; official registry then reachable).
- [x] Frontend `npm run build` passes (Next.js 15.5, all 9 routes; one TS error in dashboard fixed).
- [x] Frontend `npm run dev` smoke: all 9 pages return 200; backend :8000 healthy; full-stack flow verified.
- [ ] Verify deployed frontend/backend URLs and persistent storage (Render/Vercel env per README).
