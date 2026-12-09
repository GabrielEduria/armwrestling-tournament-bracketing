import { describe, it, expect } from 'vitest';
import { startDiv, playOut, div } from './helpers.js';
import { bracketLayout, BOX_W } from '../lib/diagram.js';

describe('bracket diagram layout', () => {
  for (const n of [2, 5, 8, 13, 32]) {
    it(`draws every match and bye once, without overlaps (${n} players)`, () => {
      const { s, divId } = startDiv(n);
      const { rounds } = div(playOut(s, divId), divId);
      const { nodes, links, width, height } = bracketLayout(rounds);
      expect(nodes.length).toBe(rounds.reduce((t, r) => t + r.matches.length + r.byes.length, 0));
      expect(new Set(nodes.map((x) => x.id)).size).toBe(nodes.length);
      for (const a of nodes) {
        expect(a.x + BOX_W).toBeLessThanOrEqual(width);
        expect(a.y + a.h).toBeLessThanOrEqual(height);
        for (const b of nodes) if (a !== b && a.x === b.x) expect(a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true);
      }
      for (const l of links) expect(l.from.n).toBeLessThan(l.to.n);
    });
  }
});
