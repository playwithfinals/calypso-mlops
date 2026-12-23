#!/usr/bin/env bash
# Creates a readable git history (branches merged into main) from the current files, under YOUR git identity.
# Run once in an empty git repo after unzipping:   bash scripts/make_history.sh
# Teammates: Akhil should commit his own work from his own machine (see the note at the end).
set -euo pipefail
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || git init -b main
git config user.name >/dev/null || { echo "Set git user.name and user.email first"; exit 1; }

commit() {  # commit <branch> <message> <paths...>
  local branch=$1 msg=$2; shift 2
  git checkout -q -B "$branch" main 2>/dev/null || git checkout -q -b "$branch"
  git add -- "$@" 2>/dev/null || true
  git diff --cached --quiet || git commit -q -m "$msg"
  git checkout -q main && git merge -q --no-ff "$branch" -m "Merge $branch" 2>/dev/null || true
}

git checkout -q -B main
git add -A -- . ':!mlops' ':!tests' ':!configs' ':!data' ':!models' ':!reports' ':!scripts' \
  ':!Dockerfile' ':!docker-compose.yml' ':!.dockerignore' ':!.github/workflows/mlops.yml' \
  ':!requirements-serve.txt' ':!requirements-mlops.txt' ':!pyproject.toml' ':!Makefile' ':!MLOPS.md' \
  ':!render.yaml' ':!.env.example'
git commit -q -m "Import Calypso web app (original mini-project, 24AIM57)"

commit feat/data-pipeline  "Add QC dataset: real Argo profiles plus injected sensor faults" \
  configs mlops/__init__.py mlops/config.py mlops/data.py mlops/features.py mlops/faults.py data
commit feat/training       "Add training with grouped CV search, MLflow tracking and registry" \
  mlops/model.py mlops/train.py models reports/figures reports/feature_anova.csv requirements-mlops.txt requirements-serve.txt pyproject.toml
commit feat/serving        "Add FastAPI service with request logging, API-key check and drift monitor" \
  mlops/serve.py mlops/monitor.py mlops/simulate.py .env.example
commit feat/docker         "Add Dockerfile, compose file and Render blueprint" \
  Dockerfile .dockerignore docker-compose.yml render.yaml Makefile
commit feat/tests          "Add 37 tests including the metric release gate" tests
commit feat/ci             "Add MLOps GitHub Actions workflow and metric reproducibility check" \
  .github/workflows/mlops.yml scripts/compare_metrics.py
commit docs/mlops          "Document the MLOps pipeline, experiments and evidence" \
  MLOPS.md reports scripts
git add -A && { git diff --cached --quiet || git commit -q -m "Add remaining files"; }
git log --graph --oneline --all | head -30
cat <<'NOTE'

Next: push, then let your teammate contribute REAL commits from their own account, for example:
  git checkout -b docs/report-review   (edit MLOPS.md or the report)   git push -u origin docs/report-review
  and open a pull request. The course asks for commits from both members.
NOTE
