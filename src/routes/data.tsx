import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect } from "react";

import { MapWindow } from "@/calypso/MapParts";
import { Footer } from "@/calypso/Footer";
import { bootDataPage } from "@/calypso/site/dataPage";

const TITLE = "Download data: calypso";
const DESCRIPTION =
  "Download what 100 Argo ocean floats measured: a report with graphs (PDF) or the readings (CSV).";

export const Route = createFileRoute("/data")({
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: TITLE },
      { name: "twitter:description", content: DESCRIPTION },
    ],
  }),
  component: DataPage,
});

function DataPage() {
  // The map, the list and the card are DOM modules, like the rest of the site.
  useEffect(() => bootDataPage(), []);

  return (
    <main className="oa-data-page">
      <nav className="oa-topnav oa-topnav-visible" aria-label="Site">
        <Link className="oa-topnav-brand" to="/">
          <em>calypso</em>
        </Link>
        <div className="oa-topnav-links">
          <Link to="/">Home</Link>
        </div>
      </nav>

      <section className="oa-section oa-atlas-section">
        <div className="oa-split oa-split-top">
          <div className="oa-atlas-head">
            <span className="oa-eyebrow">THE DATA</span>
            <h1>Take some ocean home</h1>
            <p>Pick a float, then download a report about it or its readings.</p>
          </div>
          <div className="oa-split-pic">
            <MapWindow />
          </div>
        </div>

        {/* The floats in a list, and beside it the picked one with what
            you can take (site/download.js). */}
        <div className="oa-pick">
          <div className="oa-pick-list">
            <form id="oa-find" className="oa-find" role="search">
              <input
                type="search"
                placeholder="Search a sea or a number"
                aria-label="Find floats by sea, ocean or float number"
                autoComplete="off"
                enterKeyHint="search"
              />
              <p id="oa-found" aria-live="polite"></p>
            </form>
            <ul id="oa-list" aria-label="The floats, newest dive first"></ul>
          </div>
          <div id="oa-take" className="oa-take"></div>
        </div>

        <div className="oa-data">
          <details className="oa-fold">
            <summary>New to this? Draw your first ocean graph</summary>
            <ol>
              <li>Pick a float above and save its data (CSV).</li>
              <li>
                Open the file in Google Sheets or Excel. The first lines start with # and say what
                everything means. Your data starts below them.
              </li>
              <li>
                Select the first two columns, pressure and temperature, and insert a scatter chart.
              </li>
              <li>
                Left is the surface, right is the deep: 1 dbar is about 1 metre. Where the
                temperature changes fastest is called the thermocline.
              </li>
              <li>
                Now do the same with a float near the equator and one near Iceland. What is
                different, and where do they start to look alike?
              </li>
            </ol>
          </details>

          <p className="oa-data-foot">
            Not for navigation or safety. Data from{" "}
            <a href="https://doi.org/10.17882/42182" target="_blank" rel="noopener">
              Argo
            </a>
            , free for everyone.
          </p>
        </div>
      </section>
      <Footer />
    </main>
  );
}
