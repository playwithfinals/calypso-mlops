import json
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


@pytest.fixture(scope="session")
def floats():
    return json.loads((ROOT / "src/calypso/data/argo_sample.json").read_text())["floats"]


@pytest.fixture()
def body(floats):
    f = floats[3]
    return {"lat": f["lat"], "lon": f["lon"], "pressure_dbar": f["pressure_dbar"],
            "temperature_c": f["temperature_c"], "salinity_psu": f["salinity_psu"]}


@pytest.fixture()
def client(tmp_path):
    from fastapi.testclient import TestClient

    from mlops.serve import create_app
    app = create_app(log_path=str(tmp_path / "inference.jsonl"), api_key="")
    with TestClient(app) as c:
        c.log_path = tmp_path / "inference.jsonl"
        yield c
