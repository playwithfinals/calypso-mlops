import pandas as pd

from mlops.config import ROOT, load_config
from mlops.data import build_dataset, validate


def test_dataset_meets_course_rules():
    cfg = load_config()
    df = pd.read_csv(ROOT / cfg["data"]["dataset_csv"])
    assert len(df) >= cfg["data"]["min_instances"]
    assert set(df.label) == {0, 1}
    assert df.wmo.nunique() == 100


def test_validation_passes_on_committed_data():
    assert validate(load_config()) == []


def test_dataset_is_reproducible_from_the_seed():
    cfg = load_config()
    cfg["data"]["clean_views_per_float"] = 2
    cfg["data"]["faulty_views_per_float"] = 5
    a, b = build_dataset(cfg), build_dataset(cfg)
    pd.testing.assert_frame_equal(a, b)


def test_a_different_seed_gives_a_different_dataset():
    cfg = load_config()
    cfg["data"]["clean_views_per_float"] = 2
    cfg["data"]["faulty_views_per_float"] = 5
    a = build_dataset(cfg)
    cfg["seed"] += 1
    assert not a.equals(build_dataset(cfg))
