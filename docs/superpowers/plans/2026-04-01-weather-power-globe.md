# Weather & Power Outage Layers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add 7 meteorologist-grade weather layers + US power outage choropleth to the GEOINT Globe under a tabbed Intel/Weather/Power panel.

**Architecture:** Extract the existing layer panel into `LayerPanel.jsx` with a 3-tab bar. Weather and power layer logic lives in `src/layers/weather.js` and `src/layers/power.js` — each exports `setupXSources(map)`, `showXLayer(map, id)`, `hideXLayer(map, id)`. App.jsx calls `setupXSources` on every `style.load` event; LayerPanel calls show/hide on toggle and manages its own weather/power active-layer state.

**Tech Stack:** React 18, Mapbox GL JS 3.x, Vitest, RainViewer API, NWS api.weather.gov, Blitzortung, NOAA NHC, NOAA SPC, Open-Meteo GFS, PowerOutage.us, us-atlas TopoJSON, topojson-client

---

## File Map

| File | Action | Responsibility |
|------|--------|----------------|
| `vite.config.js` | Modify | Add 7 CORS proxy entries |
| `package.json` | Modify | Add vitest, jsdom, topojson-client |
| `vitest.config.js` | Create | Vitest configuration |
| `scripts/fetch-counties.mjs` | Create | Download + convert US counties TopoJSON → GeoJSON |
| `public/data/us-counties.json` | Create (generated) | US county GeoJSON with FIPS ids |
| `src/components/LayerPanel.jsx` | Create | Tabbed panel: Intel / Weather / Power + radar scrubber |
| `src/layers/weather.js` | Create | 7 weather layer implementations |
| `src/layers/power.js` | Create | Power outage choropleth |
| `src/layers/weather.test.js` | Create | Tests for pure data parsing functions |
| `src/layers/power.test.js` | Create | Tests for outage data parsing |
| `src/App.jsx` | Modify | Use LayerPanel, call setupWeatherSources + setupPowerSources |
| `src/App.css` | Modify | Tab bar, scrubber, legend styles |

---

### Task 1: Install dependencies and configure Vitest

**Files:**
- Modify: `package.json`
- Create: `vitest.config.js`

- [ ] **Step 1: Install new packages**

```bash
cd "f:/intro_to_agents 3-23/globe"
npm install -D vitest jsdom @vitest/ui
npm install topojson-client
```

Expected: packages installed, `package.json` updated.

- [ ] **Step 2: Create vitest.config.js**

```js
// vitest.config.js
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
  },
});
```

- [ ] **Step 3: Add test scripts to package.json**

Open `package.json`. Inside `"scripts"`, add:
```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: Verify Vitest runs**

```bash
cd "f:/intro_to_agents 3-23/globe"
npm test
```

Expected: `No test files found, exiting with code 0` — setup is working.

- [ ] **Step 5: Commit**

```bash
git add vitest.config.js package.json package-lock.json
git commit -m "chore: add vitest and topojson-client"
```

---

### Task 2: Add Vite proxy entries

**Files:**
- Modify: `vite.config.js`

- [ ] **Step 1: Replace vite.config.js with the full proxy list**

```js
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/windy-api': {
        target: 'https://api.windy.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/windy-api/, ''),
      },
      '/511-api': {
        target: 'https://511ny.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/511-api/, ''),
      },
      '/cable-api': {
        target: 'https://www.submarinecablemap.com',
        changeOrigin: true,
        secure: true,
        rewrite: (path) => path.replace(/^\/cable-api/, ''),
        headers: {
          'Referer': 'https://www.submarinecablemap.com/',
          'Origin': 'https://www.submarinecablemap.com',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'application/json',
        },
      },
      '/rainviewer': {
        target: 'https://api.rainviewer.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/rainviewer/, ''),
      },
      '/nws': {
        target: 'https://api.weather.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nws/, ''),
        headers: { 'User-Agent': 'GEOINT-Globe/1.0 (educational project)' },
      },
      '/blitzortung': {
        target: 'https://data.blitzortung.org',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/blitzortung/, ''),
      },
      '/nhc': {
        target: 'https://www.nhc.noaa.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/nhc/, ''),
      },
      '/spc': {
        target: 'https://www.spc.noaa.gov',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/spc/, ''),
      },
      '/openmeteo': {
        target: 'https://api.open-meteo.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/openmeteo/, ''),
      },
      '/poweroutage': {
        target: 'https://api.poweroutage.us',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/poweroutage/, ''),
      },
    },
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add vite.config.js
git commit -m "chore: add CORS proxies for weather and power outage APIs"
```

---

### Task 3: US Counties data prep

**Files:**
- Create: `scripts/fetch-counties.mjs`
- Generates: `public/data/us-counties.json`

- [ ] **Step 1: Create scripts/fetch-counties.mjs**

```js
// scripts/fetch-counties.mjs
import https from 'https';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { feature } from 'topojson-client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(__dirname, '../public/data');
fs.mkdirSync(outDir, { recursive: true });

function get(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return get(res.headers.location).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode} from ${url}`));
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => resolve(Buffer.concat(chunks).toString()));
    }).on('error', reject);
  });
}

const CDN_URL = 'https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json';
process.stdout.write('Fetching US counties TopoJSON... ');
const body = await get(CDN_URL);
const topo = JSON.parse(body);

const gj = feature(topo, topo.objects.counties);
// Add FIPS as a property (feature.id is already the 5-digit FIPS)
gj.features.forEach(f => {
  f.properties = f.properties || {};
  f.properties.FIPS = String(f.id).padStart(5, '0');
});

fs.writeFileSync(path.join(outDir, 'us-counties.json'), JSON.stringify(gj));
console.log(`✓ ${gj.features.length} counties`);
console.log('Saved to public/data/us-counties.json');
```

- [ ] **Step 2: Run the script**

```bash
cd "f:/intro_to_agents 3-23/globe"
node scripts/fetch-counties.mjs
```

Expected:
```
Fetching US counties TopoJSON... ✓ 3233 counties
Saved to public/data/us-counties.json
```

- [ ] **Step 3: Commit**

```bash
git add scripts/fetch-counties.mjs public/data/us-counties.json
git commit -m "chore: add US counties GeoJSON for power outage choropleth"
```

---

### Task 4: Extract LayerPanel component (Intel tab only)

Extracts existing panel JSX into a standalone component. No behavior changes.

**Files:**
- Create: `src/components/LayerPanel.jsx`
- Modify: `src/App.jsx`

- [ ] **Step 1: Create src/components/LayerPanel.jsx**

