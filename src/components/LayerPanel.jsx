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
      if (on) showWeatherLayer(mapRef.current, id).catch(console.error);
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
      if (on) showPowerLayer(mapRef.current, id).catch(console.error);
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
                  setRadarPlaying(false);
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
