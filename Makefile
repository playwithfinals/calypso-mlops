# Short names for the commands used in the report and demo.
PY ?= python

install:     ## create a virtual environment and install everything
	$(PY) -m venv .venv && .venv/bin/pip install -r requirements-mlops.txt

data:        ## rebuild the QC dataset from the 100 real profiles
	$(PY) -m mlops.data

validate:    ## data checks used by CI
	$(PY) -m mlops.data --validate

train:       ## search, train, evaluate, track in MLflow, register if the gate passes
	$(PY) -m mlops.train

test:
	$(PY) -m pytest

lint:
	$(PY) -m ruff check mlops tests

serve:       ## run the API on http://127.0.0.1:8000/docs
	$(PY) -m uvicorn mlops.serve:app --port 8000

traffic:     ## send 60 profiles to the running API
	$(PY) -m mlops.simulate --n 60

drift:       ## drift check on the inference log
	$(PY) -m mlops.monitor

mlflow-ui:   ## http://127.0.0.1:5000
	$(PY) -m mlflow ui --backend-store-uri sqlite:///mlflow.db --port 5000

docker:
	docker build -t calypso-qc . && docker run --rm -p 8000:8000 calypso-qc

.PHONY: install data validate train test lint serve traffic drift mlflow-ui docker
