"""
Makes the site's science figures from the bundled float data
(src/calypso/data/argo_sample.json) and writes them to public/figures/.

  fig2-profiles.svg   temperature and salinity against pressure, every float
  fig3-ts.svg         T-S diagram with potential density contours
  fig4-sst-lat.svg    surface temperature against latitude, with a fit

Seawater properties use TEOS-10 through GSW-Python (the standard since 2010):
Absolute Salinity, Conservative Temperature and potential density
(sigma0, referenced to 0 dbar). The data are adjusted values where available and
only QC flags 1-2, as written by scripts/build-floats.ts.
Colours match the map: each float is coloured by its surface temperature.

  python make_figures.py
"""
import json
from pathlib import Path

import gsw
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from matplotlib.colors import LinearSegmentedColormap, Normalize  # noqa: E402

ROOT = Path(__file__).parent.parent
DATA = ROOT / "src" / "calypso" / "data" / "argo_sample.json"
OUT = ROOT / "public" / "figures"

# Site palette (src/calypso/theme.js); the map colours floats from 5 to 30 C.
INK, PAPER, GRID = "#123C3A", "#FFFFFF", "#D9E3E2"
TEMP_CMAP = LinearSegmentedColormap.from_list("calypso", ["#2E6F95", "#E2764F"])
TEMP_NORM = Normalize(5, 30)

plt.rcParams.update({
    "font.family": "sans-serif",
    "font.sans-serif": ["Inter", "Helvetica Neue", "Arial", "DejaVu Sans"],
    "font.size": 10,
    "svg.fonttype": "none",  # real text in the SVG, not outlines
    "axes.edgecolor": INK, "axes.labelcolor": INK, "text.color": INK,
    "xtick.color": INK, "ytick.color": INK,
    "axes.grid": True, "grid.color": GRID, "grid.linewidth": 0.6,
    "axes.spines.top": False, "axes.spines.right": False,
    "figure.facecolor": PAPER, "axes.facecolor": PAPER,
    "svg.hashsalt": "calypso",  # stable ids, so unchanged figures give unchanged files
})


