// src/layers/weather.test.js
import { describe, it, expect } from 'vitest';
import { parseNWSAlerts, parseNHCStorms, parseSPCOutlook } from './weather';

describe('parseNWSAlerts', () => {
  it('returns a FeatureCollection', () => {
    const result = parseNWSAlerts({ features: [] });
    expect(result.type).toBe('FeatureCollection');
    expect(Array.isArray(result.features)).toBe(true);
  });

  it('maps Tornado Warning to red (#ff0000)', () => {
    const result = parseNWSAlerts({
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: {
          event: 'Tornado Warning',
          areaDesc: 'Test County',
          expires: '2025-01-01T00:00:00Z',
          headline: 'Test headline',
        },
      }],
    });
    expect(result.features).toHaveLength(1);
    expect(result.features[0].properties.fillColor).toBe('#ff0000');
  });

  it('maps unknown events to yellow (#ffff00) as default color', () => {
    const result = parseNWSAlerts({
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: {
          event: 'Frost Advisory',
          areaDesc: 'Test County',
          expires: '2025-01-01T00:00:00Z',
          headline: 'Test headline',
        },
      }],
    });
    expect(result.features[0].properties.fillColor).toBe('#ffff00');
  });

  it('filters out features with null geometry', () => {
    const result = parseNWSAlerts({
      features: [
        {
          type: 'Feature',
          geometry: null,
          properties: { event: 'Tornado Warning' },
        },
        {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [[]] },
          properties: { event: 'Flood Warning' },
        },
      ],
    });
    expect(result.features).toHaveLength(1);
    expect(result.features[0].properties.fillColor).toBe('#00ff00');
  });

  it('preserves area and headline in properties', () => {
    const result = parseNWSAlerts({
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: {
          event: 'Blizzard Warning',
          areaDesc: 'Some County',
          expires: '2025-06-01T00:00:00Z',
          headline: 'A blizzard is coming',
        },
      }],
    });
    const props = result.features[0].properties;
    expect(props.area).toBe('Some County');
    expect(props.headline).toBe('A blizzard is coming');
    expect(props.expires).toBe('2025-06-01T00:00:00Z');
  });
});

describe('parseNHCStorms', () => {
  it('returns a FeatureCollection for empty active storms', () => {
    const result = parseNHCStorms({ activeStorms: [] });
    expect(result.type).toBe('FeatureCollection');
    expect(result.features).toHaveLength(0);
  });

  it('skips storm without latitudeNumeric/longitudeNumeric', () => {
    const result = parseNHCStorms({
      activeStorms: [{
        name: 'Tropical Storm Alpha',
        id: 'al012025',
        intensity: '50',
        basin: 'al',
        // no latitudeNumeric / longitudeNumeric
      }],
    });
    expect(result.features).toHaveLength(0);
  });

  it('creates a point feature for storm with numeric coordinates', () => {
    const result = parseNHCStorms({
      activeStorms: [{
        name: 'Tropical Storm Alpha',
        id: 'al012025',
        latitudeNumeric: 25.0,
        longitudeNumeric: -80.0,
        intensity: '50',
        basin: 'al',
      }],
    });
    const pointFeatures = result.features.filter(f => f.properties.type === 'point');
    expect(pointFeatures).toHaveLength(1);
    expect(pointFeatures[0].properties.name).toBe('Tropical Storm Alpha');
    expect(pointFeatures[0].geometry.coordinates).toEqual([-80.0, 25.0]);
  });

  it('creates a track LineString when storm has 2+ track points', () => {
    const result = parseNHCStorms({
      activeStorms: [{
        name: 'Hurricane Beta',
        latitudeNumeric: 20.0,
        longitudeNumeric: -75.0,
        intensity: '90',
        basin: 'al',
        track: [
          { lat: 18.0, lon: -70.0 },
          { lat: 20.0, lon: -75.0 },
          { lat: 22.0, lon: -80.0 },
        ],
      }],
    });
    const trackFeatures = result.features.filter(f => f.properties.type === 'track');
    expect(trackFeatures).toHaveLength(1);
    expect(trackFeatures[0].geometry.type).toBe('LineString');
    expect(trackFeatures[0].geometry.coordinates).toHaveLength(3);
  });

  it('does not create a track for fewer than 2 track points', () => {
    const result = parseNHCStorms({
      activeStorms: [{
        name: 'TD One',
        latitudeNumeric: 15.0,
        longitudeNumeric: -60.0,
        intensity: '30',
        basin: 'al',
        track: [{ lat: 15.0, lon: -60.0 }],
      }],
    });
    const trackFeatures = result.features.filter(f => f.properties.type === 'track');
    expect(trackFeatures).toHaveLength(0);
  });
});

describe('parseSPCOutlook', () => {
  it('returns a FeatureCollection for empty input', () => {
    const result = parseSPCOutlook({ type: 'FeatureCollection', features: [] });
    expect(result.type).toBe('FeatureCollection');
    expect(result.features).toHaveLength(0);
  });

  it('assigns correct fillColor for SLGT risk', () => {
    const result = parseSPCOutlook({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: { LABEL: 'SLGT', LABEL2: 'Slight' },
      }],
    });
    expect(result.features[0].properties.fillColor).toBe('#ffff00');
  });

  it('assigns correct fillColor for MDT risk', () => {
    const result = parseSPCOutlook({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: { LABEL: 'MDT', LABEL2: 'Moderate' },
      }],
    });
    expect(result.features[0].properties.fillColor).toBe('#ff0000');
  });

  it('uses fallback gray (#888888) for unknown LABEL', () => {
    const result = parseSPCOutlook({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: { LABEL: 'UNKN', LABEL2: 'Unknown' },
      }],
    });
    expect(result.features[0].properties.fillColor).toBe('#888888');
  });

  it('preserves original properties alongside fillColor', () => {
    const result = parseSPCOutlook({
      type: 'FeatureCollection',
      features: [{
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[]] },
        properties: { LABEL: 'ENH', LABEL2: 'Enhanced' },
      }],
    });
    const props = result.features[0].properties;
    expect(props.LABEL).toBe('ENH');
    expect(props.LABEL2).toBe('Enhanced');
    expect(props.fillColor).toBe('#ff8c00');
  });
});
