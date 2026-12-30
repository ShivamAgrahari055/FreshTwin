import pytest
from app.simulation.parameters import parameters
from app.simulation.physics import simulate, degradation_rate


@pytest.fixture(scope="module")
def p():
    return parameters()["mango"]


def run(p, **kw):
    base = dict(p=p, mass_kg=850, initial_temperature_c=31, initial_quality=98,
                setpoint_c=12, duration_hours=48, interval_minutes=60)
    base.update(kw)
    return simulate(**base)


def test_cooling_moves_toward_ambient(p):
    out = run(p)
    assert 10 < out["summary"]["final_temperature_c"] < 14
    assert out["summary"]["final_temperature_c"] < 31


def test_warmer_degrades_faster(p):
    cold = run(p, setpoint_c=12)["summary"]["final_quality"]
    warm = run(p, setpoint_c=25)["summary"]["final_quality"]
    assert warm < cold


def test_arrhenius_monotonic_in_temperature(p):
    import numpy as np
    rates = degradation_rate(np.array([5.0, 12.0, 20.0, 30.0]), p)
    assert rates[0] < rates[1] < rates[2] < rates[3]


def test_failure_worse_than_normal(p):
    normal = run(p, scenario="normal")["summary"]["final_quality"]
    failure = run(p, scenario="failure", severity=0.9)["summary"]["final_quality"]
    assert failure < normal


def test_reproducible_seed(p):
    a = run(p, seed=7)["readings"]
    b = run(p, seed=7)["readings"]
    assert a[10]["ambient_temperature_c"] == b[10]["ambient_temperature_c"]


def test_invalid_inputs_rejected(p):
    with pytest.raises(ValueError):
        run(p, mass_kg=0)
    with pytest.raises(ValueError):
        run(p, initial_quality=150)
    with pytest.raises(ValueError):
        run(p, scenario="bogus")


def test_no_nan_readings(p):
    out = run(p, scenario="spike")
    for r in out["readings"]:
        assert all(r[k] == r[k] for k in r)  # not NaN
        assert -273.15 < r["product_temperature_c"] < 100


def test_outside_temperature_profile(p):
    cool = run(p, outside_temperature_profile=[25.0] * 24)["summary"]["energy_kwh"]
    hot = run(p, outside_temperature_profile=[44.0] * 24)["summary"]["energy_kwh"]
    assert hot > cool


def test_literature_fit_and_biot(p):
    from app.simulation.calibration import fit_arrhenius_to_literature, biot_number_check
    fit = fit_arrhenius_to_literature("mango", p)
    assert fit["fitted_k_ref_per_hour"] > 0
    assert fit["mae_days"] < 5.0
    bi_low = biot_number_check(1.0)
    assert bi_low["lumped_capacitance_strictly_valid"] is True
    bi_high = biot_number_check(12.0)
    assert bi_high["lumped_capacitance_strictly_valid"] is False
