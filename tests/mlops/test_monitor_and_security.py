import json
import re

from mlops.config import ROOT
from mlops.monitor import check, psi


def write_log(path, rows):
    path.write_text("\n".join(json.dumps(r) for r in rows) + "\n")


def test_psi_is_zero_for_identical_and_large_for_shifted():
    e = __import__("numpy").array([0.5, 0.3, 0.2])
    assert psi(e, e) == 0
    assert psi(e, __import__("numpy").array([0.05, 0.15, 0.8])) > 0.25


def test_monitor_needs_a_minimum_window(tmp_path):
    write_log(tmp_path / "l.jsonl", [{"event": "predict", "features": {}, "flag": "ok"}] * 5)
    res = check(tmp_path / "l.jsonl", ROOT / "models" / "reference_stats.json")
    assert res["status"] == "insufficient_data"


def test_monitor_detects_a_shifted_feature(tmp_path):
    import pandas as pd
    ref_path = ROOT / "models" / "reference_stats.json"
    df = pd.read_csv(ROOT / "data" / "qc_dataset.csv")
    clean = df[df.view == "clean0"]  # untouched real profiles, what production sends
    normal = clean.drop(columns=["wmo", "lat", "lon", "view", "label", "kind"]).to_dict("records")
    shifted = [{**r, "deep_s_mean": r["deep_s_mean"] - 2.0} for r in normal]
    write_log(tmp_path / "ok.jsonl", [{"event": "predict", "features": r, "flag": "ok"} for r in normal])
    write_log(tmp_path / "bad.jsonl", [{"event": "predict", "features": r, "flag": "suspect"} for r in shifted])
    ok, bad = check(tmp_path / "ok.jsonl", ref_path), check(tmp_path / "bad.jsonl", ref_path)
    assert ok["status"] != "drift" and ok["psi"]["deep_s_mean"] < 0.25
    assert bad["status"] == "drift" and bad["worst_feature"] == "deep_s_mean"


def test_no_secrets_in_the_mlops_code():
    pattern = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|eyJ[A-Za-z0-9_-]{20,}\.|"
                         r"(password|secret|token|api[_-]?key)\s*=\s*[\"'][^\"']{8,})", re.I)
    for path in [*(ROOT / "mlops").glob("*.py"), ROOT / "Dockerfile", ROOT / "docker-compose.yml",
                 ROOT / ".github" / "workflows" / "mlops.yml", ROOT / "configs" / "mlops.yaml"]:
        assert not pattern.search(path.read_text()), f"secret-like text in {path.name}"


def test_api_key_comes_from_the_environment():
    assert 'os.environ.get("QC_API_KEY")' in (ROOT / "mlops" / "serve.py").read_text()
