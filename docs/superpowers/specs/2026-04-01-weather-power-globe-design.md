# Weather & Power Outage Layers — Globe Design Spec

**Date:** 2026-04-01  
**Status:** Approved

---

## Overview

Add meteorologist-grade weather visualization and real-time US power outage tracking to the existing GEOINT Globe. The globe already has 8 infrastructure layers in a single panel. This adds 7 weather layers and 1 power outage layer, organized via a new tab bar on the existing layer panel.

---

## UI Architecture

### Tab Bar

The layer panel gains a tab bar at the top with three tabs:

- **INTEL** — existing 8 layers (unchanged)
- **WEATHER** — 7 new weather layers + radar scrubber
- **POWER** — power outage choropleth + legend

Tabs are styled to match the existing dark theme. Active tab has a colored bottom border (blue for Weather, red for Power).

### Weather Tab

Lists 7 toggleable layers, each with an icon, label, and toggle switch:

| Icon | Label | Default |
|------|-------|---------|
| 🌧 | Radar | Off |
| 🛰 | Satellite | Off |
| ⚠️ | NWS Alerts | Off |
| ⚡ | Lightning | Off |
| 🌀 | Tropical Storms | Off |
| 🌩 | SPC Outlooks | Off |
| 💨 | Wind Particles | Off |

**Radar scrubber** appears below the layer list when Radar is toggled on. Shows a timeline bar representing the past 2 hours of radar frames. Controls: step back (⏮), play/pause (▶/⏸), step forward (⏭), LIVE button to jump to current frame. Animates at 500ms per frame.

### Power Tab

Single toggle for "US Outages" layer. Below it, a static legend showing 5 severity tiers:

| Color | Threshold |
|-------|-----------|
| Green | < 0.1% customers affected |
| Yellow | 0.1–1% |
| Orange | 1–5% |
| Red | > 5% |
| Purple | > 20% (major event) |

Attribution line: "Updates every 15 min · PowerOutage.us"

---

## File Structure

```
src/
  layers/
    weather.js         — all 7 weather layer implementations
    power.js           — power outage choropleth
  components/
    LayerPanel.jsx     — extracted from App.jsx; tabbed panel
  App.jsx              — slimmed; calls layer modules, owns map ref
```

`App.jsx` currently handles all layer logic inline (~706 lines). `LayerPanel.jsx` is extracted as part of this work — the panel rendering and tab state live there. `App.jsx` retains map initialization and passes the map ref down.

---

## Layer Implementations

### weather.js

Exports for each layer: `initLayer(map)`, `showLayer(map)`, `hideLayer(map)`. An optional `updateLayer(map)` for layers that poll.

**Radar & Satellite — RainViewer**
- Fetch `https://api.rainviewer.com/public/weather-maps.json` to get past frame timestamps
- Add a raster tile source + layer for each frame timestamp; only the active frame is visible
- Scrubber state: array of timestamps, current index, play interval ref
- Satellite uses the same RainViewer response, different tile path (`/satellite/`)
- No API key required

**NWS Alerts — api.weather.gov**
- `GET /alerts/active?status=actual&message_type=alert` → GeoJSON FeatureCollection
- Render as fill layer, color-coded by `event` property:
  - Tornado Warning → red (`#ff0000`)
  - Severe Thunderstorm Warning → orange (`#ff8c00`)
  - Flash Flood Warning → green (`#00ff00`)
  - All others → yellow (`#ffff00`)
- Outline stroke same color, fill opacity 0.35
- Popup on click: event name, area description, expires time
- Poll every 5 minutes while visible

**Lightning — Blitzortung**
- `GET https://data.blitzortung.org/Data/rr_60.json` (strikes in past 60 min)
- Render as circle layer, radius 4, color `#ffe066`, opacity fades by age
- New strikes added; strikes older than 30 min removed from source
- Poll every 30 seconds while visible

**Tropical Storms — NOAA NHC**
- `GET https://www.nhc.noaa.gov/CurrentStorms.json` for active storm list
- For each storm, fetch its GeoJSON track + cone of uncertainty
- Render track as line, cone as fill (semi-transparent), storm center as icon
- Storm name label at current position
- Poll every 10 minutes while visible

**SPC Convective Outlooks — NOAA SPC**
- `GET https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolayer.geojson`
- Fill layer, color-coded by risk category:
  - TSTM → light green
  - MRGL → dark green
  - SLGT → yellow
  - ENH → orange
  - MDT → red
  - HIGH → magenta
- Fill opacity 0.4, outline stroke
- Popup on click: risk category name
- Poll every 30 minutes while visible

