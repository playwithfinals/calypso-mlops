"""
A SHA-256 fingerprint of the float data the site ships, so anyone can
check the bundled dataset is exactly what the pipeline wrote.

The hash covers the "floats" list only, serialized canonically (sorted
keys, no extra whitespace), so it doesn't depend on file formatting.

  python fingerprint.py            verify: recompute and compare (exit 1 on mismatch)
  python fingerprint.py --stamp    write the fingerprint into the file
"""
import hashlib
import json
import sys
from pathlib import Path

DATA = Path(__file__).parent.parent / "src" / "calypso" / "data" / "argo_sample.json"


def fingerprint(floats):
    canonical = json.dumps(floats, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def main(argv):
    path = DATA
    doc = json.loads(path.read_text(encoding="utf-8"))
    computed = fingerprint(doc["floats"])

    if "--stamp" in argv:
        doc["sha256"] = computed
        path.write_text(json.dumps(doc, separators=(",", ":")) + "\n", encoding="utf-8")
        print(f"stamped {path.name}: sha256 {computed}")
        return 0

    stored = doc.get("sha256")
    if stored is None:
        print(f"no fingerprint stored; computed sha256 {computed}")
        return 1
    if stored != computed:
        print(f"MISMATCH: stored {stored}\n          computed {computed}")
        return 1
    print(f"ok: {len(doc['floats'])} floats match check code {computed[:8]} (sha256 {computed})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
