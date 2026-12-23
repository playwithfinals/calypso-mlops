# Calypso QC service. Build:  docker build -t calypso-qc .
# Run:                        docker run -p 8000:8000 calypso-qc
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

WORKDIR /app
COPY requirements-serve.txt .
RUN pip install -r requirements-serve.txt

# Only what the service needs: code, config, the released model, and the bundled data used by mlops.config
COPY mlops/ mlops/
COPY configs/ configs/
COPY models/ models/
COPY src/calypso/data/argo_sample.json src/calypso/data/argo_sample.json

RUN useradd --create-home --uid 10001 qc && mkdir -p logs && chown -R qc /app
USER qc

# Secrets are never baked in: pass QC_API_KEY at run time (-e QC_API_KEY=...)
ENV QC_MODEL_PATH=/app/models/qc_model.joblib QC_LOG_PATH=/app/logs/inference.jsonl

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3)"
CMD ["sh", "-c", "uvicorn mlops.serve:app --host 0.0.0.0 --port ${PORT:-8000}"]
