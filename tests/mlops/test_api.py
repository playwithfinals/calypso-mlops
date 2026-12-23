import json

import pytest
from fastapi.testclient import TestClient

from mlops.serve import create_app


def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200 and r.json()["model_loaded"] is True


def test_clean_profile_is_ok(client, body):
    r = client.post("/predict", json=body)
    assert r.status_code == 200
    out = r.json()
    assert out["flag"] == "ok"
    assert 0 <= out["anomaly_score"] < out["threshold"]
    assert out["model"]["name"] == "calypso-qc"
    assert set(out["checks"]) >= {"pressure_violations", "spike_salinity"}


def test_spiked_profile_is_flagged(client, body):
    s = list(body["salinity_psu"])
    s[300] += 1.5
    out = client.post("/predict", json={**body, "salinity_psu": s}).json()
    assert out["flag"] == "suspect"
    assert out["checks"]["spike_salinity"] > 1.0


def test_pressure_fault_is_flagged(client, body):
    p = list(body["pressure_dbar"])
    for i in (10, 40, 90):
        p[i], p[i + 1] = p[i + 1], p[i]
    out = client.post("/predict", json={**body, "pressure_dbar": p}).json()
    assert out["flag"] == "suspect" and out["checks"]["pressure_violations"] == 3


@pytest.mark.parametrize("change", [
    {"salinity_psu": [35.0] * 5},                        # wrong length
    {"lat": 123.0},                                      # impossible latitude
    {"temperature_c": [99.0] * 852},                     # impossible temperature
    {"pressure_dbar": []},                               # empty
])
def test_bad_input_is_rejected_with_422(client, body, change):
    assert client.post("/predict", json={**body, **change}).status_code == 422


def test_nan_is_rejected(client, body):
    raw = json.dumps({**body, "salinity_psu": [float("nan")] * len(body["salinity_psu"])})
    r = client.post("/predict", content=raw, headers={"Content-Type": "application/json"})
    assert r.status_code == 422
    assert "NaN" not in r.text  # the payload is not echoed back


def test_every_prediction_is_logged_with_features(client, body):
    client.post("/predict", json=body)
    lines = client.log_path.read_text().splitlines()
    rec = json.loads(lines[-1])
    assert rec["event"] == "predict" and "latency_ms" in rec and "features" in rec
    assert "pressure_dbar" not in rec  # raw readings are not stored


def test_metrics_endpoint_counts(client, body):
    client.post("/predict", json=body)
    client.post("/predict", json={**body, "lat": 999})
    text = client.get("/metrics").text
    assert "qc_requests_total 2" in text and "qc_errors_total 1" in text


def test_api_key_is_enforced_when_configured(tmp_path, body):
    app = create_app(log_path=str(tmp_path / "l.jsonl"), api_key="test-key-not-real")
    with TestClient(app) as c:
        assert c.post("/predict", json=body).status_code == 401
        assert c.post("/predict", json=body, headers={"X-API-Key": "wrong"}).status_code == 401
        assert c.post("/predict", json=body, headers={"X-API-Key": "test-key-not-real"}).status_code == 200
        assert c.get("/health").status_code == 200  # health stays open for the orchestrator


def test_tampered_model_is_refused(tmp_path):
    import shutil

    from mlops.config import ROOT
    for n in ("qc_model.joblib", "model_card.json", "metrics.json"):
        shutil.copy(ROOT / "models" / n, tmp_path / n)
    (tmp_path / "qc_model.joblib").write_bytes(b"not the trained model")
    with pytest.raises(RuntimeError, match="does not match"), TestClient(
            create_app(model_path=str(tmp_path / "qc_model.joblib"), log_path=str(tmp_path / "l"))):
        pass
