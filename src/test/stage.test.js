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
