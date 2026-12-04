import { describe, it, expect } from 'vitest';
import { tierOf, placeText, certificateList } from '../lib/certificates.js';
import { startDiv, div, playOut } from './helpers.js';
import { rankings } from '../lib/rankings.js';

describe('certificates', () => {
  it('picks the design by place', () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(tierOf)).toEqual(['special', 'special', 'special', 'honor', 'honor', 'regular', 'regular']);
    expect([1, 2, 3, 5, 6, 10, 11, 22].map(placeText)).toEqual(['Top 1', 'Top 2', 'Top 3', 'Top 5', 'Top 6', 'Top 10', 'Thank you for participating', 'Thank you for participating']);
  });
  it('one certificate per ranked player, split into the laminated batch and the rest', () => {
    let { s, divId } = startDiv(12);
    s = playOut(s, divId);
    const { ranked } = rankings(div(s, divId));
    const top = certificateList(ranked, 'top');
    const mid = certificateList(ranked, 'mid');
    const rest = certificateList(ranked, 'rest');
    expect(top.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(mid.map((c) => c.rank)).toEqual([6, 7, 8, 9, 10]);
    expect(rest.map((c) => c.rank)).toEqual([11, 12]);
    expect(mid.every((c) => c.tier === 'regular')).toBe(true);
    expect(rest.every((c) => c.tier === 'regular')).toBe(true);
  });
});

import { certFileName } from '../components/Certificates.jsx';
describe('certificate file names', () => {
  it('sort by place and are safe for Windows', () => {
    expect(certFileName({ rank: 1, name: 'Pedro Santos' })).toBe('01 TOP 1 - Pedro Santos.pdf');
    expect(certFileName({ rank: 7, name: 'Jose Rizal' })).toBe('07 TOP 7 - Jose Rizal.pdf');
    expect(certFileName({ rank: 12, name: 'Ana "AJ" / Cruz?' })).toBe('12 - Ana AJ Cruz.pdf');
  });
});
