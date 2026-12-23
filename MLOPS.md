# Calypso MLOps (course 24AIM54)

An MLOps pipeline added to the Calypso project. It trains a model that flags Argo float profiles whose
sensor readings look faulty, tracks every experiment, gates the release on metrics, serves the model as
an API in Docker, logs each request and watches for drift.

**Project type (slide 1): A, full pipeline on the existing mini-project.** Real data (100 Argo profiles),
with synthetic sensor faults injected to create labels (1,500 instances).

## Run it (no accounts, no keys)

```bash
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements-mlops.txt
make train        # builds data, searches 16 configs, evaluates, tracks in MLflow, registers if the gate passes
make test         # 37 tests, including the release gate
make serve        # API on http://127.0.0.1:8000/docs
```

In a second terminal: `make traffic` (sends 60 profiles), then `make drift`.
Tracking UI: `make mlflow-ui` then open http://127.0.0.1:5000.
Container: `docker compose up --build`, same API on port 8000.

## Where each course item lives

| Item | Where |
|---|---|
| Data source, preprocessing, fault injection | `mlops/data.py`, `mlops/features.py`, `mlops/faults.py`, `configs/mlops.yaml` |
| Dependencies, one-click launch | `requirements-*.txt` (pinned), `Dockerfile`, `docker-compose.yml`, `Makefile` |
| Secrets | `QC_API_KEY` read from the environment in `mlops/serve.py`; `.env.example`; CI secret scan |
| Experiment tracking, model registry | `mlops/train.py` (MLflow, `calypso-qc` model, alias `champion`) |
| Data and model versioning | `data/qc_dataset.csv.sha256`, `models/model_card.json` (data hash, model hash, git commit) |
| Tests | `tests/mlops/` (37 tests) |
| CI | `.github/workflows/mlops.yml` |
| Deployment | `mlops/serve.py`, `Dockerfile`, `render.yaml` |
| Logging and monitoring | `logs/inference.jsonl`, `/metrics`, `mlops/monitor.py` (PSI drift) |
| Evidence | `reports/evidence/`, `reports/screenshots/` |

## Honest limits

Labels are injected faults, so the scores show the model finds *these* faults, not every real sensor
problem. Small salinity offsets (drift) are the hardest case (recall 0.55). See `reports/experiment_log.md`.

Data: Argo float programme (https://argo.ucsd.edu), freely available. Libraries: scikit-learn, MLflow,
FastAPI, GSW (TEOS-10), pytest, ruff.
