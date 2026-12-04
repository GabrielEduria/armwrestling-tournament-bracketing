import { describe, it, expect } from 'vitest';
import { stageLabel, isGrandFinal } from '../lib/rounds.js';
import { lifeClass } from '../components/ui.jsx';
import { makeDivision, run, div, playOut } from './helpers.js';
import { info } from '../lib/division.js';

const R = (n, pools, byes = 0) => ({ n, matches: pools.map((pool) => ({ pool })), byes: Array.from({ length: byes }, () => ({})) });

describe('round stage labels', () => {
  it('names rounds by how many are alive', () => {
    expect(stageLabel(R(1, ['W', 'W', 'W', 'W', 'W']))).toBe('Round 1'); // 10 alive
    expect(stageLabel(R(3, ['W', 'L', 'L', 'L']))).toBe('Quarterfinals'); // 8
    expect(stageLabel(R(3, ['W', 'L'], 1))).toBe('Quarterfinals'); // 5
    expect(stageLabel(R(4, ['W', 'L']))).toBe('Semifinals'); // 4
    expect(stageLabel(R(4, ['L'], 1))).toBe('Semifinals'); // 3
    expect(stageLabel(R(5, ['GF']))).toBe('Grand Final');
    expect(stageLabel(R(6, ['GF2']))).toBe('Grand Final, Deciding Match');
    expect(stageLabel(R(6, ['L']))).toBe('Round 6');
    expect(isGrandFinal(R(5, ['GF']))).toBe(true);
    expect(isGrandFinal(R(5, ['W']))).toBe(false);
  });

  it('a real division passes through the stages in order and ends with a Grand Final', () => {
    for (let rep = 0; rep < 20; rep++) {
      let { s, divId } = makeDivision(12);
      s = run(s, { type: 'START', divId });
      s = playOut(s, divId);
      const labels = div(s, divId).rounds.map(stageLabel);
      expect(labels.some((l) => l.startsWith('Grand Final'))).toBe(true);
      expect(info(div(s, divId)).stage).toBe('finished');
    }
  });
});

describe('name colour classes', () => {
  it('green unbeaten, red one loss, grey out', () => {
    expect(lifeClass(0)).toBe('life-0');
    expect(lifeClass(1)).toBe('life-1');
    expect(lifeClass(2)).toBe('life-out');
    expect(lifeClass(0, true)).toBe('life-out');
  });
});

import { restOrder } from '../lib/rounds.js';
describe('calling order of a new round', () => {
  const m = (id, pool, a, b, seq = null, kind = null) => ({ id, pool, a, b, seq, kind });
  it('keeps Winners before Losers and puts whoever just pulled last within the bracket', () => {
    const prev = { rounds: [{ matches: [m('o1', 'W', 'a', 'x', 1, 'result'), m('o2', 'W', 'b', 'y', 2, 'result'), m('o3', 'W', 'c', 'z', 3, 'result'), m('o4', 'W', 'd', 'w', 4, 'result')] }] };
    // c and d pulled last (seq 3, 4); x and w lost and are now in Losers
    const next = [m('n1', 'W', 'd', 'c'), m('n2', 'W', 'a', 'b'), m('n3', 'L', 'w', 'y'), m('n4', 'L', 'x', 'z')];
    expect(restOrder(prev, next)).toEqual(['n2', 'n1', 'n4', 'n3']);
  });
  it('never changes the pairings, and keeps the original order when nobody has pulled', () => {
    const next = [m('n1', 'W', 'a', 'b'), m('n2', 'W', 'c', 'd'), m('n3', 'L', 'e', 'f')];
    expect(restOrder({ rounds: [] }, next)).toEqual(['n1', 'n2', 'n3']);
  });
});

describe('nobody is called twice in a row unless they are the only option', () => {
  it('after every result, the next called match avoids the two who just pulled when it can', () => {
    let checked = 0;
    for (let rep = 0; rep < 200; rep++) {
      let { s, divId } = makeDivision(5 + (rep % 22));
      s = run(s, { type: 'START', divId });
      s = playOut(s, divId);
      const d = div(s, divId);
      const ms = d.rounds.flatMap((r) => r.matches.map((m) => ({ ...m, rn: r.n }))).filter((m) => m.kind === 'result').sort((a, b) => a.seq - b.seq);
      for (let k = 1; k < ms.length; k++) {
        const prev = ms[k - 1];
        const tired = (m) => [m.a, m.b].some((p) => p === prev.a || p === prev.b);
        if (!tired(ms[k])) continue;
        // allowed only if every match still open at that moment had one of them
        const stillOpen = ms.filter((m) => m.rn === ms[k].rn && m.seq >= ms[k].seq);
        expect(stillOpen.every(tired)).toBe(true);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(0); // the unavoidable ones (last players left) do happen
  });
});
