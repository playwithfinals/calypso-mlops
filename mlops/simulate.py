"""Send realistic traffic to a running service so the logs and drift check have data.

    python -m mlops.simulate --n 60                 # normal profiles
    python -m mlops.simulate --n 60 --fouled 0.25   # every salinity lowered by 0.25 (a drifting sensor)
"""

import argparse
import json
import time
import urllib.error
import urllib.request

from mlops.config import ROOT, load_config


def post(url: str, body: dict, key: str | None, retries: int = 4):
    """POST with retry and exponential backoff on connection errors."""
    data = json.dumps(body).encode()
    headers = {"Content-Type": "application/json", **({"X-API-Key": key} if key else {})}
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, data=data, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=10) as r:
                return json.loads(r.read())
        except urllib.error.HTTPError:
            raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == retries - 1:
                raise
            time.sleep(0.5 * 2**attempt)


def main(argv=None) -> int:
    import os
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--url", default="http://127.0.0.1:8000")
    ap.add_argument("--n", type=int, default=60)
    ap.add_argument("--fouled", type=float, default=0.0)
    args = ap.parse_args(argv)
    cfg = load_config()
    floats = json.loads((ROOT / cfg["data"]["source"]).read_text())["floats"]
    key = os.environ.get("QC_API_KEY")
    flagged = 0
    for i in range(args.n):
        f = floats[i % len(floats)]
        body = {"lat": f["lat"], "lon": f["lon"], "pressure_dbar": f["pressure_dbar"],
                "temperature_c": f["temperature_c"],
                "salinity_psu": [s - args.fouled for s in f["salinity_psu"]]}
        flagged += post(args.url + "/predict", body, key)["flag"] == "suspect"
    print(f"sent {args.n} profiles, {flagged} flagged suspect")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
