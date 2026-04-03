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
      // promoteId must be a plain string for GeoJSON sources (object form is for vector tiles only)
      promoteId: 'FIPS',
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
      if (!res.ok) {
        console.warn(`[outages poll] API returned ${res.status}`, res.statusText);
        return;
      }
      const text = await res.text();
      if (!text) {
        console.warn('[outages poll] Empty response from API');
        return;
      }
      const states = JSON.parse(text);
      if (!states || states.length === 0) {
        console.warn('[outages poll] No states returned from API');
        return;
      }
      const counties = await fetchAllCounties(states);
      console.log(`[outages poll] Fetched ${counties.length} counties with outage data`);
      applyOutageFeatureState(map, counties);
    } catch (err) {
      console.error('[outages poll]', err.message);
    }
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
  if (!counties || counties.length === 0) {
    console.warn('[outages] No county data received — layer will show all green');
    return;
  }
  let applied = 0;
  counties.forEach(c => {
    const fips = String(c.CountyFIPS || '').padStart(5, '0');
    if (!fips || fips === '00000') return;
    const pct = computeOutagePct(c.CustomersOut, c.CustomersTracked);
    try {
      map.setFeatureState({ source: 'us-counties', id: fips }, { pct });
      applied++;
    } catch (e) {
      if (applied === 0) console.error('[outages] setFeatureState failed:', e.message);
    }
  });
  if (applied === 0) {
    console.warn('[outages] Failed to apply feature states — check if us-counties source exists');
  }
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
