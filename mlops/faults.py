"""Synthetic sensor faults injected into real Argo profiles.

Real labelled faults are rare and not in the bundled data, so each fault type
is a documented, physically motivated corruption of a real profile. A model
trained and scored on these shows that it detects these faults. It does not
prove it finds every real-world sensor problem; the report says so.
"""

import numpy as np

FAULT_KINDS = ["spike", "stuck", "drift_offset", "pressure_fault", "temp_step"]


def thin(p, t, s, keep: float, rng: np.random.Generator):
    """Keep a random fraction of levels (always the first and last), like a lower-resolution dive."""
    n = len(p)
    if keep >= 1.0 or n < 4:
        return p.copy(), t.copy(), s.copy()
    k = max(int(keep * (n - 2)), 2)
    idx = np.sort(np.concatenate([[0, n - 1], rng.choice(np.arange(1, n - 1), k, replace=False)]))
    return p[idx].copy(), t[idx].copy(), s[idx].copy()


def inject(kind: str, p, t, s, rng: np.random.Generator):
    p, t, s = p.copy(), t.copy(), s.copy()
    n = len(p)
    if kind == "spike":  # isolated bad readings
        idx = rng.choice(np.arange(1, n - 1), int(rng.integers(1, 4)), replace=False)
        sign = rng.choice([-1.0, 1.0], len(idx))
        if rng.random() < 0.5:
            s[idx] += sign * rng.uniform(0.3, 2.0, len(idx))
        else:
            t[idx] += sign * rng.uniform(2.0, 8.0, len(idx))
    elif kind == "stuck":  # sensor freezes on one salinity value
        length = max(15, int(rng.uniform(0.10, 0.30) * n))
        start = int(rng.integers(0, n - length))
        s[start : start + length] = s[start]
    elif kind == "drift_offset":  # conductivity-cell fouling, mostly lowers salinity
        sign = -1.0 if rng.random() < 0.8 else 1.0
        s += sign * rng.uniform(0.05, 0.40)
    elif kind == "pressure_fault":  # pressure samples out of order
        for i in rng.choice(np.arange(0, n - 1), int(rng.integers(2, 6)), replace=False):
            p[i], p[i + 1] = p[i + 1], p[i]
    elif kind == "temp_step":  # temperature calibration step below some depth
        start = int(rng.uniform(0.2, 0.7) * n)
        t[start:] += rng.choice([-1.0, 1.0]) * rng.uniform(1.5, 4.0)
    else:
        raise ValueError(f"unknown fault kind: {kind}")
    return p, t, s