```jsx
// src/components/LayerPanel.jsx
export default function LayerPanel({ activeLayers, loading, counts, onToggle, onSettings, layerDefs }) {
  return (
    <div className="layer-panel">
      {layerDefs.map(def => (
        <button
          key={def.id}
          className={`layer-btn ${activeLayers[def.id] ? 'on' : ''} ${loading[def.id] ? 'loading' : ''}`}
          style={{ '--accent': def.color }}
          onClick={() => onToggle(def.id)}
        >
          <span className="l-icon">{def.icon}</span>
          <div className="l-text">
            <span className="l-label">{def.label}</span>
            {counts[def.id] && <span className="l-count">{counts[def.id]}</span>}
          </div>
          <span className={`l-dot ${activeLayers[def.id] ? 'dot-on' : ''}`} />
        </button>
      ))}
      <button className="layer-btn settings-row" onClick={onSettings}>
        <span className="l-icon">⚙</span>
        <div className="l-text"><span className="l-label">API Keys</span></div>
      </button>
    </div>
  );
}
```

- [ ] **Step 2: Update App.jsx — add import**

At the top of `src/App.jsx`, after the existing imports:
```js
import LayerPanel from './components/LayerPanel';
```

- [ ] **Step 3: Replace the panel JSX in App.jsx**

Find this block in App.jsx's return (around line 624):
```jsx
      {/* Left panel — layer toggles */}
      <div className="layer-panel">
        {LAYER_DEFS.map(def => (
          <button
            key={def.id}
            className={`layer-btn ${activeLayers[def.id] ? 'on' : ''} ${loading[def.id] ? 'loading' : ''}`}
            style={{ '--accent': def.color }}
            onClick={() => toggleLayer(def.id)}
          >
            <span className="l-icon">{def.icon}</span>
            <div className="l-text">
              <span className="l-label">{def.label}</span>
              {counts[def.id] && <span className="l-count">{counts[def.id]}</span>}
            </div>
            <span className={`l-dot ${activeLayers[def.id] ? 'dot-on' : ''}`} />
          </button>
        ))}
        <button className="layer-btn settings-row" onClick={() => setShowSettings(true)}>
          <span className="l-icon">⚙</span>
          <div className="l-text"><span className="l-label">API Keys</span></div>
        </button>
      </div>
```

Replace with:
```jsx
      <LayerPanel
        layerDefs={LAYER_DEFS}
        activeLayers={activeLayers}
        loading={loading}
        counts={counts}
        onToggle={toggleLayer}
        onSettings={() => setShowSettings(true)}
        mapRef={mapRef}
        mapReady={mapReady}
      />
```

- [ ] **Step 4: Verify panel still works**

```bash
npm run dev
```

Open http://localhost:5173. Toggle cables, flights — behavior identical to before.

- [ ] **Step 5: Commit**

```bash
git add src/components/LayerPanel.jsx src/App.jsx
git commit -m "refactor: extract LayerPanel component from App.jsx"
```

---

### Task 5: Add tab bar to LayerPanel

**Files:**
- Modify: `src/components/LayerPanel.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Replace LayerPanel.jsx with tabbed version**

```jsx
// src/components/LayerPanel.jsx
import { useState } from 'react';

const TABS = [
  { id: 'intel',   label: 'INTEL' },
  { id: 'weather', label: 'WEATHER' },
  { id: 'power',   label: 'POWER' },
];

