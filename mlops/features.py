"""Physics-based features of one Argo profile.

Each feature mirrors a real-time Argo quality-control idea (spike test,
density-inversion test, pressure-monotonic test, stuck-value test) so the
model's inputs can be explained to an oceanographer.
"""

import gsw
import numpy as np

FEATURE_NAMES = [
    "n_levels",
    "pressure_violations",     # levels where pressure does not increase
    "sal_grad_var",            # variance of dS/dp
    "sal_grad_max_abs",        # largest |dS/dp|
    "spike_salinity",          # Argo spike test on salinity
    "spike_temperature",       # Argo spike test on temperature
    "density_inversions",      # sigma0 falls with depth by more than 0.03 kg/m3
    "density_inversion_max",   # size of the worst inversion, kg/m3
    "temp_inversions",         # warming of more than 0.5 C with depth, below 100 dbar
    "stuck_salinity_frac",     # longest run of identical salinity / n_levels
    "deep_s_mean",             # mean salinity below 1000 dbar
    "deep_t_mean",             # mean temperature below 1000 dbar
    "deep_s_std",              # salinity spread below 1000 dbar
]

INVERSION_THRESHOLD = 0.03  # kg/m3, as in the Argo density-inversion test


def _spike(v: np.ndarray) -> float:
    """Argo spike test value: |v2 - (v1+v3)/2| - |(v3-v1)/2|, worst over the profile."""
    if len(v) < 3:
        return 0.0
    test = np.abs(v[1:-1] - (v[:-2] + v[2:]) / 2) - np.abs((v[2:] - v[:-2]) / 2)
    return float(max(test.max(), 0.0))


def _longest_run(v: np.ndarray) -> int:
    same = np.diff(v) == 0
    best = run = 0
    for flag in same:
        run = run + 1 if flag else 0
        best = max(best, run)
    return best + 1 if len(v) else 0


def extract_features(p, t, s, lat: float, lon: float) -> dict[str, float]:
    p, t, s = (np.asarray(x, dtype=float) for x in (p, t, s))
    n = len(p)
    dp = np.diff(p)

    grad = np.diff(s) / np.maximum(np.abs(dp), 0.5)

    sa = gsw.SA_from_SP(s, p, lon, lat)
    ct = gsw.CT_from_t(sa, t, p)
    sigma0 = gsw.sigma0(sa, ct)
    dsig = np.diff(sigma0)
    inverted = (dsig < -INVERSION_THRESHOLD) & (dp > 0)

    deep = p > 1000
    if deep.sum() >= 2:
        deep_s, deep_t = s[deep], t[deep]
    else:  # shallow profile: fall back to the whole profile
        deep_s, deep_t = s, t

    feats = {
        "n_levels": float(n),
        "pressure_violations": float(np.sum(dp <= 0)),
        "sal_grad_var": float(np.var(grad)),
        "sal_grad_max_abs": float(np.max(np.abs(grad))),
        "spike_salinity": _spike(s),
        "spike_temperature": _spike(t),
        "density_inversions": float(np.sum(inverted)),
        "density_inversion_max": float(max(-dsig[dp > 0].min(), 0.0)) if np.any(dp > 0) else 0.0,
        "temp_inversions": float(np.sum((np.diff(t) > 0.5) & (p[:-1] > 100))),
        "stuck_salinity_frac": _longest_run(s) / n,
        "deep_s_mean": float(deep_s.mean()),
        "deep_t_mean": float(deep_t.mean()),
        "deep_s_std": float(deep_s.std()),
    }
    return {k: feats[k] for k in FEATURE_NAMES}


def to_vector(feats: dict[str, float], names: list[str] | None = None) -> np.ndarray:
    """One row, columns in the order the model was trained with."""
    return np.array([[feats[k] for k in (names or FEATURE_NAMES)]], dtype=float)
