# roadmap

- [x] Map cleanup (labels, depth pill)
- [x] Remove guided tour
- [x] Editorial redesign: hero, fonts, plates
- [x] Float log under the map
- [x] Real-number strip above the map, remove sound button
- [x] Ask questions about a selected float (AI explains its readings)
- [x] Drift replay: scrub a float's real satellite fixes
- [x] Community questions: every asked question + answer saved publicly, shown in a section
- [x] Remove the public question log section (questions are still saved, not shown)
- [x] Put the Calypso portrait in the intro (machineplaying.org feel)
- [x] Fix portrait caption wrapping
- [x] Remove ship photo section (user preferred it gone)
- [x] "How do we know?" note on every number from the data
- [x] Floats bob on the map (speed = how recently they reported), splash when picked
- [x] Simpler, plain-language copy with sentence-case headings
- [x] Fig. 1: animated ten-day cycle, transparent background, day counter, play/pause
- [x] Drift replay: plain track, logbook-style numbers, steady time-true playback (square play button)
- [x] "Ask this float": Reset button to start the conversation over
- [x] Float log charts: same style as the drift replay (framed, sea tint, dashed grid, logbook titles); temperature line in the float's map colour; lines draw in once
- [x] Float ages measured from the data snapshot date, so the site stays true without updates
- [x] Remove dead code and unused files (sound, dive badge, old tour styles, unused images, old report)
- [x] "Ask this float" gets the true warmest/coldest/saltiest/freshest from every reading, plain text only
- [x] Data sources: simple "All sources" toggle instead of the floating (i)
- [x] README rewritten as a run-it-yourself guide (with optional AI and models used)
- [x] Student walkthrough fixes: bigger tap area on map dots, readable Fig. 1 on phones (swipe), short phone menu, one number format everywhere, dbar/psu explained, shorter status line, compact depth slider
- [x] Map: picked float wobbles on the water (no ring), reset-view button, float log close button; map tip message removed
- [x] Final polish: clearer section labels, bigger text, smooth section colours, waves at the bottom, footer names, white-plot charts, upright headings; full smoke test (44/44) and security check passed

## Next

### Current website review
- [x] Review dependencies, basic security, SEO, and existing tests
- [ ] Verify desktop and phone interactions, dialogs, downloads, and map resizing
- [ ] Fix confirmed map lifecycle and download issues; add regression tests
- [ ] Recheck tests and the latest build after fixes
- [ ] Complete the deep security review when its results arrive
- [ ] Add and verify the owner-approved public sitemap

- [x] Remove the thin blue seam at the bottom of both map frames
- [x] Apply and verify AI burst/visit limits and the map frame gap fix
- [x] Switch the float assistant to Claude only
- [ ] Verify a live Claude answer after AI credits are replenished (test currently returns out-of-AI-credits)

- [ ] Final checks before GitHub push (desktop, phone, listen, full screen)
- [x] In Lovable: remove the public read policy on community_questions
- [ ] Tag a GitHub release and archive it on Zenodo (free DOI to cite in the paper)
- [ ] Grounding evaluation: ~100 questions over the floats, with vs without float data, score numbers against the dataset
- [ ] Updated report (authors, Lovable hosting + Lovable AI, weekly data refresh, removed tour/sound, new figures)
- [x] Research paper (final IEEE PDF in public/)
- [x] Data fingerprint shown as a short 8-character check code (plain words, full SHA-256 on hover)
- [x] Everything on Lovable: field notes moved to Lovable AI, AWS Lambda and Anthropic leftovers removed
- [x] Float data refreshes itself weekly (GitHub Action, server picker on "Run workflow")
- [x] "Ask this float" uses each float's latest readings, fetched live from ERDDAP (cached an hour, snapshot fallback)
- [x] AI instructions know the project and authors, stay short and grounded, output capped to save credits
- [x] Nicer read-aloud voice
- [x] Live status line under the map (Argo server connected or not, snapshot date)
- [x] Visit tag + optional name saved with each question (needs two columns added in Lovable)
- [x] Trimmed: no mic button, no AI float notes (rules only), no scroll fade-in, removed an unused session remark
- [x] Real figures: Figs. 2-4 drawn in Python (matplotlib + TEOS-10) from the data, redrawn weekly
- [x] Accuracy: live answers use QC-checked adjusted values; float chart axis says pressure (dbar); Fig. 1 curves are a real float's profile
- [x] Server bar under the map: pick ERDDAP, GDAC, the S3 mirror or the weekly snapshot; "Update" reloads every float live from it (own NetCDF reader for GDAC files)
- [x] Two Arctic floats (Fram Strait / Nansen Basin), 20 floats in all
- [x] Float log charts: temperature and salinity against pressure, plain default style, fishualize blue tang palette
- [x] Code link on the site (GitHub)
- [x] Paper link on the site (public/calypso-paper.pdf)
- [x] Download button, top right: the data as PDF, CSV or Excel
- [x] Seven graphs of every dive under the picked float and in its PDF; ocean depths on the map; TXT download
- [x] Data page: the same map, a table to sort and filter, and a pop-up that asks which file; newest dives fetched before every download
- [x] Audit: no made-up curves, estimated positions or out-of-water readings
- [x] Date button, top right: where today's 100 floats were in any earlier month
- [x] Simpler: archive, date button and profile removed; deployment date shown; two downloads (PDF report, CSV); any single year can be redrawn; graphs sent as finished SVG; tap to play Fig. 1 and the drift replay; seashells on the waves
- [x] 100 floats, every one with a complete profile, and a drift track; the small dots are gone
- [x] Ten-day loop: click a step to go to it
- [x] Each float opens in a pop-up laid out like a report: numbers, depth table, graphs as PNG/SVG, drift, and the assistant beside them
- [x] The assistant works from every dive: middle values by depth, year and month
