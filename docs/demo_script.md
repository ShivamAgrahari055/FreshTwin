# 3-minute demo script

Precondition: backend + frontend running, demo seeded (default). Banner "SIMULATED DATA" visible.

1. **Overview (20s):** "Every number here is computed from stored batches and simulation runs —
   12 batches, 3 facilities, high-risk count from the physics model."
2. **Digital Twin — failure story (60s):** Open Twin Lab → batch MAL-004 (mango, failure-seeded) →
   Run with scenario *Cooling failure*, severity 0.9. Point at product temperature rising toward
   outside ambient and quality falling faster. Then **Compare 3 scenarios**: improved cooling
   (envelope minimum) preserves quality; failure loses the most — with ±30% sensitivity ranges.
3. **Predictions (30s):** MAL-002 → risk level + RSL range + named factors (temperature-driven).
   Stress honesty: "ranges are rate-sensitivity bands, parameters are illustrative."
4. **Anomaly Monitoring (20s):** acknowledged a spike alert live; show observed vs expected.
5. **Energy Optimization (30s):** MAL-001 → recommended setpoint stays inside mango envelope,
   cost/energy change with quality trade-off. "It can never recommend unsafe temperatures."
6. **Smart Dispatch (20s):** priority order + UP map; per-batch score breakdown panel.
7. **Hindi Copilot (30s):** ask "MAL-002 जोखिम में है क्या?" / "Which batch should be dispatched first?"
   Open "Data used" to show grounding. Note: works with no API key.
8. **Close:** create a new batch in Batch Management to prove it's a working app, not slides;
   mention calibration estimator in Settings as the path to real validation.

Recording tips: seed is fixed (seed 42 defaults) so runs are repeatable; reset demo from
Settings before recording if judges experimented with data.