export default function LayerPanel({
  activeLayers, loading, counts, onToggle, onSettings, layerDefs, mapRef, mapReady,
}) {
  const [activeTab, setActiveTab] = useState('intel');

  return (
    <div className="layer-panel">
      <div className="panel-tabs">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`panel-tab ${activeTab === tab.id ? 'active' : ''} tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'intel' && (
        <>
          {layerDefs.map(def => (
            <button
              key={def.id}
              className={`layer-btn ${activeLayers[def.id] ? 'on' : ''} ${loading[def.id] ? 'loading' : ''}`}
              style={{ '--accent': def.color }}
              onClick={() => onToggle(def.id)}
            >
              <span className="l-icon">{def.icon}</span>
              <div className="l-text">
                <span className="l-label">{def.label}</span>
                {counts[def.id] && <span className="l-count">{counts[def.id]}</span>}
              </div>
              <span className={`l-dot ${activeLayers[def.id] ? 'dot-on' : ''}`} />
            </button>
          ))}
          <button className="layer-btn settings-row" onClick={onSettings}>
            <span className="l-icon">⚙</span>
            <div className="l-text"><span className="l-label">API Keys</span></div>
          </button>
        </>
      )}

      {activeTab === 'weather' && (
        <div className="tab-placeholder">Weather layers coming soon…</div>
      )}

      {activeTab === 'power' && (
        <div className="tab-placeholder">Power outage layer coming soon…</div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Append tab styles to src/App.css**

```css
/* ── Panel tabs ───────────────────────────────────────────────────────────── */
.panel-tabs {
  display: flex;
  border-bottom: 1px solid #30363d;
  margin-bottom: 6px;
}

.panel-tab {
  flex: 1;
  background: none;
  border: none;
  border-bottom: 2px solid transparent;
  color: #8b949e;
  cursor: pointer;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.05em;
  padding: 7px 2px;
  transition: color 0.15s, border-color 0.15s;
}

.panel-tab:hover { color: #c9d1d9; }
.panel-tab.active.tab-intel   { color: #58a6ff; border-bottom-color: #58a6ff; }
.panel-tab.active.tab-weather { color: #58a6ff; border-bottom-color: #58a6ff; }
.panel-tab.active.tab-power   { color: #f85149; border-bottom-color: #f85149; }

.tab-placeholder {
  color: #8b949e;
  font-size: 11px;
  padding: 12px 8px;
  text-align: center;
}
```

- [ ] **Step 3: Verify tabs switch**

```bash
npm run dev
```

Click WEATHER and POWER tabs — show placeholder text. INTEL tab works as before.

- [ ] **Step 4: Commit**

```bash
git add src/components/LayerPanel.jsx src/App.css
git commit -m "feat: add Intel/Weather/Power tab bar to layer panel"
```

---

### Task 6: weather.js — scaffold + radar layer

**Files:**
- Create: `src/layers/weather.js`

- [ ] **Step 1: Create src/layers/weather.js**

```js
// src/layers/weather.js

// ── Constants ─────────────────────────────────────────────────────────────────

const NWS_COLORS = {
  'Tornado Warning':             '#ff0000',
  'Tornado Watch':               '#ffff00',
  'Severe Thunderstorm Warning': '#ff8c00',
  'Severe Thunderstorm Watch':   '#db7093',
  'Flash Flood Warning':         '#8b0000',
  'Flash Flood Watch':           '#2e8b57',
  'Flood Warning':               '#00ff00',
  'Winter Storm Warning':        '#ff69b4',
  'Blizzard Warning':            '#ff4500',
};
const NWS_DEFAULT_COLOR = '#ffff00';

const SPC_COLORS = {
  TSTM: '#c0e8c0',
  MRGL: '#007700',
  SLGT: '#ffff00',
  ENH:  '#ff8c00',
  MDT:  '#ff0000',
  HIGH: '#ff00ff',
};

const PARTICLE_COUNT = 2000;
const CANVAS_W = 1024;
const CANVAS_H = 512;

// ── Module state ──────────────────────────────────────────────────────────────

const state = {
  radar:     { frames: [], currentIndex: 0 },
  satellite: { frames: [], currentIndex: 0 },
  alerts:    { timer: null },
  lightning: { timer: null },
  storms:    { timer: null },
  spc:       { timer: null },
  wind:      { animFrame: null, canvas: null, ctx: null, particles: [], windGrid: null },
};

// ── Public API ────────────────────────────────────────────────────────────────

export const WEATHER_LAYER_DEFS = [
  { id: 'radar',    label: 'Radar',           icon: '🌧' },
  { id: 'satellite',label: 'Satellite',        icon: '🛰' },
  { id: 'alerts',   label: 'NWS Alerts',      icon: '⚠️' },
  { id: 'lightning',label: 'Lightning',        icon: '⚡' },
  { id: 'storms',   label: 'Tropical Storms',  icon: '🌀' },
  { id: 'spc',      label: 'SPC Outlooks',    icon: '🌩' },
  { id: 'wind',     label: 'Wind Particles',  icon: '💨' },
];

// Mapbox layer IDs this module owns — used in App.jsx click handler
export const WEATHER_MAPBOX_LAYERS = [
  'weather-alerts-fill', 'weather-alerts-outline',
  'weather-lightning-circle',
  'weather-storms-track', 'weather-storms-cone', 'weather-storms-point',
  'weather-spc-fill', 'weather-spc-outline',
];

export function setupWeatherSources(map) {
  ['weather-alerts', 'weather-lightning', 'weather-storms', 'weather-spc'].forEach(id => {
    if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: empty() });
  });

  safeAddLayer(map, {
    id: 'weather-alerts-fill', type: 'fill', source: 'weather-alerts',
    paint: { 'fill-color': ['get', 'fillColor'], 'fill-opacity': 0.35 },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-alerts-outline', type: 'line', source: 'weather-alerts',
    paint: { 'line-color': ['get', 'fillColor'], 'line-width': 1.5, 'line-opacity': 0.8 },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-lightning-circle', type: 'circle', source: 'weather-lightning',
    paint: {
      'circle-color': '#ffe066',
      'circle-radius': ['interpolate', ['linear'], ['get', 'age'], 0, 5, 1800, 1],
      'circle-opacity': ['interpolate', ['linear'], ['get', 'age'], 0, 0.9, 1800, 0.1],
    },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-storms-cone', type: 'fill', source: 'weather-storms',
    filter: ['==', ['get', 'type'], 'cone'],
    paint: { 'fill-color': '#ff8800', 'fill-opacity': 0.2 },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-storms-track', type: 'line', source: 'weather-storms',
    filter: ['==', ['get', 'type'], 'track'],
    paint: { 'line-color': '#ff8800', 'line-width': 2, 'line-dasharray': [4, 2] },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-storms-point', type: 'circle', source: 'weather-storms',
    filter: ['==', ['get', 'type'], 'point'],
    paint: { 'circle-color': '#ff4400', 'circle-radius': 8, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-spc-fill', type: 'fill', source: 'weather-spc',
    paint: { 'fill-color': ['get', 'fillColor'], 'fill-opacity': 0.4 },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'weather-spc-outline', type: 'line', source: 'weather-spc',
    paint: { 'line-color': ['get', 'fillColor'], 'line-width': 1 },
    layout: { visibility: 'none' },
  });
}

export async function showWeatherLayer(map, layerId) {
  try {
    switch (layerId) {
      case 'radar':     return await _showRadar(map);
      case 'satellite': return await _showSatellite(map);
      case 'alerts':    return await _showAlerts(map);
      case 'lightning': return await _showLightning(map);
      case 'storms':    return await _showStorms(map);
      case 'spc':       return await _showSpc(map);
      case 'wind':      return await _showWind(map);
    }
  } catch (err) {
    console.error(`[weather:${layerId}]`, err);
  }
}

export function hideWeatherLayer(map, layerId) {
  switch (layerId) {
    case 'radar':     return _hideRadar(map);
    case 'satellite': return _hideSatellite(map);
    case 'alerts':    return _hideAlerts(map);
    case 'lightning': return _hideLightning(map);
    case 'storms':    return _hideStorms(map);
    case 'spc':       return _hideSpc(map);
    case 'wind':      return _hideWind(map);
  }
}

export function getRadarState() {
  return { frames: state.radar.frames, currentIndex: state.radar.currentIndex };
}

export function seekRadar(map, index) {
  const { frames, currentIndex } = state.radar;
  if (!frames.length) return;
  const prevId = `radar-frame-${currentIndex}`;
  try { map.setLayoutProperty(prevId, 'visibility', 'none'); } catch {}
  const clamped = Math.max(0, Math.min(index, frames.length - 1));
  state.radar.currentIndex = clamped;
  try { map.setLayoutProperty(`radar-frame-${clamped}`, 'visibility', 'visible'); } catch {}
}

// ── Radar ─────────────────────────────────────────────────────────────────────

async function _showRadar(map) {
  const res = await fetch('/rainviewer/public/weather-maps.json');
  const data = await res.json();
  const frames = (data.radar?.past || []).map(f => f.path);
  state.radar.frames = frames;
  state.radar.currentIndex = frames.length - 1;

  frames.forEach((path, i) => {
    const srcId = `radar-src-${i}`;
    const lyrId = `radar-frame-${i}`;
    if (!map.getSource(srcId)) {
      map.addSource(srcId, {
        type: 'raster',
        tiles: [`https://tilecache.rainviewer.com${path}/256/{z}/{x}/{y}/2/1_1.png`],
        tileSize: 256,
        attribution: 'RainViewer',
      });
    }
    if (!map.getLayer(lyrId)) {
      map.addLayer({
        id: lyrId, type: 'raster', source: srcId,
        paint: { 'raster-opacity': 0.7, 'raster-fade-duration': 0 },
        layout: { visibility: i === frames.length - 1 ? 'visible' : 'none' },
      });
    } else {
      map.setLayoutProperty(lyrId, 'visibility', i === frames.length - 1 ? 'visible' : 'none');
    }
  });
}

function _hideRadar(map) {
  state.radar.frames.forEach((_, i) => {
    try { map.setLayoutProperty(`radar-frame-${i}`, 'visibility', 'none'); } catch {}
  });
}

// ── Satellite ─────────────────────────────────────────────────────────────────

async function _showSatellite(map) {
  const res = await fetch('/rainviewer/public/weather-maps.json');
  const data = await res.json();
  const frames = (data.satellite?.infrared || []).map(f => f.path);
  state.satellite.frames = frames;
  state.satellite.currentIndex = frames.length - 1;

  frames.forEach((path, i) => {
    const srcId = `sat-src-${i}`;
    const lyrId = `sat-frame-${i}`;
    if (!map.getSource(srcId)) {
      map.addSource(srcId, {
        type: 'raster',
        tiles: [`https://tilecache.rainviewer.com${path}/256/{z}/{x}/{y}/0/0_0.png`],
        tileSize: 256,
        attribution: 'RainViewer',
      });
    }
    if (!map.getLayer(lyrId)) {
      map.addLayer({
        id: lyrId, type: 'raster', source: srcId,
        paint: { 'raster-opacity': 0.6, 'raster-fade-duration': 0 },
        layout: { visibility: i === frames.length - 1 ? 'visible' : 'none' },
      });
    } else {
      map.setLayoutProperty(lyrId, 'visibility', i === frames.length - 1 ? 'visible' : 'none');
    }
  });
}

function _hideSatellite(map) {
  state.satellite.frames.forEach((_, i) => {
    try { map.setLayoutProperty(`sat-frame-${i}`, 'visibility', 'none'); } catch {}
  });
}

// ── NWS Alerts ────────────────────────────────────────────────────────────────

async function _showAlerts(map) {
  const poll = async () => {
    try {
      const res = await fetch('/nws/alerts/active?status=actual&message_type=alert');
      const data = await res.json();
      map.getSource('weather-alerts')?.setData(parseNWSAlerts(data));
    } catch (err) { console.error('[alerts]', err); }
  };
  await poll();
  setVisibility(map, ['weather-alerts-fill', 'weather-alerts-outline'], 'visible');
  state.alerts.timer = setInterval(poll, 5 * 60 * 1000);
}

function _hideAlerts(map) {
  clearInterval(state.alerts.timer);
  state.alerts.timer = null;
  setVisibility(map, ['weather-alerts-fill', 'weather-alerts-outline'], 'none');
}

// Pure — exported for testing
export function parseNWSAlerts(apiResponse) {
  const features = (apiResponse.features || [])
    .filter(f => f.geometry != null)
    .map(f => {
      const event = f.properties?.event || '';
      return {
        type: 'Feature',
        geometry: f.geometry,
        properties: {
          event,
          area: f.properties?.areaDesc || '',
          expires: f.properties?.expires || '',
          headline: f.properties?.headline || '',
          fillColor: NWS_COLORS[event] || NWS_DEFAULT_COLOR,
        },
      };
    });
  return { type: 'FeatureCollection', features };
}

// ── Lightning ─────────────────────────────────────────────────────────────────

async function _showLightning(map) {
  const poll = async () => {
    try {
      const res = await fetch('/blitzortung/Data/rr_60.json');
      const data = await res.json();
      const now = Math.floor(Date.now() / 1000);
      const features = (data.time || [])
        .map((t, i) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [data.lon[i], data.lat[i]] },
          properties: { age: now - t },
        }))
        .filter(f => f.properties.age <= 1800);
      map.getSource('weather-lightning')?.setData({ type: 'FeatureCollection', features });
    } catch (err) { console.error('[lightning]', err); }
  };
  await poll();
  setVisibility(map, ['weather-lightning-circle'], 'visible');
  state.lightning.timer = setInterval(poll, 30 * 1000);
}

function _hideLightning(map) {
  clearInterval(state.lightning.timer);
  state.lightning.timer = null;
  setVisibility(map, ['weather-lightning-circle'], 'none');
}

// ── Tropical Storms ───────────────────────────────────────────────────────────

async function _showStorms(map) {
  const poll = async () => {
    try {
      const res = await fetch('/nhc/CurrentStorms.json');
      const data = await res.json();
      map.getSource('weather-storms')?.setData(parseNHCStorms(data));
    } catch (err) { console.error('[storms]', err); }
  };
  await poll();
  setVisibility(map, ['weather-storms-cone', 'weather-storms-track', 'weather-storms-point'], 'visible');
  state.storms.timer = setInterval(poll, 10 * 60 * 1000);
}

function _hideStorms(map) {
  clearInterval(state.storms.timer);
  state.storms.timer = null;
  setVisibility(map, ['weather-storms-cone', 'weather-storms-track', 'weather-storms-point'], 'none');
}

// Pure — exported for testing
export function parseNHCStorms(data) {
  const features = [];
  (data.activeStorms || []).forEach(storm => {
    if (storm.latitudeNumeric != null && storm.longitudeNumeric != null) {
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [storm.longitudeNumeric, storm.latitudeNumeric] },
        properties: { type: 'point', name: storm.name, intensity: storm.intensity, basin: storm.basin },
      });
    }
    if (Array.isArray(storm.track) && storm.track.length >= 2) {
      features.push({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: storm.track.map(p => [p.lon, p.lat]) },
        properties: { type: 'track', name: storm.name },
      });
    }
  });
  return { type: 'FeatureCollection', features };
}

