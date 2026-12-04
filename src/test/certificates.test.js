import { describe, it, expect } from 'vitest';
import { tierOf, placeText, certificateList } from '../lib/certificates.js';
import { startDiv, div, playOut } from './helpers.js';
import { rankings } from '../lib/rankings.js';

describe('certificates', () => {
  it('picks the design by place', () => {
    expect([1, 2, 3, 4, 5, 6, 20].map(tierOf)).toEqual(['special', 'special', 'special', 'honor', 'honor', 'regular', 'regular']);
    expect([1, 2, 3, 4, 11, 21, 22].map(placeText)).toEqual(['1st Place · Champion', '2nd Place', '3rd Place', '4th Place', '11th Place', '21st Place', '22nd Place']);
  });
  it('one certificate per ranked player, split into the laminated batch and the rest', () => {
    let { s, divId } = startDiv(12);
    s = playOut(s, divId);
    const { ranked } = rankings(div(s, divId));
    const top = certificateList(ranked, 'top');
    const rest = certificateList(ranked, 'rest');
    expect(top.map((c) => c.rank)).toEqual([1, 2, 3, 4, 5]);
    expect(top.length + rest.length).toBe(12);
    expect(rest.every((c) => c.tier === 'regular')).toBe(true);
  });
});
