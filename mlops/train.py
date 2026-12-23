"""Train, compare, evaluate, track and (if it passes the gate) register the QC model.

    python -m mlops.train                 # full run, writes models/ and mlflow.db
    python -m mlops.train --out-dir tmp   # same, but write artifacts elsewhere (CI)

Experiment design
  * The split is by float: all views of one float are either train or test.
  * Two model families are searched with 5-fold grouped cross-validation on the
    training floats only: IsolationForest (sees clean profiles only, as in real
    operation where faults are unlabelled) and RandomForest (sees injected faults).
  * The champion is the best cross-validated ROC-AUC. The test floats are used once.
"""

import argparse
import itertools
import json
import os
import subprocess
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

os.environ.setdefault("MLFLOW_DISABLE_TELEMETRY", "true")  # no data leaves the machine

import joblib  # noqa: E402
import matplotlib  # noqa: E402

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import mlflow  # noqa: E402
import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
from sklearn.decomposition import PCA  # noqa: E402
from sklearn.ensemble import IsolationForest, RandomForestClassifier  # noqa: E402
from sklearn.feature_selection import f_classif  # noqa: E402
from sklearn.metrics import (  # noqa: E402
    average_precision_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import GroupKFold, GroupShuffleSplit  # noqa: E402
from sklearn.preprocessing import StandardScaler  # noqa: E402

import mlops  # noqa: E402
from mlops.config import ROOT, file_sha256, load_config  # noqa: E402
from mlops.data import write_dataset  # noqa: E402
from mlops.features import FEATURE_NAMES, extract_features, to_vector  # noqa: E402
from mlops.model import QCModel  # noqa: E402


def make_estimator(family: str, params: dict, seed: int):
    if family == "isolation_forest":
        return IsolationForest(random_state=seed, **params)
    return RandomForestClassifier(random_state=seed, class_weight="balanced", n_jobs=1, **params)


def fit(family: str, params: dict, seed: int, X, y):
    est = make_estimator(family, params, seed)
    if family == "isolation_forest":
        est.fit(X[y == 0])             # unsupervised: clean profiles only
    else:
        est.fit(X, y)
    return est


def scores(model: QCModel, X):
    return model.score(X)


def oof_scores(family, params, seed, X, y, groups, folds, names):
    """Out-of-fold scores for every training row, folds split by float."""
    out = np.zeros(len(y))
    for tr, va in GroupKFold(n_splits=folds).split(X, y, groups):
        est = fit(family, params, seed, X[tr], y[tr])
        tmp = QCModel(family, est, 0.0, names)
        out[va] = tmp.score(X[va])
    return out


def columns_for(cfg: dict, set_name: str) -> list[str]:
    drop = cfg["features"][set_name] or []
    return [f for f in FEATURE_NAMES if f not in drop]


def threshold_for_fpr(score_clean: np.ndarray, target_fpr: float) -> float:
    return float(np.quantile(score_clean, 1 - target_fpr))


def git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT,
                                       stderr=subprocess.DEVNULL, text=True).strip()
    except Exception:
        return "unversioned"


def evaluate(model: QCModel, X, y, kinds, groups) -> dict:
    s = model.score(X)
    pred = (s >= model.threshold).astype(int)
    tn, fp, fn, tp = confusion_matrix(y, pred, labels=[0, 1]).ravel()
    tpr, fpr = tp / (tp + fn), fp / (fp + tn)
    # Rows of one float are near copies, so uncertainty is measured by resampling floats.
    rng = np.random.default_rng(0)
    ids = np.unique(groups)
    boots = []
    for _ in range(500):
        pick = rng.choice(ids, len(ids), replace=True)
        rows = np.concatenate([np.flatnonzero(groups == w) for w in pick])
        yy, pp = y[rows], pred[rows]
        if (yy == 0).any() and (yy == 1).any():
            boots.append(((pp[yy == 1] == 1).mean(), (pp[yy == 0] == 1).mean()))
    lo_hi = lambda a: [round(float(np.percentile(a, 2.5)), 3), round(float(np.percentile(a, 97.5)), 3)]  # noqa: E731
    pi = 0.05  # a realistic share of faulty profiles in operation
    per_kind = {k: round(float(pred[(kinds == k)].mean()), 4) for k in sorted(set(kinds)) if k != "clean"}
    return {
        "roc_auc": round(float(roc_auc_score(y, s)), 4),
        "average_precision": round(float(average_precision_score(y, s)), 4),
        "precision": round(float(precision_score(y, pred)), 4),
        "recall": round(float(recall_score(y, pred)), 4),
        "f1": round(float(f1_score(y, pred)), 4),
        "false_positive_rate": round(float(fpr), 4),
        "precision_at_5pct_prevalence": round(float(tpr * pi / (tpr * pi + fpr * (1 - pi))), 4),
        "recall_ci95_by_float": lo_hi([b[0] for b in boots]),
        "false_positive_rate_ci95_by_float": lo_hi([b[1] for b in boots]),
        "confusion_matrix": {"tn": int(tn), "fp": int(fp), "fn": int(fn), "tp": int(tp)},
        "recall_by_fault": per_kind,
    }