// ── SPC Outlooks ──────────────────────────────────────────────────────────────

async function _showSpc(map) {
  const poll = async () => {
    try {
      const res = await fetch('/spc/products/outlook/day1otlk_cat.nolayer.geojson');
      const data = await res.json();
      map.getSource('weather-spc')?.setData(parseSPCOutlook(data));
    } catch (err) { console.error('[spc]', err); }
  };
  await poll();
  setVisibility(map, ['weather-spc-fill', 'weather-spc-outline'], 'visible');
  state.spc.timer = setInterval(poll, 30 * 60 * 1000);
}

function _hideSpc(map) {
  clearInterval(state.spc.timer);
  state.spc.timer = null;
  setVisibility(map, ['weather-spc-fill', 'weather-spc-outline'], 'none');
}

// Pure — exported for testing
export function parseSPCOutlook(geojson) {
  const features = (geojson.features || []).map(f => ({
    type: 'Feature',
    geometry: f.geometry,
    properties: {
      ...f.properties,
      fillColor: SPC_COLORS[f.properties?.LABEL2 || f.properties?.LABEL] || '#888888',
    },
  }));
  return { type: 'FeatureCollection', features };
}

// ── Wind Particles ────────────────────────────────────────────────────────────

async function _showWind(map) {
  const canvas = document.createElement('canvas');
  canvas.width = CANVAS_W;
  canvas.height = CANVAS_H;
  const ctx = canvas.getContext('2d');
  state.wind.canvas = canvas;
  state.wind.ctx = ctx;

  if (!map.getSource('wind-canvas')) {
    map.addSource('wind-canvas', {
      type: 'canvas',
      canvas,
      coordinates: [[-180, 85.051], [180, 85.051], [180, -85.051], [-180, -85.051]],
      animate: true,
    });
  }
  if (!map.getLayer('weather-wind-raster')) {
    map.addLayer({
      id: 'weather-wind-raster', type: 'raster', source: 'wind-canvas',
      paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 },
    });
  } else {
    map.setLayoutProperty('weather-wind-raster', 'visibility', 'visible');
  }

  state.wind.windGrid = await fetchWindGrid();
  state.wind.particles = Array.from({ length: PARTICLE_COUNT }, () => randomParticle());

  function animate() {
    if (!state.wind.animFrame) return;
    stepParticles(ctx, state.wind.particles, state.wind.windGrid);
    state.wind.animFrame = requestAnimationFrame(animate);
  }
  state.wind.animFrame = requestAnimationFrame(animate);
}

