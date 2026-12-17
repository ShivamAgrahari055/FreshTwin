# Assumptions, limitations & honest-labelling register

| Area | Assumption / limitation | How the UI communicates it |
|---|---|---|
| Data provenance | 100% simulated; no physical sensors, IoT, GPS or traffic | Persistent amber banner: "SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS" |
| Batch heat transfer | Lumped uniform temperature; A ∝ m^(2/3); constant Cp, h | Twin Lab shows controls + assumptions note; equations in `equations.md` |
| Kinetics | First-order Arrhenius; per-commodity Ea/k_ref are illustrative guesses | `parameter_status = illustrative_not_experimentally_validated` shown on outputs & Settings table |
| Humidity effect | Linear sensitivity factors (0.015/deficit %, 0.01/excess %) | Documented here and in code; not presented as validated |
| Chilling injury | Additive illustrative term below threshold | Reported separately as `chilling_exposure_hours` |
| Energy | UA, COP, base-load coefficients are illustrative; tariff is user-supplied | Energy page shows assumptions; values labelled estimates |
| Prediction uncertainty | ±30% rate sensitivity band | Explicitly "NOT a statistical confidence interval" in API + UI |
| ML (Isolation Forest) | Outlier flag over synthetic readings only; no accuracy claim | Labelled "Demonstration-only synthetic check — not an accuracy-validated model" |
| Optimization | Setpoint bounded to commodity envelope; quality floor constraint | UI shows envelope, feasibility flag, trade-off numbers |
| Dispatch | Sample UP coordinates; haversine distance; assumed 38 km/h; no traffic | Map/card disclaimers; score breakdown shown per batch |
| Copilot | Rule-based grounding by default; optional LLM only over retrieved JSON | Mode label on every answer; "Data used" panel shows retrieved records |
| Calibration | Back-calculated k_ref returned for review only | Never auto-overwrites stored parameters |
| Envelopes | Storage ranges are scenario assumptions for mature produce; cultivar/ripeness/duration matter | Stated in Settings + seed code comments |
| Deployment | SQLite demo DB; PostgreSQL migration path via DATABASE_URL | README deployment section |

Known model gaps (future work): pallet-scale conduction (PDE), respiration heat, moisture/mass
loss and texture kinetics, microbial growth models, cultivar-specific calibration against measured
reference data, freeze risk, multi-zone facilities.
