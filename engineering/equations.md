# FreshTwin AI — Governing equations & assumptions

> SIMULATED DATA — NOT CONNECTED TO PHYSICAL SENSORS. All parameters are illustrative assumptions,
> not experimentally validated constants. This document states them explicitly so the model can be
> audited and recalibrated.

## 1. Lumped-capacitance heat transfer

```
m · Cp · dTp/dt = h · A · (Ta − Tp)
```

| Symbol | Meaning | Units / handling |
|---|---|---|
| m | batch produce mass | kg (user input) |
| Cp | specific heat capacity | J/kg·K, per-commodity illustrative value |
| Tp | (lumped, uniform) product temperature | °C internally, integrated in hours |
| Ta | surrounding air temperature | °C; setpoint + 0.3·sin(πt/3) + N(0, 0.12) seeded noise |
| h | effective convective coefficient | W/m²K, user-adjustable (default 12) |
| A | effective exposed area | A = a₀·m^(2/3), a₀ = 0.65 m²/kg^(2/3) |

Integration: SciPy `solve_ivp` (RK45, rtol 1e-6), max step ≤ min(sampling interval, 0.25 h).

**Disturbance scenarios** (applied in the 35–65% window of the run, scaled by severity s∈[0,1]):
- `spike`: Ta += 14·s °C
- `failure`: Ta → Ta + (T_outside − setpoint)·s
- `humidity`: RH −= 35·s % (clipped 0–100)

**Assumptions/limits:** uniform produce temperature (no conduction gradients inside fruit/pallets),
constant Cp and h, no respiration heat, no solar gain, no door-opening events, no phase change.
Valid only as an *effective aggregate* description of a batch.

## 2. Quality degradation kinetics (Arrhenius, first-order)

```
k(T) = k_ref · exp[ Ea/R · (1/T_ref − 1/T) ]        (algebraically = A0·exp(−Ea/RT), T in Kelvin)
D(t) = ∫ k(Tp(t)) dt
Q(t) = Q0 · exp(−D(t))
```

- R = 8.314462618 J/mol·K; T_ref = 12 °C (285.15 K).
- Per-commodity illustrative Ea and k_ref: see `backend/app/simulation/parameters.py`
  (mango Ea 45 kJ/mol, k_ref 0.0018/h; banana 42, 0.0025; tomato 38, 0.0030; potato 35, 0.0007).
  **These are order-of-magnitude demonstration values, not literature-validated constants.**
- Humidity sensitivity (illustrative): if RH below the commodity minimum, rate ×(1+0.015·deficit);
  above the maximum, ×(1+0.01·excess).
- Chilling injury (separate additive term): `+0.0005·max(T_chill − Tp, 0)` /h below each
  commodity's chilling threshold.
- Quality threshold for shelf-life purposes: Q = 50 (configurable per commodity).

Distinguishing estimates from measurement: Q(t) is a *model estimate*. The system never claims
measured spoilage; the UI labels every output synthetic.

## 3. Remaining shelf life (prediction)

Isothermal extrapolation at the latest simulated rate `k_now`:
`RSL = ln(Q_now/50)/k_now` hours, reported with a ±30% rate-sensitivity band
(RSL at 1.3·k and 0.7·k). This is a sensitivity range, **not** a statistical confidence interval.

## 4. Energy estimate (explicit assumptions)

```
P = [ UA·max(T_out − Ta, 0)  +  max(h·A·(Tp − Ta), 0) ] / (1000·COP)  +  base
UA = 0.035 W/K per kg, COP = 2.5, base = 0.12 W/kg   (all illustrative)
```

Cumulative energy = ∫P dt (trapezoid). In the `failure` scenario the cooling power in the
disturbance window is scaled by (1−severity) to represent lost cooling.

## 5. Optimization objective

Minimise `w_q·(100−Q_final)/100 + (1−w_q)·E/E_max` over setpoint ∈ commodity envelope,
via SciPy `minimize_scalar` (bounded), subject to Q_final ≥ minimum quality when feasible.
Setpoints outside the envelope are never considered.

## 6. Thermal exposure & chilling

`exposure = ∫ max(Tp − T_ref, 0) dt` (°C·h); `chilling_hours = Σ Δt·[Tp < T_chill]`.

## 7. Calibration (Settings page)

From a reference observation (Q0→Q1 over Δt at temperature T):
`k_obs = −ln(Q1/Q0)/Δt`, then `k_ref = k_obs · exp[−Ea/R·(1/T_ref − 1/T)]`.
Estimates are returned for review; stored parameters are not auto-overwritten.