function _hideWind(map) {
  cancelAnimationFrame(state.wind.animFrame);
  state.wind.animFrame = null;
  if (state.wind.ctx) state.wind.ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
  try { map.setLayoutProperty('weather-wind-raster', 'visibility', 'none'); } catch {}
}

async function fetchWindGrid() {
  // 10 lons × 6 lats = 60 grid points, one Open-Meteo request
  const lats = [-60, -30, -10, 10, 30, 60];
  const lons = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120];
  const allLats = lats.flatMap(la => lons.map(() => la));
  const allLons = lats.flatMap(() => lons);
  const url = `/openmeteo/v1/forecast?latitude=${allLats.join(',')}&longitude=${allLons.join(',')}&current=wind_speed_10m,wind_direction_10m&wind_speed_unit=ms`;
  const res = await fetch(url);
  const data = await res.json();
  const points = Array.isArray(data) ? data : [data];
  return points.map((p, i) => {
    const speed = p.current?.wind_speed_10m ?? 0;
    const dir = p.current?.wind_direction_10m ?? 0;
    const rad = (dir * Math.PI) / 180;
    return {
      lat: allLats[i],
      lon: allLons[i],
      u: -speed * Math.sin(rad),
      v:  speed * Math.cos(rad),
      speed,
    };
  });
}

function interpolateWind(grid, canvasX, canvasY) {
  const lon = (canvasX / CANVAS_W) * 360 - 180;
  const lat = 90 - (canvasY / CANVAS_H) * 180;
  let best = grid[0];
  let bestDist = Infinity;
  for (const pt of grid) {
    const d = (pt.lat - lat) ** 2 + (pt.lon - lon) ** 2;
    if (d < bestDist) { bestDist = d; best = pt; }
  }
  return best;
}

function windColor(speed) {
  if (speed < 5)  return 'rgba(100,220,100,';
  if (speed < 15) return 'rgba(255,220,50,';
  return 'rgba(255,80,80,';
}

function randomParticle() {
  return {
    x: Math.random() * CANVAS_W,
    y: Math.random() * CANVAS_H,
    age: Math.floor(Math.random() * 80),
    maxAge: 60 + Math.floor(Math.random() * 60),
  };
}

function stepParticles(ctx, particles, grid) {
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
  const SCALE = 4;
  for (const p of particles) {
    if (p.age >= p.maxAge) { Object.assign(p, randomParticle()); continue; }
    const wind = interpolateWind(grid, p.x, p.y);
    const nx = p.x + wind.u * SCALE;
    const ny = p.y - wind.v * SCALE;
    const alpha = (1 - p.age / p.maxAge) * 0.7;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(nx, ny);
    ctx.strokeStyle = `${windColor(wind.speed)}${alpha})`;
    ctx.lineWidth = 1;
    ctx.stroke();
    if (nx < 0 || nx > CANVAS_W || ny < 0 || ny > CANVAS_H) {
      Object.assign(p, randomParticle());
    } else {
      p.x = nx; p.y = ny; p.age++;
    }
  }
}

// ── Shared helpers ────────────────────────────────────────────────────────────

function safeAddLayer(map, config) {
  if (!map.getLayer(config.id)) map.addLayer(config);
}

function setVisibility(map, layerIds, visibility) {
  layerIds.forEach(id => {
    try { map.setLayoutProperty(id, 'visibility', visibility); } catch {}
  });
}

