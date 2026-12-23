"""Build and validate the QC dataset.

Rows are profile views, not raw profiles: view 0 of every float is the real
profile unchanged, other clean views are thinned copies, faulty views are
thinned copies with one injected fault. All randomness comes from the seed in
configs/mlops.yaml, so the CSV is identical on every run.
"""

import argparse
import hashlib
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from mlops.config import ROOT, file_sha256, load_config
from mlops.faults import FAULT_KINDS, inject, thin
from mlops.features import FEATURE_NAMES, extract_features


def canonical_sha256(floats: list) -> str:
    """Same fingerprint as pipeline/fingerprint.py, so one check code covers both."""
    text = json.dumps(floats, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def load_source(cfg: dict) -> dict:
    return json.loads((ROOT / cfg["data"]["source"]).read_text(encoding="utf-8"))


def build_dataset(cfg: dict) -> pd.DataFrame:
    src = load_source(cfg)
    d = cfg["data"]
    lo, hi = d["thin_keep_fraction"]
    rows = []
    for f in src["floats"]:
        rng = np.random.default_rng([cfg["seed"], int(f["wmo"])])
        p0, t0, s0 = (np.array(f[k], dtype=float) for k in
                      ("pressure_dbar", "temperature_c", "salinity_psu"))
        base = {"wmo": int(f["wmo"]), "lat": f["lat"], "lon": f["lon"]}

        def add(p, t, s, label, kind, view, base=base):
            feats = extract_features(p, t, s, base["lat"], base["lon"])
            rows.append({**base, "view": view, "label": label, "kind": kind, **feats})

        for v in range(d["clean_views_per_float"]):
            keep = 1.0 if v == 0 else float(rng.uniform(lo, hi))
            add(*thin(p0, t0, s0, keep, rng), 0, "clean", f"clean{v}")
        for v in range(d["faulty_views_per_float"]):
            kind = FAULT_KINDS[v % len(FAULT_KINDS)]
            p, t, s = thin(p0, t0, s0, float(rng.uniform(lo, hi)), rng)
            add(*inject(kind, p, t, s, rng), 1, kind, f"fault{v}")
    return pd.DataFrame(rows)


def write_dataset(cfg: dict) -> tuple[pd.DataFrame, str]:
    df = build_dataset(cfg)
    out = ROOT / cfg["data"]["dataset_csv"]
    out.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(out, index=False, float_format="%.6g", lineterminator="\n")
    digest = file_sha256(out)
    Path(str(out) + ".sha256").write_text(f"{digest}  {out.name}\n", encoding="utf-8")
    return df, digest


def validate(cfg: dict) -> list[str]:
    """Data checks run by CI. Returns a list of problems, empty when all is well."""
    problems = []
    src = load_source(cfg)
    if "sha256" in src and src["sha256"] != canonical_sha256(src["floats"]):
        problems.append("argo_sample.json does not match its stored check code")
    for f in src["floats"]:
        n = len(f["pressure_dbar"])
        if not (n == len(f["temperature_c"]) == len(f["salinity_psu"])):
            problems.append(f"float {f['wmo']}: arrays have different lengths")
        if any(v is None for v in f["salinity_psu"] + f["temperature_c"]):
            problems.append(f"float {f['wmo']}: missing values")
    csv = ROOT / cfg["data"]["dataset_csv"]
    if not csv.exists():
        problems.append(f"{csv.name} is missing; run `python -m mlops.data`")
        return problems
    df = pd.read_csv(csv)
    if len(df) < cfg["data"]["min_instances"]:
        problems.append(f"only {len(df)} instances, need {cfg['data']['min_instances']}")
    if df[FEATURE_NAMES].isna().any().any():
        problems.append("dataset has missing feature values")
    if set(df["label"]) != {0, 1}:
        problems.append("dataset needs both classes")
    stored = Path(str(csv) + ".sha256")
    if stored.exists() and stored.read_text().split()[0] != file_sha256(csv):
        problems.append("dataset CSV does not match its recorded sha256")
    return problems


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--config", default=str(ROOT / "configs" / "mlops.yaml"))
    ap.add_argument("--validate", action="store_true", help="check data only, write nothing")
    args = ap.parse_args(argv)
    cfg = load_config(args.config)
    if args.validate:
        problems = validate(cfg)
        for p in problems:
            print("FAIL:", p)
        if not problems:
            print("data validation ok")
        return 1 if problems else 0
    df, digest = write_dataset(cfg)
    print(f"wrote {cfg['data']['dataset_csv']}: {len(df)} rows, "
          f"{int((df.label == 0).sum())} clean / {int((df.label == 1).sum())} faulty, "
          f"{df.wmo.nunique()} floats, sha256 {digest[:12]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
