// The map with its buttons and notes, used by the home page and the data page.
// site/mapView.js brings it to life.

import { Maximize, Minimize, RotateCcw } from "lucide-react";

export function MapWindow() {
  return (
    <>
      <div className="oa-map-window">
        <div id="map"></div>
        <div id="oa-map-ui" className="oa-map-ui"></div>
        <button
          id="oa-fullscreen-btn"
          className="oa-map-btn oa-fullscreen-btn"
          title="Full screen"
          aria-label="Full screen on or off"
        >
          <Maximize aria-hidden="true" />
          <Minimize aria-hidden="true" />
        </button>
        <button
          type="button"
          className="oa-map-btn oa-map-reset"
          title="Reset the map"
          aria-label="Reset the map: show the whole world"
          onClick={() => window.dispatchEvent(new Event("calypso:map-reset"))}
        >
          <RotateCcw aria-hidden="true" />
        </button>
      </div>
      <p className="oa-map-note">
        <button
          type="button"
          id="oa-updated"
          className="oa-how"
          data-how="checked"
          aria-haspopup="dialog"
          aria-expanded="false"
        ></button>
      </p>
      <p id="oa-old-note" className="oa-map-note" aria-live="polite"></p>
    </>
  );
}
