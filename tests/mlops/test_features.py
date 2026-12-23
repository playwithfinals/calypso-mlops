import numpy as np

from mlops.faults import inject
from mlops.features import FEATURE_NAMES, extract_features


def feats(f):
    return extract_features(f["pressure_dbar"], f["temperature_c"], f["salinity_psu"], f["lat"], f["lon"])


def test_all_features_present_and_finite(floats):
    for f in floats:
        vals = feats(f)
        assert list(vals) == FEATURE_NAMES
        assert all(np.isfinite(v) for v in vals.values())


def test_real_profiles_have_ordered_pressure(floats):
    assert all(feats(f)["pressure_violations"] == 0 for f in floats)


def test_spike_raises_spike_feature():
    p = np.linspace(5, 1900, 300)
    t = 20 - 0.01 * p
    s = np.full(300, 35.0) + 0.0001 * p
    clean = extract_features(p, t, s, 0.0, 0.0)
    s2 = s.copy()
    s2[150] += 1.0
    bad = extract_features(p, t, s2, 0.0, 0.0)
    assert bad["spike_salinity"] > 0.9 > clean["spike_salinity"] + 0.5


def test_pressure_swap_is_counted():
    p = np.linspace(5, 1900, 100)
    t = np.linspace(20, 2, 100)
    s = np.full(100, 35.0)
    p[10], p[11] = p[11], p[10]
    assert extract_features(p, t, s, 0.0, 0.0)["pressure_violations"] == 1


def test_density_inversion_is_found():
    p = np.linspace(5, 1900, 100)
    t = np.full(100, 10.0)
    s = np.full(100, 35.0)
    t[50:] = 25.0  # warm water under cold water is lighter: statically unstable
    out = extract_features(p, t, s, 0.0, 0.0)
    assert out["density_inversions"] >= 1 and out["density_inversion_max"] > 0.03


def test_stuck_run_is_measured():
    p = np.linspace(5, 1900, 100)
    t = np.linspace(20, 2, 100)
    s = np.linspace(34, 35, 100)
    s[20:60] = s[20]
    assert extract_features(p, t, s, 0.0, 0.0)["stuck_salinity_frac"] >= 0.4


def test_every_fault_changes_the_profile(floats):
    f = floats[0]
    p, t, s = (np.array(f[k]) for k in ("pressure_dbar", "temperature_c", "salinity_psu"))
    from mlops.faults import FAULT_KINDS
    for kind in FAULT_KINDS:
        p2, t2, s2 = inject(kind, p, t, s, np.random.default_rng(1))
        assert not (np.array_equal(p, p2) and np.array_equal(t, t2) and np.array_equal(s, s2)), kind
