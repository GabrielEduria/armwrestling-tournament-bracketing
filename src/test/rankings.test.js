import { describe, it, expect } from 'vitest';
import { run, startDiv, div, playOut } from './helpers.js';
import { rankings, ordinal, rankingsCsv } from '../lib/rankings.js';
import { info, nameOf } from '../lib/division.js';

function check(d) {
  const { contention, ranked, dq, finished } = rankings(d);
  const all = [...contention, ...ranked, ...dq].map((e) => e.pid);
  // every drawn player appears exactly once
  expect(new Set(all).size).toBe(all.length);
  for (const p of d.drawn) expect(all).toContain(p);
  // no ties: places run 1, 2, 3 ... (after the players still in contention) with no gaps or repeats
  const start = finished ? 1 : contention.length + 1;
  ranked.forEach((e, k) => {
    expect(e.rank).toBe(start + k);
    expect(e.tie).toBe(false);
  });
  // same elimination round: more wins never ranks lower (when there are no manual moves)
  if (!(d.tieBreaks || []).length)
    for (const a of ranked) for (const b of ranked) if (a.status === 'out' && b.status === 'out' && a.round === b.round && a.wins > b.wins) expect(a.rank).toBeLessThan(b.rank);
  // later elimination never ranks lower
  for (const a of ranked) for (const b of ranked) if (a.round !== undefined && b.round !== undefined && a.round > b.round) expect(a.rank).toBeLessThan(b.rank);
  return { contention, ranked, dq, finished };
}

describe('rankings, N = 2..40', () => {
  for (let n = 2; n <= 40; n++) {
    it(`N=${n}`, () => {
      for (let rep = 0; rep < 4; rep++) {
        let { s, divId } = startDiv(n);
        s = playOut(s, divId, { onStep: (st) => void check(div(st, divId)) });
        const d = div(s, divId);
        const { ranked, contention, dq } = check(d);
        expect(contention.length).toBe(0);
        expect(dq.length).toBe(0);
        expect(ranked.length).toBe(n);
        expect(ranked.filter((e) => e.rank === 1).length).toBe(1);
        expect(ranked.filter((e) => e.rank === 2).length).toBe(1);
        expect(ranked[0].pid).toBe(info(d).champion);
        // 2nd = the loser of the last match (Grand Final or decider)
        const last = d.rounds.at(-1).matches[0];
        expect(ranked[1].pid).toBe(last.loser);
        expect(['GF', 'GF2']).toContain(last.pool);
      }
    });
  }
});

describe('order, DQ and CSV', () => {
  it('ordinals', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st']);
  });

  it('same-round tie-breakers: wins, then stronger eliminator, then later out', () => {
    for (let rep = 0; rep < 10; rep++) {
      let { s, divId } = startDiv(24);
      s = playOut(s, divId);
      const { ranked } = rankings(div(s, divId));
      const placeOf = Object.fromEntries(ranked.map((e) => [e.pid, e.rank]));
      const seqOut = {};
      for (const m of div(s, divId).rounds.flatMap((r) => r.matches)) if (m.loser && m.kind) seqOut[m.loser] = m.seq;
      for (let k = 1; k < ranked.length; k++) {
        const a = ranked[k - 1];
        const b = ranked[k];
        if (a.status !== 'out' || a.round !== b.round) continue;
        if (a.wins !== b.wins) expect(a.wins).toBeGreaterThan(b.wins);
        else if (placeOf[a.by] !== placeOf[b.by]) expect(placeOf[a.by]).toBeLessThan(placeOf[b.by]);
        else expect(seqOut[a.pid]).toBeGreaterThan(seqOut[b.pid]);
      }
    }
  });

  it('move up puts a player above the one before them, is saved, and reset restores', () => {
    let { s, divId } = startDiv(24);
    s = playOut(s, divId);
    const { ranked } = rankings(div(s, divId));
    const k = ranked.findIndex((e, j) => j > 0 && e.status === 'out' && ranked[j - 1].status === 'out' && ranked[j - 1].round === e.round);
    expect(k).toBeGreaterThan(0);
    const me = ranked[k];
    const prev = ranked[k - 1];
    s = run(s, { type: 'BREAK_TIE', divId, pid: me.pid, others: [prev.pid] });
    const after = rankings(div(s, divId)).ranked;
    expect(after.find((e) => e.pid === me.pid).rank).toBe(prev.rank);
    expect(after.find((e) => e.pid === prev.pid).rank).toBe(me.rank);
    check(div(s, divId));
    s = run(s, { type: 'CLEAR_TIES', divId, pids: me.roundGroup });
    expect(rankings(div(s, divId)).ranked.find((e) => e.pid === me.pid).rank).toBe(me.rank);
  });

  it('DQ and no-show players go to the bottom, unranked', () => {
    let { s, divId } = startDiv(12);
    const [m1, m2] = info(div(s, divId)).queue;
    s = run(s, { type: 'DQ', divId, pid: m1.a, reason: 'DQ' });
    s = playOut(s, divId);
    const r = rankings(div(s, divId));
    expect(r.dq.map((e) => e.pid)).toContain(m1.a);
    expect(r.ranked.map((e) => e.pid)).not.toContain(m1.a);
    expect(r.ranked.length + r.dq.length).toBe(12);
    const csv = rankingsCsv(div(s, divId), (p) => nameOf(div(s, divId), p));
    expect(csv.split('\r\n')[0]).toBe('"Rank","Name","Losses"');
    expect(csv).toContain('"1st"');
    expect(m2).toBeTruthy();
  });
});
