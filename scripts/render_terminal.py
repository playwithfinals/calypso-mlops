"""Turn text (a file, or the output of a command) into a terminal-style PNG for slides and reports.

    python scripts/render_terminal.py reports/evidence/pytest.txt reports/evidence/pytest.png
    python scripts/render_terminal.py --cmd "git log --graph --oneline --all" git_log.png

The picture is the real output, unedited; only long lines are cut at --cols.
"""

import argparse
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf",
         "/System/Library/Fonts/Menlo.ttc", "C:/Windows/Fonts/consola.ttf"]


def font(size):
    for f in FONTS:
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            continue
    return ImageFont.load_default()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("src", nargs="?")
    ap.add_argument("out")
    ap.add_argument("--cmd")
    ap.add_argument("--cols", type=int, default=100)
    ap.add_argument("--max-lines", type=int, default=40)
    ap.add_argument("--size", type=int, default=20)
    a = ap.parse_args()
    text = (subprocess.run(a.cmd, shell=True, capture_output=True, text=True).stdout
            if a.cmd else open(a.src, encoding="utf-8").read())
    lines = [ln[: a.cols] for ln in text.rstrip().splitlines()][: a.max_lines]
    if a.cmd:
        lines = [f"$ {a.cmd}", *lines]
    f = font(a.size)
    w = int(f.getlength("M") * max(len(ln) for ln in lines)) + 40
    h = int(a.size * 1.45) * len(lines) + 32
    im = Image.new("RGB", (w, h), "#14202b")
    d = ImageDraw.Draw(im)
    for i, ln in enumerate(lines):
        color = "#9fd3c7" if ln.startswith("$") else "#e8eef2"
        if "PASSED" in ln or "passed" in ln or "ok" == ln.strip()[-2:]:
            color = "#8fe3a1"
        if "drift" in ln.lower() and "PSI" in ln or "FAILED" in ln:
            color = "#ffb27a"
        d.text((20, 16 + i * int(a.size * 1.45)), ln, font=f, fill=color)
    im.save(a.out)
    return 0


if __name__ == "__main__":
    sys.exit(main())
