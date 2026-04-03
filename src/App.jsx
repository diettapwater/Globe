import { useEffect, useRef, useState, useCallback } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import './App.css';
import LayerPanel from './components/LayerPanel';
import { setupWeatherSources } from './layers/weather';
import { setupPowerSources } from './layers/power';

// ── Constants ────────────────────────────────────────────────────────────────

const STYLES = {
  satellite: 'mapbox://styles/mapbox/satellite-streets-v12',
  streets:   'mapbox://styles/mapbox/streets-v12',
  outdoors:  'mapbox://styles/mapbox/outdoors-v12',
  dark:      'mapbox://styles/mapbox/dark-v11',
};

// Try TeleGeography direct first (they allow CORS from their own site), then GitHub mirror
async function fetchJSON(urls) {
  for (const url of urls) {
    try {
      const r = await fetch(url);
      if (r.ok) return r.json();
    } catch { /* try next */ }
  }
  throw new Error('All URLs failed');
}
const CABLE_URLS   = ['/data/cable-geo.json'];
const LANDING_URLS = ['/data/landing-point-geo.json'];
const OSM_LAYERS = ['power', 'pipelines', 'military', 'gov'];
const OPENSKY_URL = '/opensky/api/states/all';

const AIRPLANE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="28" height="28">
  <path fill="#00ccff" stroke="#001a33" stroke-width="0.8"
    d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/>