def measure_latency(model: QCModel, src_floats: list, n: int = 200) -> dict:
    """End-to-end time for one profile: features then score, as the API does it."""
    times = []
    for i in range(n):
        f = src_floats[i % len(src_floats)]
        t0 = time.perf_counter()
        feats = extract_features(f["pressure_dbar"], f["temperature_c"], f["salinity_psu"],
                                 f["lat"], f["lon"])
        model.score(to_vector(feats, model.feature_names))
        times.append((time.perf_counter() - t0) * 1000)
    return {"p50_ms": round(float(np.percentile(times, 50)), 2),
            "p95_ms": round(float(np.percentile(times, 95)), 2)}


def make_figures(df, train_mask, results, model, out_dir: Path, Xc):
    out_dir.mkdir(parents=True, exist_ok=True)
    X, y = df[FEATURE_NAMES].to_numpy(), df["label"].to_numpy()

    F, _ = f_classif(X[train_mask], y[train_mask])
    anova = pd.DataFrame({"feature": FEATURE_NAMES, "F": F}).sort_values("F", ascending=False)
    anova.to_csv(out_dir.parent / "feature_anova.csv", index=False, float_format="%.2f")
    fig, ax = plt.subplots(figsize=(6, 3.6))
    ax.barh(anova.feature[::-1], anova.F[::-1], color="#1f6f8b")
    ax.set_xscale("log"); ax.set_xlabel("ANOVA F (log scale)")
    ax.set_title("Which features separate faulty from clean profiles")
    fig.tight_layout(); fig.savefig(out_dir / "anova_features.png", dpi=160); plt.close(fig)

    Z = PCA(n_components=2, random_state=0).fit_transform(StandardScaler().fit_transform(X))
    fig, ax = plt.subplots(figsize=(5.2, 3.8))
    for lab, col, name in [(0, "#1f6f8b", "clean"), (1, "#d9822b", "faulty")]:
        ax.scatter(Z[y == lab, 0], Z[y == lab, 1], s=5, alpha=.5, c=col, label=name)
    ax.set_xlabel("PC 1"); ax.set_ylabel("PC 2"); ax.legend(frameon=False)
    ax.set_title("PCA of the 13 features")
    fig.tight_layout(); fig.savefig(out_dir / "pca.png", dpi=160); plt.close(fig)

    te = ~train_mask
    fpr, tpr, _ = roc_curve(y[te], model.score(Xc[te]))
    fig, ax = plt.subplots(figsize=(4.2, 3.8))
    ax.plot(fpr, tpr, c="#1f6f8b", lw=2)
    ax.plot([0, 1], [0, 1], "--", c="#999", lw=1)
    ax.set_xlabel("False positive rate"); ax.set_ylabel("True positive rate")
    ax.set_title(f"ROC on held-out floats (AUC {results['roc_auc']:.3f})")
    fig.tight_layout(); fig.savefig(out_dir / "roc.png", dpi=160); plt.close(fig)

    fig, ax = plt.subplots(figsize=(5.4, 3.0))
    rk = results["recall_by_fault"]
    ax.bar(list(rk), list(rk.values()), color="#1f6f8b")
    ax.set_ylim(0, 1.05); ax.set_ylabel("recall")
    ax.set_title("Recall by fault type (held-out floats)")
    plt.setp(ax.get_xticklabels(), rotation=20, ha="right")
    fig.tight_layout(); fig.savefig(out_dir / "recall_by_fault.png", dpi=160); plt.close(fig)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--config", default=str(ROOT / "configs" / "mlops.yaml"))
    ap.add_argument("--out-dir", default=str(ROOT / "models"))
    ap.add_argument("--no-register", action="store_true")
    args = ap.parse_args(argv)

    cfg = load_config(args.config)
    seed = cfg["seed"]
    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    df, data_sha = write_dataset(cfg)
    X, y = df[FEATURE_NAMES].to_numpy(), df["label"].to_numpy()
    groups, kinds = df["wmo"].to_numpy(), df["kind"].to_numpy()
    tr_idx, te_idx = next(GroupShuffleSplit(1, test_size=cfg["split"]["test_fraction"],
                                            random_state=seed).split(X, y, groups))
    train_mask = np.zeros(len(y), bool)
    train_mask[tr_idx] = True
    assert not set(groups[tr_idx]) & set(groups[te_idx]), "a float is in both train and test"

    mlflow.set_tracking_uri(cfg["mlflow"]["tracking_uri"])
    mlflow.set_experiment(cfg["mlflow"]["experiment"])
    common = {"seed": seed, "data_sha256": data_sha[:12], "git_commit": git_commit(),
              "n_train": int(len(tr_idx)), "n_test": int(len(te_idx))}

    # 1. Parameter search with grouped cross-validation on the training floats only.
    best = {}
    for fset, family in itertools.product(cfg["features"], cfg["search"]):
        names = columns_for(cfg, fset)
        cols = [FEATURE_NAMES.index(n) for n in names]
        grid = cfg["search"][family]
        for combo in itertools.product(*grid.values()):
            params = dict(zip(grid, combo, strict=True))
            with mlflow.start_run(run_name=f"search-{family}"):
                mlflow.set_tags({"stage": "search", "family": family, "feature_set": fset})
                mlflow.log_params({**params, **common, "family": family, "feature_set": fset})
                oof = oof_scores(family, params, seed, X[tr_idx][:, cols], y[tr_idx],
                                 groups[tr_idx], cfg["split"]["cv_folds"], names)
                cv_auc = float(roc_auc_score(y[tr_idx], oof))
                mlflow.log_metric("cv_roc_auc", cv_auc)
                print(f"  {fset:16s} {family:17s} {params} cv_auc={cv_auc:.4f}")
            if cv_auc > best.get("top", (-1,))[0]:
                best["top"] = (cv_auc, params, oof, family, fset)

    cv_auc, params, oof, family, fset = best["top"]
    names = columns_for(cfg, fset)
    cols = [FEATURE_NAMES.index(n) for n in names]
    Xc = X[:, cols]
    print(f"champion: {family} on '{fset}' features {params} (cv_auc {cv_auc:.4f})")

    # 2. Refit the champion on all training floats; set the threshold from out-of-fold scores.
    est = fit(family, params, seed, Xc[tr_idx], y[tr_idx])
    threshold = threshold_for_fpr(oof[y[tr_idx] == 0], cfg["split"]["target_false_positive_rate"])
    model = QCModel(family, est, threshold, names)

    # 3. One evaluation on the held-out floats.
    results = evaluate(model, Xc[te_idx], y[te_idx], kinds[te_idx], groups[te_idx])
    latency = measure_latency(model, json.loads((ROOT / cfg["data"]["source"]).read_text())["floats"])
    gate = cfg["gate"]
    checks = {
        "roc_auc": results["roc_auc"] >= gate["roc_auc_min"],
        "recall": results["recall"] >= gate["recall_min"],
        "false_positive_rate": results["false_positive_rate"] <= gate["false_positive_rate_max"],
        "latency_p95_ms": latency["p95_ms"] <= gate["latency_p95_ms_max"],
    }
    passed = all(checks.values())

    metrics = {
        "model_family": family, "feature_set": fset, "features_used": names, "params": params, "cv_roc_auc": round(cv_auc, 4),
        "threshold": round(threshold, 6), "test": results, "latency": latency,
        "gate": {"limits": gate, "passed_checks": checks, "passed": passed},
        "data": {"instances": int(len(df)), "floats": int(df.wmo.nunique()),
                 "train_instances": int(len(tr_idx)), "test_instances": int(len(te_idx)),
                 "faulty_share": round(float(y.mean()), 4), "dataset_sha256": data_sha},
        "seed": seed,
    }
    (out_dir / "metrics.json").write_text(json.dumps(metrics, indent=2) + "\n", encoding="utf-8")

    # 4. Track the champion run, register it only if the gate passes.
    version = "unregistered"
    with mlflow.start_run(run_name=f"champion-{family}") as run:
        mlflow.set_tags({"stage": "champion", "family": family, "feature_set": fset,
                         "gate_passed": str(passed)})
        mlflow.log_params({**params, **common, "family": family, "feature_set": fset})
        mlflow.log_metrics({"cv_roc_auc": cv_auc, "test_roc_auc": results["roc_auc"],
                            "test_precision": results["precision"], "test_recall": results["recall"],
                            "test_f1": results["f1"], "test_fpr": results["false_positive_rate"],
                            "latency_p95_ms": latency["p95_ms"], "threshold": threshold})
        # MLflow only loads sklearn trees it was told to trust. This model was trained a
        # few lines above by this script, so trusting that one type is safe.
        info = mlflow.sklearn.log_model(est, name="model",
                                        skops_trusted_types=["sklearn.tree._tree.Tree"])
        if passed and not args.no_register:
            mv = mlflow.register_model(info.model_uri, cfg["mlflow"]["registered_model"])
            mlflow.MlflowClient().set_registered_model_alias(
                cfg["mlflow"]["registered_model"], "champion", mv.version)
            version = str(mv.version)
        figs = out_dir.parent / "reports" / "figures" if out_dir == ROOT / "models" else out_dir / "figures"
        make_figures(df, train_mask, results, model, figs, Xc)
        mlflow.log_artifacts(str(figs), artifact_path="figures")
        mlflow.log_artifact(str(out_dir / "metrics.json"))
        run_id = run.info.run_id

    model.meta = {"registry_version": version, "mlflow_run_id": run_id, "data_sha256": data_sha}
    joblib.dump(model, out_dir / "qc_model.joblib")
    card = {
        "name": cfg["mlflow"]["registered_model"], "package_version": mlops.__version__,
        "registry_version": version, "mlflow_run_id": run_id, "family": family, "feature_set": fset, "params": params,
        "git_commit": common["git_commit"], "dataset_sha256": data_sha,
        "model_file_sha256": file_sha256(out_dir / "qc_model.joblib"),
        "trained_at_utc": datetime.now(UTC).isoformat(timespec="seconds"),
        "feature_names": names, "threshold": round(threshold, 6),
        "intended_use": "Flag Argo profiles whose sensor readings look faulty, for human review.",
        "not_for": "Navigation, safety, or deleting data; it only raises a flag.",
        "limits": "Trained on injected faults in 100 profiles; real fouling can look different.",
    }
    (out_dir / "model_card.json").write_text(json.dumps(card, indent=2) + "\n", encoding="utf-8")

    # Reference for drift monitoring: the untouched real profiles of the training floats, because
    # that is what production sends. (Thinned copies would make profile length look like drift.)
    ref = {}
    clean_train = df.loc[train_mask & (df["view"] == "clean0")]
    for k in FEATURE_NAMES:
        inner = np.unique(np.quantile(clean_train[k], np.linspace(0, 1, 11)[1:-1]))
        counts = np.histogram(clean_train[k], bins=np.concatenate([[-np.inf], inner, [np.inf]]))[0]
        ref[k] = {"inner_edges": [float(f"{v:.8g}") for v in inner],  # significant digits: some features are ~1e-5
                  "fractions": (counts / counts.sum()).round(6).tolist()}
    (out_dir / "reference_stats.json").write_text(json.dumps(ref, indent=2) + "\n", encoding="utf-8")

    print(json.dumps({k: metrics[k] for k in ("model_family", "feature_set", "test", "latency", "gate")}, indent=2))
    print(f"gate {'PASSED' if passed else 'FAILED'}; registry version {version}")
    return 0 if passed else 2


if __name__ == "__main__":
    sys.exit(main())