function empty() {
  return { type: 'FeatureCollection', features: [] };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/layers/weather.js
git commit -m "feat: add weather.js with all 7 layer implementations"
```

---

### Task 7: Weather tab UI + radar scrubber in LayerPanel

**Files:**
- Modify: `src/components/LayerPanel.jsx`
- Modify: `src/App.css`

- [ ] **Step 1: Replace LayerPanel.jsx with full weather tab implementation**

```jsx
// src/components/LayerPanel.jsx
import { useState, useEffect, useRef, useCallback } from 'react';
import {
  WEATHER_LAYER_DEFS,
  showWeatherLayer, hideWeatherLayer,
  getRadarState, seekRadar,
} from '../layers/weather';
import { POWER_LAYER_DEFS, showPowerLayer, hidePowerLayer } from '../layers/power';

const TABS = [
  { id: 'intel',   label: 'INTEL' },
  { id: 'weather', label: 'WEATHER' },
  { id: 'power',   label: 'POWER' },
];

export default function LayerPanel({
  activeLayers, loading, counts, onToggle, onSettings, layerDefs, mapRef, mapReady,
}) {
  const [activeTab, setActiveTab] = useState('intel');

  // ── Weather state ──────────────────────────────────────────────────────────
  const [activeWeatherLayers, setActiveWeatherLayers] = useState({});
  const [radarFrames, setRadarFrames] = useState([]);
  const [radarIndex, setRadarIndex] = useState(0);
  const [radarPlaying, setRadarPlaying] = useState(false);
  const radarTimerRef = useRef(null);

  const refreshRadarState = useCallback(() => {
    const { frames, currentIndex } = getRadarState();
    setRadarFrames(frames);
    setRadarIndex(currentIndex);
  }, []);

  const toggleWeatherLayer = useCallback(async (layerId) => {
    if (!mapRef?.current || !mapReady) return;
    const map = mapRef.current;
    setActiveWeatherLayers(prev => {
      const next = { ...prev, [layerId]: !prev[layerId] };
      if (next[layerId]) {
        showWeatherLayer(map, layerId).then(() => {
          if (layerId === 'radar') refreshRadarState();
        });
      } else {
        hideWeatherLayer(map, layerId);
        if (layerId === 'radar') {
          setRadarPlaying(false);
          clearInterval(radarTimerRef.current);
        }
      }
      return next;
    });
  }, [mapRef, mapReady, refreshRadarState]);

  // Radar play/pause animation
  useEffect(() => {
    if (radarPlaying && radarFrames.length > 0) {
      radarTimerRef.current = setInterval(() => {
        setRadarIndex(prev => {
          const next = (prev + 1) % radarFrames.length;
          if (mapRef?.current) seekRadar(mapRef.current, next);
          return next;
        });
      }, 500);
    } else {
      clearInterval(radarTimerRef.current);
    }
    return () => clearInterval(radarTimerRef.current);
  }, [radarPlaying, radarFrames.length, mapRef]);

  // Re-show active weather layers after style swap
  useEffect(() => {
    if (!mapReady || !mapRef?.current) return;
    Object.entries(activeWeatherLayers).forEach(([id, on]) => {
      if (on) showWeatherLayer(mapRef.current, id);
    });
  }, [mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Power state ────────────────────────────────────────────────────────────
  const [activePowerLayers, setActivePowerLayers] = useState({});

  const togglePowerLayer = useCallback((layerId) => {
    if (!mapRef?.current || !mapReady) return;
    const map = mapRef.current;
    setActivePowerLayers(prev => {
      const next = { ...prev, [layerId]: !prev[layerId] };
      if (next[layerId]) showPowerLayer(map, layerId);
      else hidePowerLayer(map, layerId);
      return next;
    });
  }, [mapRef, mapReady]);

  // Re-show active power layers after style swap
  useEffect(() => {
    if (!mapReady || !mapRef?.current) return;
    Object.entries(activePowerLayers).forEach(([id, on]) => {
      if (on) showPowerLayer(mapRef.current, id);
    });
  }, [mapReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="layer-panel">
      <div className="panel-tabs">
        {TABS.map(tab => (
          <button
            key={tab.id}
            className={`panel-tab ${activeTab === tab.id ? 'active' : ''} tab-${tab.id}`}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* ── Intel tab ── */}
      {activeTab === 'intel' && (
        <>
          {layerDefs.map(def => (
            <button
              key={def.id}
              className={`layer-btn ${activeLayers[def.id] ? 'on' : ''} ${loading[def.id] ? 'loading' : ''}`}
              style={{ '--accent': def.color }}
              onClick={() => onToggle(def.id)}
            >
              <span className="l-icon">{def.icon}</span>
              <div className="l-text">
                <span className="l-label">{def.label}</span>
                {counts[def.id] && <span className="l-count">{counts[def.id]}</span>}
              </div>
              <span className={`l-dot ${activeLayers[def.id] ? 'dot-on' : ''}`} />
            </button>
          ))}
          <button className="layer-btn settings-row" onClick={onSettings}>
            <span className="l-icon">⚙</span>
            <div className="l-text"><span className="l-label">API Keys</span></div>
          </button>
        </>
      )}

      {/* ── Weather tab ── */}
      {activeTab === 'weather' && (
        <div className="weather-tab">
          {WEATHER_LAYER_DEFS.map(def => (
            <button
              key={def.id}
              className={`layer-btn ${activeWeatherLayers[def.id] ? 'on' : ''}`}
              style={{ '--accent': '#58a6ff' }}
              onClick={() => toggleWeatherLayer(def.id)}
            >
              <span className="l-icon">{def.icon}</span>
              <div className="l-text">
                <span className="l-label">{def.label}</span>
              </div>
              <span className={`l-dot ${activeWeatherLayers[def.id] ? 'dot-on' : ''}`} />
            </button>
          ))}

          {activeWeatherLayers.radar && radarFrames.length > 0 && (
            <div className="radar-scrubber">
              <div className="radar-scrubber-header">
                <span className="radar-label">⏱ RADAR LOOP</span>
                <span className="radar-time">
                  {radarIndex === radarFrames.length - 1
                    ? 'LIVE'
                    : `-${(radarFrames.length - 1 - radarIndex) * 10}min`}
                </span>
              </div>
              <input
                type="range"
                className="radar-timeline"
                min={0}
                max={radarFrames.length - 1}
                value={radarIndex}
                onChange={e => {
                  const i = Number(e.target.value);
                  setRadarIndex(i);
                  if (mapRef?.current) seekRadar(mapRef.current, i);
                }}
              />
              <div className="radar-controls">
                <button className="radar-btn" onClick={() => {
                  const i = Math.max(0, radarIndex - 1);
                  setRadarIndex(i);
                  if (mapRef?.current) seekRadar(mapRef.current, i);
                }}>⏮</button>
                <button className="radar-btn radar-play" onClick={() => setRadarPlaying(p => !p)}>
                  {radarPlaying ? '⏸' : '▶'}
                </button>
                <button className="radar-btn" onClick={() => {
                  const i = Math.min(radarFrames.length - 1, radarIndex + 1);
                  setRadarIndex(i);
                  if (mapRef?.current) seekRadar(mapRef.current, i);
                }}>⏭</button>
                <button className="radar-btn radar-live" onClick={() => {
                  const i = radarFrames.length - 1;
                  setRadarIndex(i);
                  if (mapRef?.current) seekRadar(mapRef.current, i);
                }}>LIVE</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── Power tab ── */}
      {activeTab === 'power' && (
        <div className="power-tab">
          {POWER_LAYER_DEFS.map(def => (
            <button
              key={def.id}
              className={`layer-btn ${activePowerLayers[def.id] ? 'on' : ''}`}
              style={{ '--accent': '#f85149' }}
              onClick={() => togglePowerLayer(def.id)}
            >
              <span className="l-icon">{def.icon}</span>
              <div className="l-text"><span className="l-label">{def.label}</span></div>
              <span className={`l-dot ${activePowerLayers[def.id] ? 'dot-on' : ''}`} />
            </button>
          ))}
          <div className="outage-legend">
            <div className="outage-legend-title">CUSTOMERS AFFECTED</div>
            {[
              { color: '#1a472a', label: '< 0.1%' },
              { color: '#d4a017', label: '0.1 – 1%' },
              { color: '#e05a00', label: '1 – 5%' },
              { color: '#c0392b', label: '5 – 20%' },
              { color: '#7b2d8b', label: '> 20%  (major event)' },
            ].map(({ color, label }) => (
              <div key={label} className="outage-legend-row">
                <span className="outage-swatch" style={{ background: color }} />
                <span>{label}</span>
              </div>
            ))}
            <div className="outage-source">Updates every 15 min · PowerOutage.us</div>
          </div>
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 2: Append remaining styles to src/App.css**

```css
/* ── Radar scrubber ───────────────────────────────────────────────────────── */
.radar-scrubber {
  background: #0d1117;
  border-top: 1px solid #30363d;
  margin-top: 4px;
  padding: 8px;
}
.radar-scrubber-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}
.radar-label {
  color: #58a6ff;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.05em;
}
.radar-time { color: #8b949e; font-size: 10px; }
.radar-timeline {
  width: 100%;
  height: 4px;
  accent-color: #58a6ff;
  cursor: pointer;
  margin-bottom: 8px;
}
.radar-controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}
.radar-btn {
  background: none;
  border: 1px solid #30363d;
  border-radius: 4px;
  color: #8b949e;
  cursor: pointer;
  font-size: 12px;
  padding: 3px 7px;
  transition: background 0.1s, color 0.1s;
}
.radar-btn:hover { background: #21262d; color: #c9d1d9; }
.radar-play {
  background: #58a6ff;
  border-color: #58a6ff;
  color: white;
  border-radius: 50%;
  width: 28px;
  height: 28px;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
}
.radar-play:hover { background: #79b8ff; }
.radar-live { font-size: 9px; letter-spacing: 0.05em; font-weight: 600; }

/* ── Power outage legend ──────────────────────────────────────────────────── */
.outage-legend {
  background: #161b22;
  border-radius: 4px;
  margin: 8px 0 4px;
  padding: 8px;
}
.outage-legend-title {
  color: #8b949e;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.05em;
  margin-bottom: 6px;
}
.outage-legend-row {
  align-items: center;
  color: #8b949e;
  display: flex;
  font-size: 11px;
  gap: 8px;
  margin-bottom: 3px;
}
.outage-swatch {
  border-radius: 2px;
  display: inline-block;
  height: 10px;
  width: 18px;
  flex-shrink: 0;
}
.outage-source {
  color: #484f58;
  font-size: 10px;
  margin-top: 6px;
  text-align: center;
}
```

- [ ] **Step 3: Commit**

```bash
git add src/components/LayerPanel.jsx src/App.css
git commit -m "feat: full Weather and Power tab UI with radar scrubber"
```

---

### Task 8: power.js

**Files:**
- Create: `src/layers/power.js`

- [ ] **Step 1: Create src/layers/power.js**

```js
// src/layers/power.js

const state = {
  outages: { timer: null },
};

export const POWER_LAYER_DEFS = [
  { id: 'outages', label: 'US Outages', icon: '🔴' },
];

export function setupPowerSources(map) {
  // us-counties.json is served from /data/ as a static file
  if (!map.getSource('us-counties')) {
    map.addSource('us-counties', {
      type: 'geojson',
      data: '/data/us-counties.json',
      // promoteId tells Mapbox to use feature.id (the FIPS string) for feature-state
      promoteId: { 'us-counties': 'FIPS' },
    });
  }

  safeAddLayer(map, {
    id: 'power-outages-fill',
    type: 'fill',
    source: 'us-counties',
    paint: {
      'fill-color': [
        'step',
        ['coalesce', ['feature-state', 'pct'], 0],
        '#1a472a',
        0.001, '#d4a017',
        0.01,  '#e05a00',
        0.05,  '#c0392b',
        0.20,  '#7b2d8b',
      ],
      'fill-opacity': 0.6,
    },
    layout: { visibility: 'none' },
  });
  safeAddLayer(map, {
    id: 'power-outages-outline',
    type: 'line',
    source: 'us-counties',
    paint: { 'line-color': '#30363d', 'line-width': 0.3, 'line-opacity': 0.5 },
    layout: { visibility: 'none' },
  });
}

export async function showPowerLayer(map, layerId) {
  if (layerId === 'outages') {
    try { await _showOutages(map); }
    catch (err) { console.error('[outages]', err); }
  }
}

export function hidePowerLayer(map, layerId) {
  if (layerId === 'outages') _hideOutages(map);
}

async function _showOutages(map) {
  const poll = async () => {
    try {
      const res = await fetch('/poweroutage/api/v1/states');
      const states = await res.json();
      const counties = await fetchAllCounties(states);
      applyOutageFeatureState(map, counties);
    } catch (err) { console.error('[outages poll]', err); }
  };
  await poll();
  setVisibility(map, ['power-outages-fill', 'power-outages-outline'], 'visible');
  state.outages.timer = setInterval(poll, 15 * 60 * 1000);
}

function _hideOutages(map) {
  clearInterval(state.outages.timer);
  state.outages.timer = null;
  setVisibility(map, ['power-outages-fill', 'power-outages-outline'], 'none');
}

async function fetchAllCounties(states) {
  const results = [];
  // Batch 5 states at a time
  for (let i = 0; i < states.length; i += 5) {
    const batch = states.slice(i, i + 5);
    const batchResults = await Promise.all(
      batch.map(s =>
        fetch(`/poweroutage/api/v1/counties?stateid=${s.StateId}`)
          .then(r => r.json())
          .catch(() => [])
      )
    );
    results.push(...batchResults.flat());
  }
  return results;
}

function applyOutageFeatureState(map, counties) {
  counties.forEach(c => {
    const fips = String(c.CountyFIPS || '').padStart(5, '0');
    if (!fips || fips === '00000') return;
    const pct = computeOutagePct(c.CustomersOut, c.CustomersTracked);
    map.setFeatureState({ source: 'us-counties', id: fips }, { pct });
  });
}

// Pure — exported for testing
export function computeOutagePct(customersOut, customersTracked) {
  if (!customersTracked || customersTracked === 0) return 0;
  return customersOut / customersTracked;
}

function safeAddLayer(map, config) {
  if (!map.getLayer(config.id)) map.addLayer(config);
}

function setVisibility(map, layerIds, visibility) {
  layerIds.forEach(id => {
    try { map.setLayoutProperty(id, 'visibility', visibility); } catch {}
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add src/layers/power.js
git commit -m "feat: add power.js with US outage choropleth"
```

---

### Task 9: Wire weather/power init into App.jsx

**Files:**
- Modify: `src/App.jsx`

- [ ] **Step 1: Add imports at the top of App.jsx**

After the existing imports:
```js
import { setupWeatherSources } from './layers/weather';
import { setupPowerSources } from './layers/power';
```

- [ ] **Step 2: Call setup in the initial style.load handler**

Inside `initMap`, in the `m.on('style.load', ...)` callback, after `addAllLayers(m)`:

```js
m.on('style.load', () => {
  setupSources(m);
  addAirplaneImage(m, () => {
    addAllLayers(m);
    setupWeatherSources(m);   // ← add
    setupPowerSources(m);     // ← add
    setMapReady(true);
    if (!dataCache.current.cables) loadData('cables', m);
  });
});
```

- [ ] **Step 3: Call setup in the switchStyle style.load handler**

Inside `switchStyle`, in the `m.once('style.load', ...)` callback:

```js
m.once('style.load', () => {
  setupSources(m);
  addAirplaneImage(m, () => {
    addAllLayers(m);
    setupWeatherSources(m);   // ← add
    setupPowerSources(m);     // ← add
    setMapReady(true);
  });
});
```

- [ ] **Step 4: Full integration test**

```bash
npm run dev
```

Run through all layers:
1. WEATHER tab → toggle **Radar** → tiles appear, scrubber shows → hit ▶ → animation plays
2. Toggle **Satellite** → IR cloud imagery overlays
3. Toggle **NWS Alerts** → alert polygons appear (or silent if no active alerts)
4. Toggle **SPC Outlooks** → risk polygons appear over US
5. Toggle **Lightning** → yellow dots appear and fade by age
6. Toggle **Tropical Storms** → silent if off-season, storm tracks if active
7. Toggle **Wind Particles** → flowing colored streamlines animate
8. POWER tab → toggle **US Outages** → county choropleth fills the US in green/yellow/orange
9. Switch map style (satellite → dark) → all active layers restore correctly

- [ ] **Step 5: Commit**

```bash
git add src/App.jsx
git commit -m "feat: initialize weather and power sources on map style load"
```

---

### Task 10: Tests for pure parsing functions

**Files:**
- Create: `src/layers/weather.test.js`
- Create: `src/layers/power.test.js`

- [ ] **Step 1: Create src/layers/weather.test.js**

```js
// src/layers/weather.test.js
import { describe, it, expect } from 'vitest';
import { parseNWSAlerts, parseNHCStorms, parseSPCOutlook } from './weather';

describe('parseNWSAlerts', () => {
  it('extracts features with the correct color for Tornado Warning', () => {
    const input = {
      features: [{
        geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] },
        properties: { event: 'Tornado Warning', areaDesc: 'Test County', expires: '2026-01-01T00:00:00Z', headline: 'Test' },
      }],
    };
    const result = parseNWSAlerts(input);
    expect(result.type).toBe('FeatureCollection');
    expect(result.features).toHaveLength(1);
    expect(result.features[0].properties.fillColor).toBe('#ff0000');
    expect(result.features[0].properties.event).toBe('Tornado Warning');
  });

  it('uses default yellow for unknown event types', () => {
    const input = {
      features: [{
        geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] },
        properties: { event: 'Dense Fog Advisory', areaDesc: 'Coast', expires: '', headline: '' },
      }],
    };
    const result = parseNWSAlerts(input);
    expect(result.features[0].properties.fillColor).toBe('#ffff00');
  });

  it('filters out features with null geometry', () => {
    const input = {
      features: [
        { geometry: null, properties: { event: 'Tornado Warning', areaDesc: '', expires: '', headline: '' } },
        { geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] }, properties: { event: 'Flood Warning', areaDesc: '', expires: '', headline: '' } },
      ],
    };
    const result = parseNWSAlerts(input);
    expect(result.features).toHaveLength(1);
  });

  it('returns empty FeatureCollection for empty input', () => {
    const result = parseNWSAlerts({ features: [] });
    expect(result.features).toHaveLength(0);
  });
});

describe('parseNHCStorms', () => {
  it('creates a point feature for each active storm', () => {
    const input = {
      activeStorms: [{
        name: 'HURRICANE ALPHA', latitudeNumeric: 25.5, longitudeNumeric: -75.2,
        intensity: 120, basin: 'al', track: [],
      }],
    };
    const result = parseNHCStorms(input);
    const points = result.features.filter(f => f.properties.type === 'point');
    expect(points).toHaveLength(1);
    expect(points[0].properties.name).toBe('HURRICANE ALPHA');
    expect(points[0].geometry.coordinates).toEqual([-75.2, 25.5]);
  });

  it('creates a track line when track has 2+ points', () => {
    const input = {
      activeStorms: [{
        name: 'TROPICAL STORM BETA', latitudeNumeric: 20, longitudeNumeric: -80,
        intensity: 45, basin: 'al',
        track: [{ lat: 18, lon: -82 }, { lat: 20, lon: -80 }, { lat: 22, lon: -78 }],
      }],
    };
    const result = parseNHCStorms(input);
    const tracks = result.features.filter(f => f.properties.type === 'track');
    expect(tracks).toHaveLength(1);
    expect(tracks[0].geometry.coordinates).toHaveLength(3);
  });

  it('skips storm track when track has fewer than 2 points', () => {
    const input = {
      activeStorms: [{
        name: 'TROPICAL DEPRESSION ONE', latitudeNumeric: 15, longitudeNumeric: -70,
        intensity: 30, basin: 'al',
        track: [{ lat: 15, lon: -70 }],
      }],
    };
    const result = parseNHCStorms(input);
    const tracks = result.features.filter(f => f.properties.type === 'track');
    expect(tracks).toHaveLength(0);
  });

  it('handles empty activeStorms gracefully', () => {
    const result = parseNHCStorms({ activeStorms: [] });
    expect(result.features).toHaveLength(0);
  });
});

describe('parseSPCOutlook', () => {
  it('maps LABEL2 to the correct fill color', () => {
    const input = {
      features: [{
        geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] },
        properties: { LABEL: 'ENH', LABEL2: 'ENH' },
      }],
    };
    const result = parseSPCOutlook(input);
    expect(result.features[0].properties.fillColor).toBe('#ff8c00');
  });

  it('falls back to LABEL when LABEL2 is absent', () => {
    const input = {
      features: [{
        geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] },
        properties: { LABEL: 'MDT' },
      }],
    };
    const result = parseSPCOutlook(input);
    expect(result.features[0].properties.fillColor).toBe('#ff0000');
  });

  it('uses grey for unrecognised risk categories', () => {
    const input = {
      features: [{
        geometry: { type: 'Polygon', coordinates: [[[0,0],[1,0],[1,1],[0,0]]] },
        properties: { LABEL: 'UNKN' },
      }],
    };
    const result = parseSPCOutlook(input);
    expect(result.features[0].properties.fillColor).toBe('#888888');
  });
});
```

- [ ] **Step 2: Create src/layers/power.test.js**

```js
// src/layers/power.test.js
import { describe, it, expect } from 'vitest';
import { computeOutagePct } from './power';

describe('computeOutagePct', () => {
  it('returns the ratio of out/tracked', () => {
    expect(computeOutagePct(100, 1000)).toBeCloseTo(0.1);
  });

  it('returns 0 when customersTracked is 0', () => {
    expect(computeOutagePct(50, 0)).toBe(0);
  });

  it('returns 0 when customersTracked is null', () => {
    expect(computeOutagePct(50, null)).toBe(0);
  });

  it('returns 0 when customersTracked is undefined', () => {
    expect(computeOutagePct(50, undefined)).toBe(0);
  });

  it('returns 1.0 when all customers are out', () => {
    expect(computeOutagePct(500, 500)).toBe(1);
  });

  it('handles zero customers out', () => {
    expect(computeOutagePct(0, 1000)).toBe(0);
  });
});
```

- [ ] **Step 3: Run all tests**

```bash
cd "f:/intro_to_agents 3-23/globe"
npm test
```

Expected:
```
✓ src/layers/weather.test.js (11 tests)
✓ src/layers/power.test.js   (6 tests)

Test Files  2 passed
Tests      17 passed
```

- [ ] **Step 4: Commit**

```bash
git add src/layers/weather.test.js src/layers/power.test.js
git commit -m "test: add unit tests for weather and power parsing functions"
```

---

## Self-Review Checklist

- All 7 weather layers implemented in a single `weather.js` (Tasks 6, 9 covered inline) ✓
- Power outage choropleth in `power.js` (Task 8) ✓
- Tab bar matches approved mockup — Intel/Weather/Power with correct accent colors ✓
- Radar scrubber: play/pause/step/LIVE, timeline range input, shows only when radar is ON ✓
- Vite proxies for all 7 data sources ✓
- US counties TopoJSON → GeoJSON fetch script ✓
- `setupWeatherSources` + `setupPowerSources` called on every `style.load` (initial + style swap) ✓
- Active weather/power layers restored after style swap via `useEffect` on `mapReady` ✓
- Pure functions tested: `parseNWSAlerts`, `parseNHCStorms`, `parseSPCOutlook`, `computeOutagePct` ✓
- `setVisibility` helper defined in both `weather.js` and `power.js` (two isolated files — acceptable) ✓
- `WEATHER_MAPBOX_LAYERS` exported for App.jsx click handler registration ✓
- `promoteId` on us-counties source so `setFeatureState` can key by FIPS ✓