</svg>`;

const LAYER_DEFS = [
  { id: 'cables',    label: 'Submarine Cables', icon: '〜', color: '#0088ff' },
  { id: 'flights',   label: 'Live Flights',      icon: '✈',  color: '#00ccff' },
  { id: 'webcams',   label: 'Public Webcams',    icon: '📷', color: '#00ff88' },
  { id: 'power',     label: 'Power Plants',      icon: '⚡', color: '#ffcc00' },
  { id: 'pipelines', label: 'Gas & Oil Pipes',   icon: '🛢', color: '#ff6600' },
  { id: 'military',  label: 'Military Sites',    icon: '🎯', color: '#ff4444' },
  { id: 'gov',       label: 'Gov & Law',         icon: '🏛', color: '#cc88ff' },
  { id: 'traffic',   label: '511 Traffic Cams',  icon: '🚦', color: '#ffaa00' },
];

// Map of layer toggle id → mapbox layer ids
const LAYER_MAP = {
  cables:    ['cables-line', 'cable-points-dot'],
  flights:   ['flights-sym'],
  webcams:   ['webcams-circle'],
  power:     ['power-circle'],
  pipelines: ['pipelines-line'],
  military:  ['military-circle'],
  gov:       ['gov-circle'],
  traffic:   ['traffic-circle'],
};

// ── OSM helpers ───────────────────────────────────────────────────────────────

function osmToGeoJSON(osmData) {
  const nodes = {};
  osmData.elements.forEach(e => {
    if (e.type === 'node') nodes[e.id] = [e.lon, e.lat];
  });
  const features = osmData.elements.flatMap(e => {
    if (e.type === 'node' && e.tags && Object.keys(e.tags).length > 0) {
      return [{ type: 'Feature', geometry: { type: 'Point', coordinates: [e.lon, e.lat] }, properties: e.tags }];
    }
    if (e.type === 'way' && e.nodes) {
      const coords = e.nodes.map(id => nodes[id]).filter(Boolean);
      if (coords.length < 2) return [];
      return [{ type: 'Feature', geometry: { type: 'LineString', coordinates: coords }, properties: e.tags || {} }];
    }
    return [];
  });
  return { type: 'FeatureCollection', features };
}

async function overpassFetch(bounds, filters) {
  const bb = `${bounds.getSouth()},${bounds.getWest()},${bounds.getNorth()},${bounds.getEast()}`;
  const parts = filters.flatMap(f => [`node${f}(${bb});`, `way${f}(${bb});`]).join('\n');
  const query = `[out:json][timeout:25];\n(\n${parts}\n);\nout body;\n>;\nout skel qt;`;
  const r = await fetch('/overpass/api/interpreter', {
    method: 'POST',
    body: 'data=' + encodeURIComponent(query),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  if (!r.ok) {
    console.warn('[overpass]', r.status);
    return { type: 'FeatureCollection', features: [] };
  }
  const text = await r.text();
  if (!text || text.startsWith('<?xml')) {
    console.warn('[overpass] Received XML instead of JSON');
    return { type: 'FeatureCollection', features: [] };
  }
  return osmToGeoJSON(JSON.parse(text));
}

function empty() {
  return { type: 'FeatureCollection', features: [] };
}

// ── Main component ───────────────────────────────────────────────────────────

export default function App() {
  const containerRef  = useRef(null);
  const mapRef        = useRef(null);
  const dataCache     = useRef({});
  const flightTimer   = useRef(null);
  const activeRef     = useRef({ cables: true });
  const windyRef      = useRef('');
  const trafficRef    = useRef('');
  const loadDataRef   = useRef(null); // stable ref so map event handlers can call loadData

  const [mapStyle,     setMapStyle]     = useState('satellite');
  const [terrain,      setTerrain]      = useState(false);
  const [activeLayers, setActiveLayers] = useState({ cables: true });
  const [counts,       setCounts]       = useState({});
  const [loading,      setLoading]      = useState({});
  const [mapReady,     setMapReady]     = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [mapboxToken,  setMapboxToken]  = useState(() => localStorage.getItem('mapbox_token') || '');
  const [windyKey,     setWindyKey]     = useState(() => localStorage.getItem('windy_key') || '');
  const [trafficKey,   setTrafficKey]   = useState(() => localStorage.getItem('traffic_key') || '');

  // keep refs in sync
  useEffect(() => { activeRef.current = activeLayers; }, [activeLayers]);
  useEffect(() => { windyRef.current = windyKey; }, [windyKey]);
  useEffect(() => { trafficRef.current = trafficKey; }, [trafficKey]);

  // ── Map init ─────────────────────────────────────────────────────────────

  const initMap = useCallback((token) => {
    if (mapRef.current) return;
    mapboxgl.accessToken = token;

    const m = new mapboxgl.Map({
      container: containerRef.current,
      style: STYLES.satellite,
      center: [0, 20],
      zoom: 2.2,
      projection: 'globe',
      antialias: true,
    });

    m.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'bottom-right');
    m.addControl(new mapboxgl.ScaleControl(), 'bottom-right');
    m.addControl(new mapboxgl.FullscreenControl(), 'bottom-right');

    m.on('style.load', () => {
      setupSources(m);
      addAirplaneImage(m, () => {
        addAllLayers(m);
        setupWeatherSources(m);
        setupPowerSources(m);
        setMapReady(true);
        // auto-load cables
        if (!dataCache.current.cables) loadData('cables', m);
      });
    });

    // Auto-load OSM layers when user zooms in to zoom >= 7
    m.on('zoomend', () => {
      if (m.getZoom() < 7) return;
      OSM_LAYERS.forEach(id => {
        if (activeRef.current[id] && !dataCache.current[id]) {
          loadDataRef.current?.(id, m);
        }
      });
    });

    m.on('click', (e) => onMapClick(e, m));
    m.on('mouseenter', Object.values(LAYER_MAP).flat(), () => { m.getCanvas().style.cursor = 'pointer'; });
    m.on('mouseleave', Object.values(LAYER_MAP).flat(), () => { m.getCanvas().style.cursor = ''; });

    mapRef.current = m;
  }, []);

  useEffect(() => {
    if (mapboxToken) {
      initMap(mapboxToken);
    } else {
      setShowSettings(true);
    }
    return () => {
      clearInterval(flightTimer.current);
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  // ── Map setup helpers ─────────────────────────────────────────────────────

  function setupSources(m) {
    // terrain DEM
    if (!m.getSource('mapbox-dem')) {
      m.addSource('mapbox-dem', {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512, maxzoom: 14,
      });
    }
    // data sources
    ['cables', 'cable-points', 'flights', 'webcams', 'power', 'pipelines', 'military', 'gov', 'traffic'].forEach(id => {
      if (!m.getSource(id)) {
        m.addSource(id, { type: 'geojson', data: dataCache.current[id] || empty() });
      } else {
        // restore cached data after style swap
        if (dataCache.current[id]) m.getSource(id).setData(dataCache.current[id]);
      }
    });
  }

  function addAirplaneImage(m, cb) {
    const img = new Image(28, 28);
    img.onload = () => {
      if (!m.hasImage('airplane')) m.addImage('airplane', img);
      cb();
    };
    img.src = 'data:image/svg+xml;base64,' + btoa(AIRPLANE_SVG);
  }

  function addAllLayers(m) {
    safeAddLayer(m, {
      id: 'cables-line', type: 'line', source: 'cables',
      paint: { 'line-color': ['get', 'color'], 'line-width': 1.5, 'line-opacity': 0.75 },
    });
    safeAddLayer(m, {
      id: 'cable-points-dot', type: 'circle', source: 'cable-points',
      paint: { 'circle-color': '#ff6600', 'circle-radius': 3, 'circle-opacity': 0.85 },
    });
    safeAddLayer(m, {
      id: 'flights-sym', type: 'symbol', source: 'flights',
      layout: {
        'icon-image': 'airplane', 'icon-size': 0.55,
        'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map',
        'icon-allow-overlap': true, 'icon-ignore-placement': true,
        'text-field': ['get', 'callsign'], 'text-size': 9,
        'text-offset': [0, 1.2], 'text-optional': true,
      },
      paint: { 'text-color': '#00ccff', 'text-halo-color': '#000', 'text-halo-width': 1 },
    });
    safeAddLayer(m, {
      id: 'webcams-circle', type: 'circle', source: 'webcams',
      paint: {
        'circle-color': '#00ff88', 'circle-radius': 6,
        'circle-stroke-width': 1.5, 'circle-stroke-color': '#004422', 'circle-opacity': 0.9,
      },
    });
    safeAddLayer(m, {
      id: 'power-circle', type: 'circle', source: 'power',
      paint: {
        'circle-color': ['match', ['get', 'plant:source'],
          'solar', '#ffcc00', 'wind', '#88ffcc', 'hydro', '#4488ff',
          'nuclear', '#ff4444', 'gas', '#ff8800', '#ffcc00'],
        'circle-radius': 5, 'circle-opacity': 0.85,
        'circle-stroke-width': 1, 'circle-stroke-color': '#222',
      },
    });
    safeAddLayer(m, {
      id: 'pipelines-line', type: 'line', source: 'pipelines',
      paint: { 'line-color': '#ff6600', 'line-width': 2, 'line-opacity': 0.7 },
    });
    safeAddLayer(m, {
      id: 'military-circle', type: 'circle', source: 'military',
      paint: {
        'circle-color': '#ff4444', 'circle-radius': 6, 'circle-opacity': 0.85,
        'circle-stroke-width': 1.5, 'circle-stroke-color': '#660000',
      },
    });
    safeAddLayer(m, {
      id: 'gov-circle', type: 'circle', source: 'gov',
      paint: {
        'circle-color': '#cc88ff', 'circle-radius': 5, 'circle-opacity': 0.85,
        'circle-stroke-width': 1, 'circle-stroke-color': '#440066',
      },
    });
    safeAddLayer(m, {
      id: 'traffic-circle', type: 'circle', source: 'traffic',
      paint: {
        'circle-color': '#ffaa00', 'circle-radius': 6, 'circle-opacity': 0.9,
        'circle-stroke-width': 1.5, 'circle-stroke-color': '#664400',
      },
    });

    // apply current visibility
    Object.entries(activeRef.current).forEach(([id, on]) => applyVisibility(m, id, on));
  }

  // ── Data loading ──────────────────────────────────────────────────────────

  const loadData = useCallback(async (layerId, m = mapRef.current) => {
    if (!m) return;
    setLoading(l => ({ ...l, [layerId]: true }));

    try {
      switch (layerId) {

        case 'cables': {
          const [cableGJ, ptGJ] = await Promise.all([
            fetchJSON(CABLE_URLS),
            fetchJSON(LANDING_URLS),
          ]);
          console.log('[cables] loaded', cableGJ.features?.length, 'cables,', ptGJ.features?.length, 'landing points');
          dataCache.current.cables = cableGJ;
          dataCache.current['cable-points'] = ptGJ;
          m.getSource('cables')?.setData(cableGJ);
          m.getSource('cable-points')?.setData(ptGJ);
          setCounts(c => ({ ...c, cables: `${cableGJ.features?.length ?? 0} cables` }));
          break;
        }

        case 'flights': {
          const poll = async () => {
            if (!activeRef.current.flights) return;
            const b = mapRef.current?.getBounds();
            if (!b) return;
            try {
              const url = `${OPENSKY_URL}?lamin=${b.getSouth()}&lomin=${b.getWest()}&lamax=${b.getNorth()}&lomax=${b.getEast()}`;
              const data = await fetch(url).then(r => r.json());
              const gj = {
                type: 'FeatureCollection',
                features: (data.states || [])
                  .filter(s => s[5] != null && s[6] != null)
                  .map(s => ({
                    type: 'Feature',
                    geometry: { type: 'Point', coordinates: [s[5], s[6]] },
                    properties: {
                      icao24: s[0], callsign: (s[1] || '').trim(),
                      country: s[2],
                      altitude: s[7] != null ? Math.round(s[7]) + ' m' : 'Ground',
                      speed: s[9] != null ? Math.round(s[9] * 1.944) + ' kts' : '—',
                      heading: s[10] || 0, onGround: s[8],
                    },
                  })),
              };
              dataCache.current.flights = gj;
              mapRef.current?.getSource('flights')?.setData(gj);
              setCounts(c => ({ ...c, flights: `${gj.features.length} aircraft` }));
            } catch { /* rate limited — skip cycle */ }
          };
          await poll();
          clearInterval(flightTimer.current);
          flightTimer.current = setInterval(poll, 30000);
          m.on('moveend', poll);
          break;
        }

        case 'webcams': {
          const key = windyRef.current;
          if (!key) { setShowSettings(true); return; }
          const b = m.getBounds();
          const res = await fetch(
            `/windy-api/webcams/api/v3/webcams?bbox=${b.getNorth()},${b.getEast()},${b.getSouth()},${b.getWest()}&limit=50&include=location,images,player,urls`,
            { headers: { 'x-windy-api-key': key } }
          );
          if (!res.ok) throw new Error(`Windy API ${res.status}: check your API key`);
          const data = await res.json();
const gj = {
            type: 'FeatureCollection',
            features: (data.webcams || [])
              .filter(c => c.location?.latitude ?? c.latitude)
              .map(c => {
                const lat = c.location?.latitude ?? c.latitude;
                const lng = c.location?.longitude ?? c.longitude;
                return {
                  type: 'Feature',
                  geometry: { type: 'Point', coordinates: [lng, lat] },
                  properties: {
                    id: c.webcamId, title: c.title,
                    thumb: c.images?.current?.icon || '',
                    playerUrl: c.player?.day || c.urls?.detail || '',
                  },
                };
              }),
          };
          dataCache.current.webcams = gj;
          m.getSource('webcams')?.setData(gj);
          setCounts(c => ({ ...c, webcams: `${gj.features.length} cameras` }));
          break;
        }

        case 'power': {
          if (m.getZoom() < 7) { setCounts(c => ({ ...c, power: 'zoom in to load' })); break; }
          const gjPow = await overpassFetch(m.getBounds(), ['["power"="plant"]']);
          dataCache.current.power = gjPow;
          m.getSource('power')?.setData(gjPow);
          setCounts(c => ({ ...c, power: `${gjPow.features.length} sites` }));
          registerMoveRefresh(m, 'power', ['["power"="plant"]', '["power"="generator"]'], 'power');
          break;
        }

        case 'pipelines': {
          if (m.getZoom() < 7) { setCounts(c => ({ ...c, pipelines: 'zoom in to load' })); break; }
          const gjPipe = await overpassFetch(m.getBounds(), ['["man_made"="pipeline"]']);
          dataCache.current.pipelines = gjPipe;
          m.getSource('pipelines')?.setData(gjPipe);
          const lines = gjPipe.features.filter(f => f.geometry.type === 'LineString').length;
          setCounts(c => ({ ...c, pipelines: `${lines} segments` }));
          registerMoveRefresh(m, 'pipelines', ['["man_made"="pipeline"]'], 'pipelines');
          break;
        }

        case 'military': {
          if (m.getZoom() < 7) { setCounts(c => ({ ...c, military: 'zoom in to load' })); break; }
          const gjMil = await overpassFetch(m.getBounds(), ['["military"]']);
          dataCache.current.military = gjMil;
          m.getSource('military')?.setData(gjMil);
          setCounts(c => ({ ...c, military: `${gjMil.features.length} sites` }));
          registerMoveRefresh(m, 'military', ['["military"]'], 'military');
          break;
        }

        case 'gov': {
          if (m.getZoom() < 7) { setCounts(c => ({ ...c, gov: 'zoom in to load' })); break; }
          const govFilters = ['["amenity"="courthouse"]', '["amenity"="police"]', '["amenity"="townhall"]'];
          const gjGov = await overpassFetch(m.getBounds(), govFilters);
          dataCache.current.gov = gjGov;
          m.getSource('gov')?.setData(gjGov);
          setCounts(c => ({ ...c, gov: `${gjGov.features.length} sites` }));
          registerMoveRefresh(m, 'gov', govFilters, 'gov');
          break;
        }

        case 'traffic': {
          const key = trafficRef.current;
          if (!key) { setShowSettings(true); break; }
          const res = await fetch(`/511-api/api/getcameras?key=${key}&format=json`);
          if (!res.ok) throw new Error(`511 API ${res.status}`);
          const all = await res.json();
          const bounds = m.getBounds();
          const visible = all.filter(c =>
            !c.Disabled && !c.Blocked &&
            c.Latitude >= bounds.getSouth() && c.Latitude <= bounds.getNorth() &&
            c.Longitude >= bounds.getWest() && c.Longitude <= bounds.getEast()
          );
          const gj = {
            type: 'FeatureCollection',
            features: visible.map(c => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [c.Longitude, c.Latitude] },
              properties: {
                name: c.Name, road: c.RoadwayName || '',
                direction: c.DirectionOfTravel || '',
                imageUrl: c.Url || '',
                videoUrl: c.VideoUrl || '',
              },
            })),
          };
          dataCache.current.traffic = gj;
          m.getSource('traffic')?.setData(gj);
          setCounts(c => ({ ...c, traffic: `${gj.features.length} cams` }));
          break;
        }
      }
    } catch (err) {
      console.error(layerId, err);
      setCounts(c => ({ ...c, [layerId]: 'error' }));
    }

    setLoading(l => ({ ...l, [layerId]: false }));
  }, []);

  // Keep ref in sync so map event handlers always call the latest version
  loadDataRef.current = loadData;

  // Refresh OSM data when map moves (scoped to viewport)
  const moveHandlers = useRef({});
  function registerMoveRefresh(m, layerId, filters, sourceId) {
    if (moveHandlers.current[layerId]) return; // already registered
    const handler = async () => {
      if (!activeRef.current[layerId]) return;
      const gj = await overpassFetch(m.getBounds(), filters);
      dataCache.current[sourceId] = gj;
      m.getSource(sourceId)?.setData(gj);
    };
    moveHandlers.current[layerId] = handler;
    m.on('moveend', handler);
  }

  // ── Layer toggle ──────────────────────────────────────────────────────────

  const toggleLayer = useCallback((layerId) => {
    setActiveLayers(prev => {
      const next = { ...prev, [layerId]: !prev[layerId] };
      const m = mapRef.current;
      if (m) applyVisibility(m, layerId, next[layerId]);
      if (next[layerId] && !dataCache.current[layerId]) loadData(layerId);
      return next;
    });
  }, [loadData]);

  // ── Style switch ──────────────────────────────────────────────────────────

  const switchStyle = useCallback((style) => {
    const m = mapRef.current;
    if (!m) return;
    setMapStyle(style);
    setMapReady(false);
    m.setStyle(STYLES[style]);
    // style.load fires → setupSources + addAllLayers re-run
    m.once('style.load', () => {
      setupSources(m);
      addAirplaneImage(m, () => {
        addAllLayers(m);
        setupWeatherSources(m);
        setupPowerSources(m);
        setMapReady(true);
      });
    });
  }, []);

  // ── Terrain ───────────────────────────────────────────────────────────────

  const toggleTerrain = useCallback(() => {
    const m = mapRef.current;
    if (!m || !mapReady) return;
    setTerrain(t => {
      const next = !t;
      if (next) {
        m.setTerrain({ source: 'mapbox-dem', exaggeration: 1.5 });
      } else {
        m.setTerrain(null);
      }
      return next;
    });
  }, [mapReady]);

  // ── Click popup ───────────────────────────────────────────────────────────

  const popupRef = useRef(null);

  function onMapClick(e, m) {
    const allLayerIds = Object.values(LAYER_MAP).flat();
    const existing = allLayerIds.filter(id => { try { return !!m.getLayer(id); } catch { return false; } });
    const features = m.queryRenderedFeatures(e.point, { layers: existing });
    if (!features.length) { popupRef.current?.remove(); return; }

    const f = features[0];
    const p = f.properties;
    let html = '';

    switch (f.layer.id) {
      case 'flights-sym':
        html = `<div class="pop-title">✈ ${p.callsign || p.icao24}</div>
                <div class="pop-row"><span>Country</span><b>${p.country}</b></div>
                <div class="pop-row"><span>Altitude</span><b>${p.altitude}</b></div>
                <div class="pop-row"><span>Speed</span><b>${p.speed}</b></div>
                ${p.onGround === 'true' ? '<div class="pop-badge">On ground</div>' : ''}`;
        break;
      case 'webcams-circle':
        html = `<div class="pop-title">📷 ${p.title}</div>
                ${p.thumb ? `<img src="${p.thumb}" class="pop-thumb">` : ''}
                <a href="${p.playerUrl}" target="_blank" class="pop-link">▶ Open live feed</a>`;
        break;
      case 'cables-line':
        html = `<div class="pop-title">〜 ${p.name}</div><div class="pop-row"><span>Type</span><b>Submarine cable</b></div>`;
        break;
      case 'cable-points-dot':
        html = `<div class="pop-title">⚓ ${p.name}</div><div class="pop-row"><span>Type</span><b>Cable landing point</b></div>`;
        break;
      case 'power-circle':
        html = `<div class="pop-title">⚡ ${p.name || 'Power facility'}</div>
                <div class="pop-row"><span>Fuel</span><b>${p['plant:source'] || p.power || '—'}</b></div>
                <div class="pop-row"><span>Capacity</span><b>${p['plant:output:electricity'] || '—'}</b></div>
                <div class="pop-row"><span>Operator</span><b>${p.operator || '—'}</b></div>`;
        break;
      case 'pipelines-line':
        html = `<div class="pop-title">🛢 Pipeline</div>
                <div class="pop-row"><span>Substance</span><b>${p.substance || p.type || '—'}</b></div>
                <div class="pop-row"><span>Operator</span><b>${p.operator || '—'}</b></div>`;
        break;
      case 'military-circle':
        html = `<div class="pop-title">🎯 ${p.name || 'Military site'}</div>
                <div class="pop-row"><span>Type</span><b>${p.military || '—'}</b></div>
                <div class="pop-row"><span>Access</span><b>${p.access || 'military'}</b></div>`;
        break;
      case 'gov-circle':
        html = `<div class="pop-title">🏛 ${p.name || 'Government site'}</div>
                <div class="pop-row"><span>Type</span><b>${p.amenity || p.government || '—'}</b></div>`;
        break;
      case 'traffic-circle':
        html = `<div class="pop-title">🚦 ${p.name}</div>
                <div class="pop-row"><span>Road</span><b>${p.road || '—'}</b></div>
                <div class="pop-row"><span>Direction</span><b>${p.direction || '—'}</b></div>
                ${p.imageUrl ? `<img src="${p.imageUrl}" class="pop-thumb" onerror="this.style.display='none'">` : ''}
                ${p.videoUrl ? `<a href="${p.videoUrl}" target="_blank" class="pop-link">▶ Open live feed</a>` : ''}`;
        break;
    }

    popupRef.current?.remove();
    popupRef.current = new mapboxgl.Popup({ maxWidth: '280px', className: 'geoint-popup' })
      .setLngLat(e.lngLat)
      .setHTML(html)
      .addTo(m);
  }

  // ── Save settings ─────────────────────────────────────────────────────────

  const saveSettings = useCallback((mb, wy, tk) => {
    if (mb && mb !== mapboxToken) {
      localStorage.setItem('mapbox_token', mb);
      setMapboxToken(mb);
      if (!mapRef.current) initMap(mb);
    }
    if (wy !== windyKey) {
      localStorage.setItem('windy_key', wy);
      setWindyKey(wy);
      windyRef.current = wy;
    }
    if (tk !== trafficKey) {
      localStorage.setItem('traffic_key', tk);
      setTrafficKey(tk);
      trafficRef.current = tk;
    }
    setShowSettings(false);
  }, [mapboxToken, windyKey, trafficKey, initMap]);

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="app">
      <div ref={containerRef} className="map" />

      {/* Top bar — style switcher */}
      <div className="style-bar">
        <span className="app-title">GEOINT</span>
        {Object.keys(STYLES).map(s => (
          <button key={s} className={`style-btn ${mapStyle === s ? 'active' : ''}`} onClick={() => switchStyle(s)}>
            {s}
          </button>
        ))}
        <button className={`style-btn ${terrain ? 'active' : ''}`} onClick={toggleTerrain}>
          3D terrain
        </button>
      </div>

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

      {/* Settings dialog */}
      {showSettings && (
        <SettingsDialog
          initialMb={mapboxToken}
          initialWy={windyKey}
          initialTk={trafficKey}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function safeAddLayer(m, config) {
  if (!m.getLayer(config.id)) m.addLayer(config);
}

function applyVisibility(m, layerId, on) {
  const ids = LAYER_MAP[layerId] || [];
  ids.forEach(id => {
    try { m.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'); } catch {}
  });
}

// ── SettingsDialog ────────────────────────────────────────────────────────────

function SettingsDialog({ initialMb, initialWy, initialTk, onSave, onClose }) {
  const [mb, setMb] = useState(initialMb);
  const [wy, setWy] = useState(initialWy);
  const [tk, setTk] = useState(initialTk);
  return (
    <div className="overlay">
      <div className="dialog">
        <h2>API Keys</h2>
        <label className="field-label">
          Mapbox Token
          <small> — <a href="https://account.mapbox.com/access-tokens/" target="_blank" rel="noreferrer">mapbox.com → Access Tokens</a></small>
        </label>
        <input className="field" value={mb} onChange={e => setMb(e.target.value)} placeholder="pk.eyJ1..." autoFocus />
        <label className="field-label">
          Windy API Key <small>(optional — for webcams)</small>
          <small> — <a href="https://api.windy.com/" target="_blank" rel="noreferrer">api.windy.com</a></small>
        </label>
        <input className="field" value={wy} onChange={e => setWy(e.target.value)} placeholder="Windy key..." />
        <label className="field-label">
          511 NY Traffic Cam Key <small>(optional — for traffic cams)</small>
          <small> — <a href="https://511ny.org/developers/help" target="_blank" rel="noreferrer">511ny.org/developers</a></small>
        </label>
        <input className="field" value={tk} onChange={e => setTk(e.target.value)} placeholder="511 NY key..." />
        <div className="dialog-row">
          <button className="btn" onClick={() => onSave(mb, wy, tk)}>Save & Apply</button>
          <button className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
