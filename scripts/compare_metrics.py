"""Fail if a fresh training run does not reproduce the committed metrics.

    python scripts/compare_metrics.py models/metrics.json ci_models/metrics.json

Metrics may differ by a rounding step across machines, so numbers are compared with a small tolerance.
"""

import json
import math
import sys


def walk(a, b, path=""):
    if isinstance(a, dict):
        for k in a:
            yield from walk(a[k], b[k], f"{path}/{k}")
    elif isinstance(a, float) or isinstance(b, float):
        yield path, math.isclose(a, b, abs_tol=0.01)
    else:
        yield path, a == b


def main() -> int:
    committed, fresh = (json.load(open(p)) for p in sys.argv[1:3])
    for key in ("latency",):  # timing depends on the machine
        committed.pop(key, None), fresh.pop(key, None)
    for d in (committed, fresh):
        d["gate"]["limits"].pop("latency_p95_ms_max", None)
        d["gate"]["passed_checks"].pop("latency_p95_ms", None)
    bad = [p for p, ok in walk(committed, fresh) if not ok]
    for p in bad:
        print("differs:", p)
    print("reproduced" if not bad else "NOT reproduced")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
