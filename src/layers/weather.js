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
  // cone layer ready for future NHC cone polygon data; always empty for now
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
        tiles: [`/tilecache${path}/256/{z}/{x}/{y}/2/1_1.png`],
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
        tiles: [`/tilecache${path}/256/{z}/{x}/{y}/0/0_0.png`],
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
      if (!res.ok) {
        console.warn('[alerts] API returned', res.status);
        return;
      }
      const text = await res.text();
      if (!text || text.startsWith('<!DOCTYPE')) {
        console.warn('[alerts] Received HTML instead of JSON');
        return;
      }
      const data = JSON.parse(text);
      map.getSource('weather-alerts')?.setData(parseNWSAlerts(data));
    } catch (err) { console.error('[alerts]', err.message); }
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
      if (!res.ok) {
        console.warn('[lightning] API returned', res.status);
        return;
      }
      const text = await res.text();
      if (!text || text.startsWith('<!DOCTYPE') || text.startsWith('<?xml')) {
        console.warn('[lightning] Blitzortung endpoint is broken (returns HTML instead of JSON). Public API may be down.');
        return;
      }
      const data = JSON.parse(text);
      const now = Math.floor(Date.now() / 1000);
      const features = (data.time || [])
        .map((t, i) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [data.lon[i], data.lat[i]] },
          properties: { age: now - t },
        }))
        .filter(f => f.properties.age <= 1800);
      map.getSource('weather-lightning')?.setData({ type: 'FeatureCollection', features });
    } catch (err) {
      if (!state.lightning.errorLogged) {
        console.warn('[lightning]', err.message);
        state.lightning.errorLogged = true;
      }
    }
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
      if (!res.ok) {
        console.warn('[spc] API returned', res.status, '— SPC geojson endpoint may have moved or been deprecated');
        return;
      }
      const text = await res.text();
      if (!text || text.startsWith('<!DOCTYPE') || text.startsWith('<?xml')) {
        console.warn('[spc] Received HTML instead of JSON');
        return;
      }
      const data = JSON.parse(text);
      map.getSource('weather-spc')?.setData(parseSPCOutlook(data));
    } catch (err) {
      if (!state.spc.errorLogged) {
        console.warn('[spc]', err.message);
        state.spc.errorLogged = true;
      }
    }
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
      fillColor: SPC_COLORS[f.properties?.LABEL] || '#888888',
    },
  }));
  return { type: 'FeatureCollection', features };
}

// ── Wind Particles ────────────────────────────────────────────────────────────

async function _showWind(map) {
  if (state.wind.animFrame) _hideWind(map);  // cancel existing loop before re-initializing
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
