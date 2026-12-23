import { Link, createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { bootCalypso } from "@/calypso/boot";
import { MapWindow } from "@/calypso/MapParts";
import { Footer } from "@/calypso/Footer";

const TITLE = "calypso: provenance-aware exploration of the Argo float network";
const DESCRIPTION =
  "An interactive map of 100 Argo ocean floats. See what each one measured, where it drifted, and where every number came from.";

export const Route = createFileRoute("/")({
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
  component: CalypsoPage,
});

// Sticky nav: section id + label, in reading order. `short` is what
// phones show, so they all fit without scrolling.
const NAV: Array<{ id: string; label: string; short: string }> = [
  { id: "oa-atlas", label: "Map", short: "Map" },
  { id: "oa-mechanism", label: "How a float works", short: "Floats" },
  { id: "oa-impact", label: "Why it matters", short: "Why" },
  { id: "oa-how", label: "Methods", short: "Methods" },
];

function useStickyNav() {
  const [visible, setVisible] = useState(false);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const hero = document.getElementById("oa-threshold");

    // Show the bar once the hero has mostly scrolled out of view.
    const onScroll = () => {
      const limit = hero ? hero.offsetHeight - 120 : 400;
      setVisible(window.scrollY > limit);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    // Highlight whichever section is in the middle of the screen.
    const sections = NAV.map((n) => document.getElementById(n.id)).filter(
      (el): el is HTMLElement => !!el,
    );
    const observer =
      typeof IntersectionObserver === "undefined"
        ? null
        : new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                if (entry.isIntersecting) setActive(entry.target.id);
              }
            },
            { rootMargin: "-45% 0px -50% 0px", threshold: 0 },
          );
    sections.forEach((s) => observer?.observe(s));

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer?.disconnect();
    };
  }, []);

  return { visible, active };
}

