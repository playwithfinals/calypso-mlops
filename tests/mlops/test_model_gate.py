"""The quality gate: a model that misses these numbers must not ship."""

import json
import math

import joblib
import numpy as np
import pandas as pd
import pytest

from mlops.config import ROOT, load_config
from mlops.features import FEATURE_NAMES

M = json.loads((ROOT / "models" / "metrics.json").read_text())
LIMITS = load_config()["gate"]


def test_metrics_clear_the_gate():
    t = M["test"]
    assert t["roc_auc"] >= LIMITS["roc_auc_min"]
    assert t["recall"] >= LIMITS["recall_min"]
    assert t["false_positive_rate"] <= LIMITS["false_positive_rate_max"]
    assert M["latency"]["p95_ms"] <= LIMITS["latency_p95_ms_max"]
    assert M["gate"]["passed"] is True


def test_model_file_matches_its_card():
    from mlops.config import file_sha256
    card = json.loads((ROOT / "models" / "model_card.json").read_text())
    assert file_sha256(ROOT / "models" / "qc_model.joblib") == card["model_file_sha256"]
    assert card["dataset_sha256"] == M["data"]["dataset_sha256"]


def test_saved_model_scores_a_clean_and_a_faulty_profile():
    model = joblib.load(ROOT / "models" / "qc_model.joblib")
    df = pd.read_csv(ROOT / "data" / "qc_dataset.csv")
    clean = df[(df.kind == "clean") & (df.view == "clean0")].head(40)
    spiked = df[df.kind == "spike"].head(40)
    flag = lambda d: model.predict(d[model.feature_names].to_numpy()).mean()  # noqa: E731
    assert flag(spiked) > 0.9
    assert flag(clean) < 0.5


def test_scores_are_probabilities_for_the_forest():
    model = joblib.load(ROOT / "models" / "qc_model.joblib")
    X = pd.read_csv(ROOT / "data" / "qc_dataset.csv")[model.feature_names].head(50).to_numpy()
    s = model.score(X)
    assert np.all((s >= 0) & (s <= 1)) and not any(math.isnan(v) for v in s)


@pytest.mark.parametrize("name", ["metrics.json", "model_card.json", "reference_stats.json"])
def test_release_files_exist(name):
    assert (ROOT / "models" / name).exists()


def test_features_in_card_are_known():
    card = json.loads((ROOT / "models" / "model_card.json").read_text())
    assert set(card["feature_names"]) <= set(FEATURE_NAMES)
