"""Writes src/calypso/site/pdfFonts.json: LaTeX's font, Latin Modern Roman, cut
down to the letters the PDF report uses. Run by hand, after changing CHARS:
    pip install fonttools brotli
    python pipeline/make_pdf_fonts.py
Latin Modern is under the GUST Font License, which allows this.
"""
import base64
import json
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).parent.parent
# Each letter's code in the PDF is its place in this list, plus 32.
CHARS = "".join(map(chr, range(32, 127))) + "°³²·×µé–’‘“”−…"

fonts = {}
for key, name in {"F1": "regular", "F2": "bold", "F3": "italic"}.items():
    font = TTFont(ROOT / f"public/fonts/lmroman10-{name}.woff2")
    cmap = font.getBestCmap()
    options = subset.Options(glyph_names=True, desubroutinize=True, layout_features=[], notdef_outline=True)
    cutter = subset.Subsetter(options)
    cutter.populate(text=CHARS)
    cutter.subset(font)
    head, hhea = font["head"], font["hhea"]
    fonts[key] = {
        "name": f"CALYPS+LMRoman10-{name.title()}",
        "box": [head.xMin, head.yMin, head.xMax, head.yMax],
        "up": hhea.ascent,
        "down": hhea.descent,
        "slant": font["post"].italicAngle,
        "glyphs": [cmap[ord(c)] for c in CHARS],
        "widths": [font["hmtx"][cmap[ord(c)]][0] for c in CHARS],
        "cff": base64.b64encode(font.getTableData("CFF ")).decode(),
    }
out = ROOT / "src/calypso/site/pdfFonts.json"
out.write_text(json.dumps({"chars": CHARS, "fonts": fonts}, ensure_ascii=False), encoding="utf-8")
print(out.stat().st_size, "bytes")