function CalypsoPage() {
  // The map, panel and scroll animation are the original
  // DOM modules; they attach to this markup once it is in the browser.
  useEffect(() => bootCalypso(), []);

  const { visible, active } = useStickyNav();

  return (
    <>
      <nav
        className={`oa-topnav${visible ? " oa-topnav-visible" : ""}`}
        aria-label="Sections"
        aria-hidden={!visible}
      >
        <a className="oa-topnav-brand" href="#oa-threshold" tabIndex={visible ? 0 : -1}>
          <em>calypso</em>
        </a>
        <div className="oa-topnav-links">
          {NAV.map((n) => (
            <a
              key={n.id}
              href={`#${n.id}`}
              tabIndex={visible ? 0 : -1}
              className={active === n.id ? "is-active" : undefined}
              aria-current={active === n.id ? "true" : undefined}
            >
              <span className="oa-nav-long">{n.label}</span>
              <span className="oa-nav-short" aria-hidden="true">
                {n.short}
              </span>
            </a>
          ))}
          <Link to="/data" tabIndex={visible ? 0 : -1}>
            <span className="oa-nav-long">Download data</span>
            <span className="oa-nav-short" aria-hidden="true">
              Data
            </span>
          </Link>
        </div>
      </nav>

      <header id="oa-threshold" className="oa-hero">
        <div className="oa-hero-sea" aria-hidden="true">
          <svg viewBox="0 0 1200 400" preserveAspectRatio="none">
            <path
              className="oa-wave oa-wave-1"
              d="M0 260 Q150 230 300 260 T600 260 T900 260 T1200 260 V400 H0Z"
            />
            <path
              className="oa-wave oa-wave-2"
              d="M0 300 Q150 275 300 300 T600 300 T900 300 T1200 300 V400 H0Z"
            />
            <path
              className="oa-wave oa-wave-3"
              d="M0 340 Q150 320 300 340 T600 340 T900 340 T1200 340 V400 H0Z"
            />
          </svg>
        </div>
        <div className="oa-hero-inner oa-hero-grid">
          <div className="oa-hero-text">
            <p className="oa-hero-kicker">
              <span className="oa-hero-dot" aria-hidden="true"></span>
              Research project, junior year, Fall 2026
            </p>
            <h1 className="oa-hero-title">
              <em>calypso</em>
              <span className="oa-hero-sub">
                Provenance-aware exploration of the global Argo float network
              </span>
            </h1>
            <p className="oa-hero-lede">
              Thousands of small robots drift through the ocean. Every ten days each one sinks to
              2,000 metres, rises back up measuring the water, and sends home what it found. This is
              a map of 100 of them, built only from what they measured, with the source of every
              number one click away.
            </p>
            <nav className="oa-pills" aria-label="Project links">
              <a className="oa-pill" href="/calypso-paper.pdf" target="_blank" rel="noopener">
                Paper (draft) &#8599;
              </a>
              <a
                className="oa-pill"
                href="https://github.com/playwithfinals/calypsofall2026"
                target="_blank"
                rel="noopener"
              >
                Code &#8599;
              </a>
              <a
                className="oa-pill"
                href="https://argo.ucsd.edu/data/"
                target="_blank"
                rel="noopener"
              >
                Data &#8599;
              </a>
              <button id="oa-dive-in" className="oa-pill oa-pill-solid">
                Open the map &#8595;
              </button>
            </nav>
          </div>
          <figure className="oa-hero-portrait">
            <img
              src="/images/calypso.jpg"
              alt="Calypso, painted by Jan Styka"
              width={531}
              height={635}
              fetchPriority="high"
            />
            <figcaption>
              <a
                href="https://en.wikipedia.org/wiki/Calypso_(mythology)"
                target="_blank"
                rel="noopener"
              >
                <em>Calypso</em>
              </a>
              ,{" "}
              <a href="https://en.wikipedia.org/wiki/Jan_Styka" target="_blank" rel="noopener">
                Jan Styka
              </a>
              . She who conceals.
            </figcaption>
          </figure>
        </div>
      </header>

      {/* Abstract: the whole project in short, before anything else. */}
      <section id="oa-orientation" className="oa-section oa-abstract">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">ABSTRACT</span>
          <p className="oa-abstract-lede">
            Argo is a fleet of robotic floats measuring how warm and how salty the top 2,000 metres
            of the ocean are. The data are free, but hard to read unless you are an oceanographer.
            This site puts 100 of them on a map. Pick a float to see what it measured on its way up,
            replay where it drifted over the past few months, or ask it a question. Answers use only
            that float&rsquo;s own numbers, and every number shows where it came from.
          </p>
          <p className="oa-abstract-aside">
            New to Argo? <a href="#oa-mechanism">See how a float works</a>.
          </p>
        </div>
      </section>

      <section id="oa-atlas" className="oa-section oa-atlas-section oa-screen">
        <div className="oa-atlas-head">
          <span className="oa-eyebrow">THE MAP</span>
          <h2>Argo floats around the world</h2>
        </div>
        <div className="oa-split oa-split-map">
          <div className="oa-atlas-head oa-split-text">
            <p>
              Each dot is a float, sitting where it last came up. Blue ones found cold water at the
              surface, orange ones warm. The ones that reported recently bob a little faster. Click
              a dot to see what it measured, and click any number to see where it came from. Drag to
              move around, scroll to zoom, and use the corner button for full screen.
            </p>
            <p>
              The map shows 100 of the roughly 3,800 floats Argo has at work, picked by chance.
              Every dot carries its whole dive, often close to a thousand readings.
            </p>
          </div>
          <div className="oa-split-pic">
            <MapWindow />
          </div>
        </div>
        {/* About this data: small numbers under the map, each clickable. */}
        <dl id="oa-stats" className="oa-stats oa-stats-under"></dl>
      </section>

      <section id="oa-mechanism" className="oa-section oa-screen">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">HOW A FLOAT WORKS</span>
          <h2>How a float sinks and rises</h2>
          <div className="oa-split oa-split-cycle">
            <div className="oa-split-text">
              <p>
                A float has no engine and no propeller. Inside is a battery, a pump and a tank of
                oil. Outside is a bag, called a bladder, about the size of a large grapefruit. Pump
                the oil out into the bag and the float gets a little bigger without getting heavier,
                so it rises. Pump it back in and the float shrinks, gets denser than the water, and
                sinks.
              </p>
              <p>
                Every ten days it does the same loop. It sinks to about 1,000 metres and drifts
                there for nine days. Then it drops to 2,000 metres and slowly rises, measuring the
                water&rsquo;s temperature, its saltiness (salinity, worked out from how well the
                water conducts electricity) and the pressure, which tells it how deep it is. One
                trip up is called a <em>profile</em>. At the surface it sends the profile home by
                satellite, then sinks again.
              </p>
              <p className="oa-citations">
                Source:{" "}
                <a href="https://argo.ucsd.edu/how-do-floats-work/" target="_blank" rel="noopener">
                  How Do Floats Work, the Argo Program (Scripps/UCSD)
                </a>
                .
              </p>
            </div>
            <figure className="oa-plate">
              <div id="oa-cycle-anim" className="oa-cycle-anim"></div>
              <figcaption>
                The ten-day loop; tap the figure to pause or play it. As the float rises it measures
                temperature and salinity, drawn in on the right. This is a drawing: the two curves
                have the usual shapes and aren&rsquo;t one float&rsquo;s readings. Based on the Argo
                cycle diagram by Thomas Haessig.
                <span className="oa-phone-only"> Swipe the figure sideways to see all of it.</span>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section id="oa-videos" className="oa-section oa-screen">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">VIDEOS</span>
          <h2>Two videos about Argo floats</h2>
          <div id="oa-video-mount" className="oa-video-grid"></div>
        </div>
      </section>

      <section id="oa-impact" className="oa-section oa-screen">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">WHY IT MATTERS</span>
          <h2>One profile is a snapshot</h2>
          <div className="oa-split oa-split-impact">
            <div className="oa-split-text">
              <p>
                A single profile tells you about one spot on one day. Put thousands together, every
                ten days since the early 2000s, and you can watch the ocean change, including how
                much heat it is soaking up.
              </p>
              <p>
                The ocean has taken in about 90% of the extra heat from global warming (
                <a
                  href="https://science.nasa.gov/earth/explore/earth-indicators/ocean-warming/"
                  target="_blank"
                  rel="noopener"
                >
                  NASA
                </a>
                ). Warm water takes up more room, so the sea rises. Satellites only see the surface.
                Floats measure what is underneath.
              </p>
            </div>
            <figure className="oa-plate">
              <a href="/images/argo_env_impact.png" target="_blank" rel="noopener" tabIndex={-1}>
                <img
                  src="/images/argo_env_impact.png"
                  alt="Infographic on the environmental impacts of Argo floats, from manufacturing and deployment to the end of a float's life on the seafloor"
                  loading="lazy"
                  width={1920}
                  height={1408}
                />
              </a>
              <figcaption>
                The other side: what a float costs the ocean, from the factory to the seafloor.
                Infographic by Euro-Argo ERIC (infographics: Thomas Haessig).{" "}
                <a href="/images/argo_env_impact.png" target="_blank" rel="noopener">
                  See it full size
                </a>
              </figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section id="oa-background" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">THE PROGRAM</span>
          <h2>A fleet shared by everyone</h2>
          <p>
            Argo is run by many countries together. About 3,800 floats are out there at any time,
            each measuring down to 2,000 metres (
            <a href="https://sealevel.nasa.gov/missions/argo" target="_blank" rel="noopener">
              NASA Sea Level
            </a>
            ). The first ones went in the water in 2000, and most of what they measure is public
            within 12 to 24 hours (
            <a
              href="https://argo.ucsd.edu/data/how-to-use-argo-files/"
              target="_blank"
              rel="noopener"
            >
              the Argo Program, Scripps/UCSD
            </a>
            ).
          </p>
          <p className="oa-fun-fact">
            The name is a nod to Greek myth. Argo floats work alongside the <em>Jason</em>{" "}
            satellites, which measure sea level from space, the way the ship <em>Argo</em> carried
            Jason on his hunt for the Golden Fleece.
          </p>
        </div>
      </section>

      <section id="oa-calypso" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">THE NAME</span>
          <h2 className="oa-calypso-heading">She who conceals</h2>
          <p>
            The project is named after Calypso, the nymph in Homer&rsquo;s <em>Odyssey</em> who
            keeps Odysseus on her island for seven years (that&rsquo;s her at the top of the page,
            painted by Jan Styka). Her name comes from the Greek <em>kalyptein</em>, to hide, so it
            roughly means &ldquo;she who conceals&rdquo;. The ocean hides almost everything below
            its surface. Floats are one of the few ways to look.
          </p>
          <p>
            In the <em>Odyssey</em> she is also the daughter of Atlas, and this project started out
            as an ocean atlas.
          </p>
          <p className="oa-calypso-source">
            Source:{" "}
            <a
              href="https://en.wikipedia.org/wiki/Calypso_(mythology)"
              target="_blank"
              rel="noopener"
            >
              Calypso (mythology), Wikipedia
            </a>
            .
          </p>
        </div>
      </section>

      <section id="oa-how" className="oa-section">
        <div className="oa-section-inner">
          <span className="oa-eyebrow">METHODS</span>
          <h2>Where the numbers come from</h2>

          <div className="oa-how-block">
            <h3>The data</h3>
            <p>
              Every float here comes from the public Argo servers. Once a day the site reads the
              Argo GDAC&rsquo;s list of this week&rsquo;s profiles and opens the newest file of each
              float here that has surfaced. It only uses complete profiles: ones that start within
              10 dbar of the surface, reach at least 1,900 dbar and have no gap over 150. It leaves
              out floats whose position is an estimate, and any whose top salinity reading is more
              than 0.5 off the water just below, because that close to the surface the sensor can be
              half in the air. The 100 were picked by chance, whatever their position, so where Argo
              has many floats the map does too. A float that stays silent for 30 days gives its
              place to another one, also picked by chance. When you open the page, the server also
              checks which of them have surfaced since and reads those straight from Argo, and it
              checks again before every download. If Argo can&rsquo;t be reached, the last dives
              stay, with their own dates, and the page says so once they are more than three days
              out of date. It never makes data up.
            </p>
            <p>
              It follows Argo&rsquo;s own{" "}
              <a
                href="https://argo.ucsd.edu/data/how-to-use-argo-files/"
                target="_blank"
                rel="noopener"
              >
                guide to its files
              </a>
              : corrected values wherever a profile has them, and only readings flagged good (1) or
              probably good (2). Most of these profiles are days old, so they have had Argo&rsquo;s
              automatic checks but not yet the expert review that comes a year or two later. For
              research on small changes, Argo advises waiting for the reviewed files.
            </p>
            <p>
              Past positions come from Ifremer&rsquo;s ERDDAP server. For a float&rsquo;s complete
              official record (its launch, every dive, all its charts and files), each float’s
              pop-up links to its page on{" "}
              <a href="https://fleetmonitoring.euro-argo.eu/" target="_blank" rel="noopener">
                Euro-Argo Fleet Monitoring
              </a>
              .
            </p>
            <p>
              The sea on the map is shaded by its depth, from{" "}
              <a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener">
                Natural Earth
              </a>
              : the darker, the deeper, with steps at 200, 2,000, 4,000 and 6,000 metres.
            </p>
            <p id="oa-data-status" className="oa-data-status"></p>
          </div>

          <div className="oa-how-block">
            <h3>The graphs</h3>
            <p>
              When you pick a float, the server reads every dive it has made from its Argo file,
              together with any newer dive Argo has just received, and draws the same seven graphs
              as{" "}
              <a href="https://fleetmonitoring.euro-argo.eu/" target="_blank" rel="noopener">
                Euro-Argo Fleet Monitoring
              </a>
              . You can also choose a single year; the graphs are then drawn again from that
              year&rsquo;s dives alone. Ranges and counts use every good reading. To keep the page
              light, the lines use one real reading, never an average, for every 5 dbar near the
              surface and every 20 deep down, plus each dive&rsquo;s highest and lowest values.
              Between two readings a section is filled in along a straight line, unless they are
              more than 150 dbar apart.
            </p>
            <p>
              Density is potential density from{" "}
              <a href="https://www.teos-10.org/" target="_blank" rel="noopener">
                TEOS-10
              </a>
              , the international standard, using its official equations. The mixed layer ends where
              the water is 0.03 kg/m&sup3; denser than at 10 dbar (
              <a href="https://doi.org/10.1029/2004JC002378" target="_blank" rel="noopener">
                de Boyer Mont&eacute;gut et al. 2004
              </a>
              ). The usual rainbow colours are left out, because they make edges appear where the
              water has none (
              <a href="https://doi.org/10.5670/oceanog.2016.66" target="_blank" rel="noopener">
                Thyng et al. 2016
              </a>
              ).
            </p>
          </div>

          <div className="oa-how-block">
            <h3>Notes and questions</h3>
            <p>
              The note under each float is written by a few simple rules from four of its numbers:
              its ID, its temperature near the surface, its deepest reading and the date. For a
              question, the server first gets that float&rsquo;s latest profile from a live Argo
              server (ERDDAP, the GDAC or its S3 mirror), falling back to the snapshot if none
              answers, and the model only sees that one float&rsquo;s measurements. It is told to
              stick to them, but language models can still slip, so double-check anything important.
            </p>
          </div>

          <div className="oa-how-block">
            <h3>What it can&rsquo;t tell you</h3>
            <ul className="oa-limits">
              <li>
                It&rsquo;s 100 floats, not all 3,800, so it isn&rsquo;t a census of the ocean.
                Shallow seas are missing, because a float can&rsquo;t make a full dive there, and so
                is water under ice, where it can&rsquo;t come up.
              </li>
              <li>
                A float only reports when it comes up, about every ten days, so a dot shows where it
                was then, not where it is this minute.
              </li>
              <li>
                A note describes one float on one day. One float can&rsquo;t show a climate trend.
              </li>
              <li>
                Drift lines are straight between surface positions. Nobody measured the path in
                between.
              </li>
            </ul>
          </div>

          <div className="oa-how-block">
            <h3>Privacy</h3>
            <p>
              No accounts, cookies, ads or trackers, and the fonts come from this site. Questions
              you ask go to the language model, then get saved for this project with a random tag
              for your visit (like &ldquo;blue-otter-42&rdquo;). Nobody else sees them on the site.
              &ldquo;Listen&rdquo; uses your browser&rsquo;s own voice; some browsers send the text
              to their maker to speak it.
            </p>
          </div>

          <div className="oa-how-block">
            <h3>Sources</h3>
            <p className="oa-citations">
              Accuracy figures and the ten-day cycle come from Roemmich et al. (2009),{" "}
              <a href="https://doi.org/10.5670/oceanog.2009.36" target="_blank" rel="noopener">
                "The Argo Program: Observing the Global Ocean with Profiling Floats,"
              </a>{" "}
              Oceanography 22(2); Wong et al. (2020),{" "}
              <a href="https://doi.org/10.3389/fmars.2020.00700" target="_blank" rel="noopener">
                "Argo Data 1999-2019,"
              </a>{" "}
              Frontiers in Marine Science 7:700; and the Argo Program&rsquo;s{" "}
              <a href="https://argo.ucsd.edu/data/data-faq/" target="_blank" rel="noopener">
                data FAQ
              </a>
              .
            </p>
            <p className="oa-citations">
              The float data were collected and made freely available by the International Argo
              Program and the national programs that contribute to it (
              <a href="https://doi.org/10.17882/42182" target="_blank" rel="noopener">
                Argo GDAC, doi:10.17882/42182
              </a>
              ).
            </p>
          </div>
        </div>
      </section>

      <Footer />
    </>
  );
}
