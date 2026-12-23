"""FastAPI service: POST a profile, get back a quality-control flag.

    uvicorn mlops.serve:app --port 8000        # then open http://127.0.0.1:8000/docs

Settings come from environment variables, never from code:
    QC_MODEL_PATH   model file                  (default models/qc_model.joblib)
    QC_LOG_PATH     inference log, JSON lines   (default logs/inference.jsonl)
    QC_API_KEY      if set, callers must send it as the X-API-Key header
"""

import json
import logging
import os
import secrets
import sys
import time
import uuid
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path
from threading import Lock
from typing import Annotated

import joblib
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field, model_validator

import mlops
from mlops.config import ROOT, file_sha256
from mlops.features import extract_features, to_vector

Num = Annotated[float, Field(allow_inf_nan=False)]

logger = logging.getLogger("qc")
if not logger.handlers:
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(logging.Formatter("%(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)


class Profile(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    pressure_dbar: list[Num] = Field(min_length=10, max_length=5000)
    temperature_c: list[Num]
    salinity_psu: list[Num]

    @model_validator(mode="after")
    def _check(self):
        n = len(self.pressure_dbar)
        if not (n == len(self.temperature_c) == len(self.salinity_psu)):
            raise ValueError("pressure_dbar, temperature_c and salinity_psu must have the same length")
        if min(self.pressure_dbar) < -5 or max(self.pressure_dbar) > 7000:
            raise ValueError("pressure_dbar must be between -5 and 7000")
        if min(self.temperature_c) < -3 or max(self.temperature_c) > 45:
            raise ValueError("temperature_c must be between -3 and 45")
        if min(self.salinity_psu) < 0 or max(self.salinity_psu) > 50:
            raise ValueError("salinity_psu must be between 0 and 50")
        return self


class Counters:
    def __init__(self):
        self.lock = Lock()
        self.requests = self.errors = self.flagged = 0
        self.latency_sum_ms = 0.0


def create_app(model_path: str | None = None, log_path: str | None = None,
               api_key: str | None = None) -> FastAPI:
    model_path = Path(model_path or os.environ.get("QC_MODEL_PATH", ROOT / "models" / "qc_model.joblib"))
    log_path = Path(log_path or os.environ.get("QC_LOG_PATH", ROOT / "logs" / "inference.jsonl"))
    key = api_key if api_key is not None else os.environ.get("QC_API_KEY")
    counters = Counters()
    state: dict = {}

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        card_path = model_path.with_name("model_card.json")
        card = json.loads(card_path.read_text(encoding="utf-8"))
        # The model file is a pickle: refuse to load one that is not the file we trained.
        if file_sha256(model_path) != card["model_file_sha256"]:
            raise RuntimeError(f"{model_path.name} does not match model_card.json; refusing to load")
        state["model"] = joblib.load(model_path)
        state["card"] = card
        metrics_path = model_path.with_name("metrics.json")
        state["metrics"] = json.loads(metrics_path.read_text(encoding="utf-8")) if metrics_path.exists() else {}
        log_path.parent.mkdir(parents=True, exist_ok=True)
        logger.info(json.dumps({"event": "startup", "model": card["name"],
                                "registry_version": card["registry_version"]}))
        yield

    app = FastAPI(title="Calypso QC", version=mlops.__version__, lifespan=lifespan,
                  description="Flags Argo profiles whose sensor readings look faulty. "
                              "A flag means 'look at this profile', not 'delete this profile'.")

    @app.exception_handler(RequestValidationError)
    async def bad_input(request: Request, exc: RequestValidationError):
        # Say what is wrong, never echo the payload back (it can be huge, or contain NaN).
        problems = [{"where": ".".join(str(x) for x in e["loc"][1:3]), "problem": e["msg"]}
                    for e in exc.errors()[:10]]
        return JSONResponse(status_code=422, content={"detail": problems})

    def require_key(x_api_key: str | None = Header(default=None)):
        if key and not (x_api_key and secrets.compare_digest(x_api_key, key)):
            raise HTTPException(status_code=401, detail="missing or wrong X-API-Key")

    @app.middleware("http")
    async def count(request: Request, call_next):
        t0 = time.perf_counter()
        response = await call_next(request)
        with counters.lock:
            counters.requests += 1
            counters.latency_sum_ms += (time.perf_counter() - t0) * 1000
            if response.status_code >= 400:
                counters.errors += 1
        return response

    @app.get("/health")
    def health():
        return {"status": "ok", "model_loaded": "model" in state, "version": mlops.__version__}

    @app.get("/model-info", dependencies=[Depends(require_key)])
    def model_info():
        card, m = state["card"], state["metrics"]
        return {**{k: card[k] for k in ("name", "registry_version", "family", "feature_set",
                                        "git_commit", "dataset_sha256", "trained_at_utc",
                                        "threshold", "intended_use", "not_for", "limits")},
                "test_metrics": {k: m["test"][k] for k in ("roc_auc", "precision", "recall",
                                                           "false_positive_rate")} if m else {}}

    @app.post("/predict", dependencies=[Depends(require_key)])
    def predict(profile: Profile):
        t0 = time.perf_counter()
        model = state["model"]
        feats = extract_features(profile.pressure_dbar, profile.temperature_c,
                                 profile.salinity_psu, profile.lat, profile.lon)
        score = float(model.score(to_vector(feats, model.feature_names))[0])
        suspect = score >= model.threshold
        latency = (time.perf_counter() - t0) * 1000
        request_id = uuid.uuid4().hex[:12]
        with counters.lock:
            counters.flagged += int(suspect)
        record = {"ts": datetime.now(UTC).isoformat(timespec="seconds"), "request_id": request_id,
                  "event": "predict", "n_levels": len(profile.pressure_dbar),
                  "anomaly_score": round(score, 4), "flag": "suspect" if suspect else "ok",
                  "latency_ms": round(latency, 2),
                  "registry_version": state["card"]["registry_version"], "features": feats}
        line = json.dumps(record)
        logger.info(line)
        with open(log_path, "a", encoding="utf-8") as fh:
            fh.write(line + "\n")
        return {"request_id": request_id, "flag": record["flag"],
                "anomaly_score": round(score, 4), "threshold": round(model.threshold, 4),
                "model": {"name": state["card"]["name"], "family": model.kind,
                          "registry_version": state["card"]["registry_version"]},
                "checks": {k: round(v, 5) for k, v in feats.items()},
                "latency_ms": round(latency, 2)}

    @app.get("/metrics", response_class=PlainTextResponse)
    def metrics():
        c = counters
        return (f"qc_requests_total {c.requests}\nqc_errors_total {c.errors}\n"
                f"qc_flagged_total {c.flagged}\nqc_request_latency_ms_sum {c.latency_sum_ms:.2f}\n")

    return app


app = create_app()