**Wind Particles — Open-Meteo GFS**
- Fetch wind U/V components from `Open-Meteo GFS` hourly endpoint at a fixed grid (e.g. 1° resolution, ~65k points globally)
- Render using a Mapbox `CustomLayer` (implements `onAdd`/`render` with WebGL canvas) — no new npm dependencies
- Particle simulation: ~2000 particles initialized at random positions, each velocity-stepped along interpolated U/V field each frame, alpha fades over lifetime then respawns
- Color by wind speed: green (0–5 m/s) → yellow (5–15 m/s) → red (>15 m/s)
- Re-fetch on toggle; no continuous polling (GFS updates every 6h)

### power.js

**US Outages — PowerOutage.us**
- `GET https://api.poweroutage.us/api/v1/states` → array of state summaries
- For each state, `GET /api/v1/counties?stateid={id}` → county-level outage data
- Join county outage percentages to a US counties GeoJSON (bundled in `/public/data/us-counties.json`)
- Render as fill-color choropleth, step expression on `pct_out` property:
  - 0 → `#1a472a` (green)
  - 0.001 → `#d4a017` (yellow)  
  - 0.01 → `#e05a00` (orange)
  - 0.05 → `#c0392b` (red)
  - 0.20 → `#7b2d8b` (purple)
- Fill opacity 0.6, no outline
- Popup on click: county name, state, customers out, total customers, % affected, last updated
- Poll every 15 minutes while visible
- US counties GeoJSON: download from US Census Bureau simplified shapefile → convert to GeoJSON, bundle as `/public/data/us-counties.json`

---

## Vite Proxy Additions

Add to `vite.config.js` server.proxy:

```js
'/rainviewer':    { target: 'https://api.rainviewer.com',         changeOrigin: true, rewrite: p => p.replace(/^\/rainviewer/, '') },
'/nws':           { target: 'https://api.weather.gov',            changeOrigin: true, rewrite: p => p.replace(/^\/nws/, '') },
'/blitzortung':   { target: 'https://data.blitzortung.org',       changeOrigin: true, rewrite: p => p.replace(/^\/blitzortung/, '') },
'/nhc':           { target: 'https://www.nhc.noaa.gov',           changeOrigin: true, rewrite: p => p.replace(/^\/nhc/, '') },
'/spc':           { target: 'https://www.spc.noaa.gov',           changeOrigin: true, rewrite: p => p.replace(/^\/spc/, '') },
'/openmeteo':     { target: 'https://api.open-meteo.com',         changeOrigin: true, rewrite: p => p.replace(/^\/openmeteo/, '') },
'/poweroutage':   { target: 'https://api.poweroutage.us',         changeOrigin: true, rewrite: p => p.replace(/^\/poweroutage/, '') },
```

---

## Data Update Intervals

| Layer | Interval | Trigger |
|-------|----------|---------|
| Radar / Satellite | On toggle (manual scrub) | User-driven |
| NWS Alerts | 5 min | setInterval while visible |
| Lightning | 30 sec | setInterval while visible |
| Tropical Storms | 10 min | setInterval while visible |
| SPC Outlooks | 30 min | setInterval while visible |
| Wind Particles | On toggle | One-time fetch |
| Power Outages | 15 min | setInterval while visible |

All intervals are cleared in `hideLayer()` and restarted in `showLayer()`.

---

## Error Handling

- Each layer's fetch wrapped in try/catch; failures log to console and leave existing data in place (no crash, no blank layer)
- If PowerOutage.us returns non-200, show last cached data with stale indicator in popup
- If RainViewer returns no timestamps, disable scrubber and show "No data" label
- NHC with no active storms: hide layer silently, show "No active storms" tooltip on toggle

---

## US Counties GeoJSON

A pre-processed file `public/data/us-counties.json` is required for the power outage choropleth. This is a one-time data prep step:

1. Download from `https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json` (TopoJSON, ~240KB, already simplified)
2. Convert to GeoJSON with `topojson-client` in the fetch script
3. Each feature must have `GEOID` (5-digit FIPS) and `NAME` properties
4. PowerOutage.us county data is joined by FIPS code at runtime

A fetch script `scripts/fetch-counties.mjs` is added (same pattern as existing `fetch-cables.mjs`).

---

## Out of Scope

- Global power outage data (no reliable free API)
- GOES satellite direct imagery (requires NASA Earthdata key)
- Historical storm archive / playback beyond radar 2h loop
- Mobile/touch optimized scrubber
- Production build CORS (proxy only works in Vite dev server; production needs a backend proxy or direct CORS-enabled APIs)