def load():
    doc = json.loads(DATA.read_text(encoding="utf-8"))
    floats = []
    for f in doc["floats"]:
        p = np.asarray(f["pressure_dbar"], float)
        t = np.asarray(f["temperature_c"], float)
        sp = np.asarray(f["salinity_psu"], float)
        ok = np.isfinite(p) & np.isfinite(t) & np.isfinite(sp)
        p, t, sp = p[ok], t[ok], sp[ok]
        if len(p) < 2:
            continue
        # Drawing only: at most ~250 points per float (Fig. 4 uses the
        # surface reading, which is always kept).
        n_readings = len(p)
        keep = np.unique(np.r_[np.arange(0, len(p), max(1, len(p) // 250)), len(p) - 1])
        p, t, sp = p[keep], t[keep], sp[keep]
        sa = gsw.SA_from_SP(sp, p, f["lon"], f["lat"])
        ct = gsw.CT_from_t(sa, t, p)
        floats.append({"wmo": f["wmo"], "lat": f["lat"], "lon": f["lon"], "time": f["time"][:10],
                       "p": p, "t": t, "sa": sa, "ct": ct, "sst": t[0], "n": n_readings})
    return doc, floats


def footer(fig, doc, floats):
    n = sum(f["n"] for f in floats)
    fig.text(0.01, 0.01, f"Argo data, {doc.get('source', 'Argo')}, snapshot {doc.get('generated_at', '?')} · "
             f"{len(floats)} floats, {n:,} readings · TEOS-10 (GSW)",
             fontsize=8, alpha=0.6, ha="left", va="bottom")


def colorbar(fig, ax):
    sm = plt.cm.ScalarMappable(norm=TEMP_NORM, cmap=TEMP_CMAP)
    cb = fig.colorbar(sm, ax=ax, pad=0.02, fraction=0.04)
    cb.set_label("Surface temperature (°C)")
    cb.outline.set_visible(False)


def fig_profiles(doc, floats):
    fig, axes = plt.subplots(1, 2, figsize=(9, 5.6), sharey=True)
    for f in sorted(floats, key=lambda f: f["sst"]):
        c = TEMP_CMAP(TEMP_NORM(f["sst"]))
        axes[0].plot(f["ct"], f["p"], color=c, lw=1.1, alpha=0.9)
        axes[1].plot(f["sa"], f["p"], color=c, lw=1.1, alpha=0.9)
    axes[0].set_xlabel("Conservative Temperature, Θ (°C)")
    axes[1].set_xlabel("Absolute Salinity, S$_A$ (g/kg)")
    axes[0].set_ylabel("Sea pressure (dbar)")
    axes[0].set_ylim(2050, 0)
    axes[0].set_title("Temperature", loc="left", fontsize=11)
    axes[1].set_title("Salinity", loc="left", fontsize=11)
    colorbar(fig, axes)
    footer(fig, doc, floats)
    fig.subplots_adjust(left=0.09, right=0.88, bottom=0.14, top=0.92, wspace=0.08)
    return fig


def fig_ts(doc, floats):
    fig, ax = plt.subplots(figsize=(7.4, 6))
    sa_all = np.concatenate([f["sa"] for f in floats])
    ct_all = np.concatenate([f["ct"] for f in floats])
    pad_s, pad_t = 0.15, 0.8
    s_lo, s_hi = sa_all.min() - pad_s, sa_all.max() + pad_s
    t_lo, t_hi = ct_all.min() - pad_t, ct_all.max() + pad_t
    sg, tg = np.meshgrid(np.linspace(s_lo, s_hi, 200), np.linspace(t_lo, t_hi, 200))
    sig = gsw.sigma0(sg, tg)
    levels = np.arange(np.floor(sig.min()), np.ceil(sig.max()) + 0.5, 0.5)
    cs = ax.contour(sg, tg, sig, levels=levels, colors="#8AA3A1", linewidths=0.6, linestyles="--")
    for label in ax.clabel(cs, levels=levels[::2], fmt="%.1f", fontsize=8, inline_spacing=2):
        label.set_bbox({"facecolor": PAPER, "edgecolor": "none", "pad": 1})
    for f in sorted(floats, key=lambda f: f["sst"]):
        ax.plot(f["sa"], f["ct"], color=TEMP_CMAP(TEMP_NORM(f["sst"])), lw=1.1, alpha=0.9)
    ax.set_xlim(s_lo, s_hi)
    ax.set_ylim(t_lo, t_hi)
    ax.set_xlabel("Absolute Salinity, S$_A$ (g/kg)")
    ax.set_ylabel("Conservative Temperature, Θ (°C)")
    ax.set_title(r"Dashed lines: potential density $\sigma_0$ (kg/m$^3$ $-$ 1000)", loc="left", fontsize=9, alpha=0.75)
    ax.grid(False)
    colorbar(fig, ax)
    footer(fig, doc, floats)
    fig.subplots_adjust(left=0.11, right=0.9, bottom=0.13, top=0.93)
    return fig


def fig_sst_lat(doc, floats):
    lat = np.array([f["lat"] for f in floats])
    sst = np.array([f["sst"] for f in floats])
    x = np.abs(lat)
    slope, icept = np.polyfit(x, sst, 1)
    pred = icept + slope * x
    r2 = 1 - np.sum((sst - pred) ** 2) / np.sum((sst - sst.mean()) ** 2)
    # 95% band from 5,000 bootstrap refits (fixed seed, so reruns match).
    rng = np.random.default_rng(0)
    # The fit is only drawn across the latitudes it was fitted on.
    xs = np.linspace(x.min(), x.max(), 100)
    fits, slopes = [], []
    for _ in range(5000):
        i = rng.integers(0, len(x), len(x))
        if np.ptp(x[i]) == 0:
            continue
        b, a = np.polyfit(x[i], sst[i], 1)
        fits.append(a + b * xs)
        slopes.append(b)
    lo, hi = np.percentile(fits, [2.5, 97.5], axis=0)
    s_lo, s_hi = np.percentile(slopes, [2.5, 97.5])

    fig, ax = plt.subplots(figsize=(7.4, 4.8))
    ax.fill_between(xs, lo, hi, color=INK, alpha=0.08, lw=0, label="95% bootstrap band")
    ax.plot(xs, icept + slope * xs, color=INK, lw=1.4, label="Least-squares fit")
    ax.scatter(x, sst, c=sst, cmap=TEMP_CMAP, norm=TEMP_NORM, s=46, edgecolor=INK, linewidth=0.6, zorder=3)
    ax.scatter([], [], color="#8A8F8E", s=46, edgecolor=INK, linewidth=0.6, label="One float (latest profile)")
    ax.set_xlabel("Distance from the equator, |latitude| (°)")
    ax.set_ylabel("Surface temperature, in situ (°C)")
    ax.set_xlim(max(0, x.min() - 6), x.max() + 6)
    ax.set_ylim(min(-3, sst.min() - 2), max(32, sst.max() + 2))
    ax.text(0.98, 0.95,
            f"slope {slope:.2f} °C per degree of latitude (95% CI {s_lo:.2f} to {s_hi:.2f})\n"
            f"R² = {r2:.2f}, n = {len(x)} floats",
            transform=ax.transAxes, ha="right", va="top", fontsize=9)
    ax.legend(loc="lower left", frameon=False, fontsize=8)
    footer(fig, doc, floats)
    fig.subplots_adjust(left=0.1, right=0.97, bottom=0.16, top=0.96)
    return fig, {"slope": slope, "ci": (s_lo, s_hi), "r2": r2, "n": len(x)}


def main(preview=None):
    doc, floats = load()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fig in [("fig2-profiles.svg", fig_profiles(doc, floats)), ("fig3-ts.svg", fig_ts(doc, floats))]:
        fig.savefig(OUT / name, metadata={"Date": None})
        plt.close(fig)
    fig, stats = fig_sst_lat(doc, floats)
    fig.savefig(OUT / "fig4-sst-lat.svg", metadata={"Date": None})
    plt.close(fig)
    if preview:  # PNG copies for checking by eye
        for i, fig in enumerate((fig_profiles(doc, floats), fig_ts(doc, floats), fig_sst_lat(doc, floats)[0]), 2):
            fig.savefig(Path(preview) / f"fig{i}.png", dpi=110)
            plt.close(fig)
    print(f"wrote 3 figures to {OUT} from {len(floats)} floats; "
          f"SST slope {stats['slope']:.3f} C/deg, R2 {stats['r2']:.2f}")


if __name__ == "__main__":
    import sys
    main(sys.argv[2] if len(sys.argv) > 2 and sys.argv[1] == "--preview" else None)
