"""Drift check: compare the features of recent requests with the training data.

    python -m mlops.monitor                       # reads logs/inference.jsonl
    python -m mlops.monitor --log other.jsonl

Population Stability Index per feature: under 0.10 stable, 0.10 to 0.25 watch,
over 0.25 drifted. Exit code 1 if any feature has drifted, so a scheduled job
can alert on it.
"""

import argparse
import json
import sys
from pathlib import Path

import numpy as np

from mlops.config import ROOT

MIN_WINDOW = 30


def psi(expected: np.ndarray, actual: np.ndarray, eps: float = 1e-4) -> float:
    e, a = np.clip(expected, eps, None), np.clip(actual, eps, None)
    return float(np.sum((a - e) * np.log(a / e)))


def check(log_path: Path, ref_path: Path) -> dict:
    ref = json.loads(ref_path.read_text(encoding="utf-8"))
    rows = [json.loads(line) for line in log_path.read_text(encoding="utf-8").splitlines() if line]
    rows = [r for r in rows if r.get("event") == "predict"]
    if len(rows) < MIN_WINDOW:
        return {"status": "insufficient_data", "n": len(rows), "min_window": MIN_WINDOW}
    out = {}
    for name, spec in ref.items():
        edges = np.concatenate([[-np.inf], spec["inner_edges"], [np.inf]])
        vals = np.array([r["features"][name] for r in rows])
        frac = np.histogram(vals, bins=edges)[0] / len(vals)
        out[name] = round(psi(np.array(spec["fractions"]), frac), 4)
    worst = max(out, key=out.get)
    status = "drift" if out[worst] > 0.25 else "watch" if out[worst] > 0.10 else "stable"
    flagged = float(np.mean([r["flag"] == "suspect" for r in rows]))
    return {"status": status, "n": len(rows), "psi": out, "worst_feature": worst,
            "share_flagged": round(flagged, 3)}


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--log", default=str(ROOT / "logs" / "inference.jsonl"))
    ap.add_argument("--reference", default=str(ROOT / "models" / "reference_stats.json"))
    args = ap.parse_args(argv)
    res = check(Path(args.log), Path(args.reference))
    if res["status"] == "insufficient_data":
        print(f"not enough requests yet: {res['n']} of {res['min_window']}")
        return 0
    print(f"requests: {res['n']}   flagged: {res['share_flagged']:.1%}   status: {res['status'].upper()}")
    for k, v in sorted(res["psi"].items(), key=lambda kv: -kv[1]):
        mark = "  <-- drift" if v > 0.25 else "  (watch)" if v > 0.10 else ""
        print(f"  {k:24s} PSI {v:6.3f}{mark}")
    return 1 if res["status"] == "drift" else 0


if __name__ == "__main__":
    sys.exit(main())
