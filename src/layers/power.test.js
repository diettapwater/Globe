// src/layers/power.test.js
import { describe, it, expect } from 'vitest';
import { computeOutagePct } from './power';

describe('computeOutagePct', () => {
  it('returns the ratio of out/tracked', () => {
    expect(computeOutagePct(100, 1000)).toBeCloseTo(0.1);
  });

  it('returns 0 for zero outages', () => {
    expect(computeOutagePct(0, 1000)).toBe(0);
  });

  it('returns 0 when customersTracked is zero', () => {
    expect(computeOutagePct(0, 0)).toBe(0);
  });

  it('returns 0 when customersTracked is falsy (undefined)', () => {
    expect(computeOutagePct(50, undefined)).toBe(0);
  });

  it('returns 1 when all customers are out', () => {
    expect(computeOutagePct(500, 500)).toBeCloseTo(1.0);
  });

  it('returns ratio greater than 1 if outages exceed tracked (no clamping)', () => {
    // The implementation does not clamp — it's a raw division
    expect(computeOutagePct(1500, 1000)).toBeCloseTo(1.5);
  });
});
