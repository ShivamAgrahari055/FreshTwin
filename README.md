# FreshTwin AI — Physics-Informed Digital Twin for Agricultural Cold-Chain Intelligence

> **SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS.**
> FreshTwin AI is a software-only demonstration. All temperatures, quality estimates and
> energy figures are simulated on **illustrative, unvalidated** engineering parameters.
> Nothing here is experimentally validated, deployed in a real cold store, or food-safety advice.

FreshTwin AI demonstrates how a Chemical-Engineering-style digital twin — lumped-capacitance
heat transfer + first-order Arrhenius quality kinetics, integrated numerically with SciPy —
can estimate produce cooling trajectories, quality degradation, remaining shelf life,
anomalies, energy-optimal setpoints and dispatch priority for a (fictional) Malihabad mango
supply chain in Uttar Pradesh. Other commodities (banana, tomato, potato) are supported with
separate per-commodity parameter sets.

## Quick start (local)

Prerequisites: Python 3.11+, Node.js 18+.

### Backend (FastAPI, port 8000)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1        # Windows; on macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env               # optional; defaults work out of the box
uvicorn app.main:app --reload --port 8000
```

On first start the demo dataset is seeded automatically (3 facilities, 12 batches,
deterministic disturbance simulations). API docs: http://localhost:8000/docs

### Frontend (Next.js, port 3000)

```powershell
cd frontend
copy .env.example .env.local         # NEXT_CONFIG_API_URL=http://localhost:8000
npm install
npm run dev
```

Open http://localhost:3000

### Tests

```powershell
cd backend
python -m pytest tests -q            # 17 tests: physics sanity, CRUD, simulation, prediction, alerts, optimization constraints, dispatch, copilot, calibration, dashboard
```

## Demo workflow (5 minutes)

1. **Overview** — KPIs computed live from stored batches/simulations (no hardcoded stats).
2. **Batch Management** — create a batch (e.g. `TST-100`, mango, 500 kg), edit/delete, open its simulation history.
3. **Digital Twin** — pick a batch, drag sliders (setpoint, outside ambient, humidity, initial
   temperature, cooling coefficient, mass, severity, seed), run a simulation; then run the
   **3-scenario what-if comparison** (current / improved cooling at envelope minimum / failure).
4. **Predictions & Situation Advisor** — enter any custom storage situation (*commodity, weight, initial/storage temp, RH, destination mandi*) to get a **Safe Hold Window** & recommended removal timestamp, Biot-number validity check, ±30% rate-sensitivity range, and live/cached **₹ Value at Risk**.
5. **Anomaly Monitoring** — alerts with observed vs expected ranges; acknowledge them.
6. **Energy Optimization** — constrained SciPy optimum inside the commodity envelope only.
7. **Smart Dispatch** — transparent priority order + illustrative UP map (no live traffic/GPS).
8. **AI Copilot** — ask in Hindi or English: *"Is MAL-002 at risk?"*, *"MAL-001 की गुणवत्ता क्यों घट रही है?"*, *"Which batch should be dispatched first?"* Answers are grounded in retrieved backend data; works with no LLM key (rule-based mode). Optionally set `LLM_API_KEY` server-side for LLM phrasing over the same data.
9. **Settings** — parameter table, calibration estimator (`k_ref` back-calculation; never auto-overwrites stored params), demo reset.

## Architecture

```mermaid
flowchart TD
    %% Users / external
    User((Operator / User)):::user

    %% Frontend
    subgraph FE["Frontend — Next.js 15 App Router (port 3000)"]
        direction TB
        Nav["Navigation: Overview · Batches · Digital Twin · Predictions ·\nAnomaly Monitoring · Energy · Smart Dispatch · AI Copilot · Settings"]
        Pages[Pages: Overview · Batches · Twin · Predictions · Alerts · Energy · Dispatch · Copilot · Settings]
        UI["UI Components: SimChart (Recharts) · MapView (Leaflet) · Forms"]
        UX["Tailwind CSS v4 · Lucide icons · Premium industrial theme"]
        Nav --> Pages --> UI --> UX
    end

    %% API boundary
    API[FastAPI — /api/* REST]:::backend

    %% Backend services
    subgraph BE["Backend — FastAPI (port 8000)"]
        direction TB
        Routes["API Routes\n- /api/batches · /api/simulation · /api/predictions\n- /api/alerts · /api/optimization · /api/dispatch\n- /api/copilot · /api/dashboard · /api/commodities\n- /api/admin/reset-demo"]
        Auth["Auth guard (optional API_TOKEN)"]
        CORS["CORS middleware"]
        Services["Services\n- seed · anomalies · predictions\n- optimization · dispatch · copilot · serializers"]
        Physics["Physics Engine\n- SciPy solve_ivp (lumped heat transfer)\n- Arrhenius quality kinetics\n- Energy model (COP=2.5)\n- scikit-learn Isolation Forest (outlier flag)"]
        Models["SQLAlchemy Models\n- AgriculturalBatch · StorageFacility · CommodityParameter\n- SimulationRun · SimulatedSensorReading · PredictionResult\n- AnomalyAlert · OptimizationRun · DispatchPlan"]
        Routes --> Auth --> CORS --> Services --> Physics --> Models
    end

    %% Database
    subgraph DBLayer["Data Layer"]
        direction TB
        SQLite[(SQLite — default/demo)]:::db
        PG[(PostgreSQL — migration path)]:::db
    end

    %% External (LLM optional)
    LLM["Optional LLM provider\n(OpenAI-compatible via LLM_API_KEY;\nworks without a key — rule-based mode)"]:::external

    %% Flows
    User -->|Browser / UI| FE
    FE -->|Fetch JSON| API
    API -->|Routes| Routes
    API -->|Services| Services
    Services -->|Physics calcs| Physics
    Services -->|Read/Write| Models
    Models -->|Persist| SQLite
    Services -.->|Optional: grounded answers| LLM

    %% Styling
    classDef user fill:#e8f5e9,stroke:#2e7d32,stroke-width:2px
    classDef backend fill:#e3f2fd,stroke:#1565c0,stroke-width:2px
    classDef db fill:#fff3e0,stroke:#ef6c00,stroke-width:2px
    classDef external fill:#f3e5f5,stroke:#7b1fa2,stroke-width:2px
```

**Architecture summary:**

| Layer | Technology | Role |
|---|---|---|
| **Frontend** | Next.js 15, React 19, TypeScript, Tailwind CSS v4, Three.js, Recharts, React Leaflet | 10-page industrial dashboard + 3D twin; all API calls via `NEXT_CONFIG_API_URL`; no secrets in browser code |
| **Backend** | FastAPI, Pydantic v2, SQLAlchemy 2 | REST API, validation, CORS, optional token auth, lifespan seeding |
| **Physics engine** | SciPy `solve_ivp` (RK45), NumPy | Lumped-capacitance heat transfer + first-order Arrhenius quality degradation + energy model |
| **ML (optional)** | scikit-learn Isolation Forest | Synthetic-data outlier flag only — labelled as demonstration-only, never accuracy-claimed |
| **Data** | SQLite (demo) / PostgreSQL (production) | Every batch, simulation run, reading, alert, prediction, optimization, dispatch plan persisted |
| **AI copilot** | Rule-based (default) / optional server-side LLM | Grounded Hindi/English assistant — answers only from retrieved backend data; `data_used` exposed |

**Data flow:** User → Frontend UI → `fetch` JSON → FastAPI routes → services → physics engine → SQLAlchemy models → database. Predictions/optimization/dispatch results are written back to the DB so dashboards and the copilot always read real stored records.


## Scientific Principles & How It Works (details in `engineering/`)

FreshTwin AI is grounded in **Chemical Engineering transport phenomena and reaction kinetics**, coupled with **public Indian government & open meteorological data**:

1. **Lumped-Capacitance Heat Transfer & Biot Number Check (`physics.py`, `calibration.py`):**
   - Governing ODE: `m · Cp · dTp/dt = h · A · (Ta − Tp)` with `A ∝ m^(2/3)`, integrated with SciPy `solve_ivp` (RK45).
   - Ambient air `Ta` = setpoint + diurnal/noise term + disturbance window (35–65% of run for `spike`, `failure`, `humidity`). Outside ambient `T_out(t)` can follow a live/cached **Open-Meteo** hourly UP weather curve.
   - **Biot Number Check:** `Bi = h · Lc / k_thermal` (`Lc ≈ 0.04 m`, `k_thermal ≈ 0.55 W/m·K`) is evaluated automatically to report whether uniform internal fruit temperature holds (`Bi < 0.1`) or core-to-surface gradients exist.
2. **First-Order Arrhenius Quality Kinetics & Literature Calibration:**
   - Rate law: `k(T) = k_ref · exp[Ea/R · (1/T_ref − 1/T)]` (T in Kelvin, `T_ref = 12 °C`), integrated to cumulative dose `D = ∫ k dt` and quality `Q = Q0 · exp(−D)`.
   - Chilling-injury penalty applies below `chilling_threshold_c`; humidity outside the commodity band scales rate linearly.
   - **Literature Curve-Fitting (`scipy.optimize.least_squares`):** `(k_ref, Ea)` can be fitted against published **ICAR-CISH Lucknow / NHB / ICAR-CPRI** temperature-vs-shelf-life benchmarks (e.g., Dasheri mango: 14–21 days at 12–13 °C vs. 4–8 days ambient) with reported MAE/RMSE in days.
3. **Refrigeration Energy Balance (Illustrative):**
   - `P = [UA · max(T_out(t) − T_air, 0) + max(h · A · (T_p − T_air), 0)] / (1000 · COP) + base_load`, distinguishing thermal extraction from electrical kWh (`COP = 2.5`).
4. **Predictions, Situation Advisor & Isolation Forest:**
   - Isothermal extrapolation to quality threshold `50` (`RSL = ln(Q/50)/k_now`), reported with a ±30% rate-sensitivity range (explicitly *not* a confidence interval). `IsolationForest` (when ≥20 readings) is a demonstration-only synthetic outlier flag.
5. **Constrained Optimization & Smart Dispatch:**
   - SciPy `minimize_scalar` (bounded) optimizes setpoint inside the commodity envelope `[min, max] °C` with a quality floor.
   - Dispatch uses a transparent 40/30/20/10 weighted score (RSL urgency / quality risk / deadline urgency / weight) + haversine distance at 38 km/h.
6. **Public Government & Open Data Integration (`gov_data.py`):**
   - **AGMARKNET (`data.gov.in` OGD API):** Fetches UP mandi prices (₹/quintal) to compute **Batch Market Value (₹)** and **Value at Risk (₹)**, with a documented UP reference fallback when `DATA_GOV_API_KEY` is unset.
   - **ICAR-CISH / NHB / NCCD:** Storage envelopes and UP cold-storage capacity context (~2,450+ units, ~15.09M MT).
   - **Open-Meteo:** Hourly ambient temperature & humidity for UP facility coordinates.

**Limitations:** lumped temperature (no resolved pallet PDE), literature-anchored/illustrative kinetics (not project-conducted lab trials), first-order kinetics only, no moisture/mass-loss or microbial model, no real physical sensors, traffic, or GPS.

## Deployment & Database (Live Architecture)

FreshTwin AI is deployed with a decoupled cloud architecture:
- **Database (PostgreSQL on Render / SQLite locally):** Defaults to SQLite (`sqlite:///./freshtwin.db`) locally. In production, PostgreSQL is connected via `DATABASE_URL=postgresql+psycopg://...` (`psycopg[binary]`).
- **Backend (Render):** Deployed from `backend/Dockerfile` (`Root Directory: backend`) with `CORS_ORIGINS` set to the Vercel frontend URL, `SEED_DEMO=true`, `ENABLE_DEMO_RESET=false`, `DATABASE_URL` (Render PostgreSQL), and `DATA_GOV_API_KEY`.
- **Frontend (Vercel):** Deployed from `frontend/` with `NEXT_CONFIG_API_URL` pointing to the Render backend URL (exposed safely to client components via `next.config.ts`).

## Configuration

See `backend/.env.example` and `frontend/.env.example`. The core simulation/prediction stack works
with **no LLM key**; `requirements-llm.txt` is optional.
