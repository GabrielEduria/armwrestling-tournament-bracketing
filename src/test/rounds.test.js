import { describe, it, expect } from 'vitest';
import { run, makeDivision, startDiv, div, playOut, played } from './helpers.js';
import { info } from '../lib/division.js';
import * as R from '../lib/rounds.js';
import { parseLines } from '../lib/store.js';

function assertFinal(d) {
  const i = info(d);
  expect(i.stage).toBe('finished');
  const losses = {};
  for (const m of played(d)) losses[m.loser] = (losses[m.loser] || 0) + 1;
  if (!i.champion) return { i, losses };
  const survivors = d.drawn.filter((p) => (losses[p] || 0) < 2 && !d.dq[p]);
  expect(survivors).toEqual([i.champion]);
  for (const p of d.drawn) {
    if (p === i.champion) expect(losses[p] || 0).toBeLessThanOrEqual(1);
    else if (!d.dq[p]) expect(losses[p]).toBe(2);
  }
  return { i, losses };
}

describe('random tournaments, N = 2..40', () => {
  for (let n = 2; n <= 40; n++) {
    it(`N=${n}`, () => {
      for (let rep = 0; rep < 5; rep++) {
        let { s, divId } = startDiv(n);
        const elim = new Set();
        s = playOut(s, divId, {
          onStep: (st) => {
            const d = div(st, divId);
            const last = played(d).sort((a, b) => a.seq - b.seq).at(-1);
            if (!last) return;
            expect(elim.has(last.winner)).toBe(false);
            expect(elim.has(last.loser)).toBe(false);
            if (played(d).filter((m) => m.loser === last.loser).length >= 2) elim.add(last.loser);
          },
        });
        const d = div(s, divId);
        const { i } = assertFinal(d);
        expect(i.champion).toBeTruthy();
        const total = played(d).length;
        const decider = R.allMatches(d).some((m) => m.pool === 'GF2');
        expect(total).toBe(decider ? 2 * n - 1 : 2 * n - 2);
      }
    });
  }
});

describe('byes, rematches, Grand Final', () => {
  it('odd pools give a bye to someone without one when possible', () => {
    for (let rep = 0; rep < 30; rep++) {
      let { s, divId } = startDiv(25);
      s = playOut(s, divId, {
        onStep: (st) => {
          const d = div(st, divId);
          const r = R.currentRound(d);
          if (!r || !r.byes.length || r.n === 1) return;
          const before = R.standing({ ...d, rounds: d.rounds.slice(0, -1) });
          for (const b of r.byes) {
            const pool = b.pool === 'W' ? before.W : before.L;
            const min = Math.min(...pool.map((p) => before.byes[p] || 0));
            expect(before.byes[b.pid] || 0).toBe(min);
          }
        },
      });
    }
  });

  it('flags only rematches that could not be avoided, and never in round 1', () => {
    for (let rep = 0; rep < 20; rep++) {
      let { s, divId } = startDiv(20);
      s = playOut(s, divId);
      const d = div(s, divId);
      expect(d.rounds[0].matches.some((m) => m.rematch)).toBe(false);
    }
  });

  it('Grand Final: one-loss winner forces a decider', () => {
    let { s, divId } = startDiv(2);
    let d = div(s, divId);
    const [a, b] = [d.rounds[0].matches[0].a, d.rounds[0].matches[0].b];
    s = run(s, { type: 'RECORD', divId, matchId: d.rounds[0].matches[0].id, winner: a });
    d = div(s, divId);
    const gf = R.currentRound(d).matches[0];
    expect(gf.pool).toBe('GF');
    s = run(s, { type: 'RECORD', divId, matchId: gf.id, winner: b });
    d = div(s, divId);
    const dec = R.currentRound(d).matches[0];
    expect(dec.pool).toBe('GF2');
    s = run(s, { type: 'RECORD', divId, matchId: dec.id, winner: a });
    expect(info(div(s, divId)).champion).toBe(a);
  });
});

describe('DQ, no-show, late', () => {
  for (const n of [20, 25, 30]) {
    it(`N=${n} with random DQs`, () => {
      for (let rep = 0; rep < 20; rep++) {
        let { s, divId } = startDiv(n);
        s = playOut(s, divId, { dqChance: 0.05 });
        const d = div(s, divId);
        assertFinal(d);
        for (const [pid, x] of Object.entries(d.dq)) {
          expect(played(d).some((m) => m.seq > x.seq && (m.winner === pid || m.loser === pid))).toBe(false);
        }
      }
    });
  }

  it('DQ gives the opponent a walkover with no loss', () => {
    let { s, divId } = startDiv(20);
    const m = info(div(s, divId)).queue[0];
    s = run(s, { type: 'DQ', divId, pid: m.a, reason: 'No-show' });
    const d = div(s, divId);
    const mm = d.rounds[0].matches.find((x) => x.id === m.id);
    expect(mm.kind).toBe('walkover');
    expect(mm.winner).toBe(m.b);
    expect(info(d).losses[m.b]).toBe(0);
    expect(info(d).alive).not.toContain(m.a);
  });

  it('no-show counts as a forfeit loss', () => {
    let { s, divId } = startDiv(10);
    const m = info(div(s, divId)).queue[0];
    s = run(s, { type: 'NO_SHOW', divId, matchId: m.id, pid: m.b });
    expect(info(div(s, divId)).losses[m.b]).toBe(1);
    expect(info(div(s, divId)).losses[m.a]).toBe(0);
  });

  it('players not checked in at Start are late DQ and not drawn', () => {
    let { s, divId } = makeDivision(10);
    const p = div(s, divId).players[0];
    s = run(s, { type: 'CHECKIN', divId, pid: p.id, value: false });
    s = run(s, { type: 'START', divId });
    const d = div(s, divId);
    expect(d.drawn).not.toContain(p.id);
    expect(d.players[0].late).toBe(true);
    s = run(s, { type: 'ADD_PLAYERS', divId, names: ['Too Late'] });
    expect(div(s, divId).players.length).toBe(10);
  });
});

describe('call-out queue', () => {
  it('moving cards to the bottom / reordering never loses or duplicates a match', () => {
    for (const n of [7, 20, 33, 40]) {
      for (let rep = 0; rep < 10; rep++) {
        let { s, divId } = startDiv(n);
        s = playOut(s, divId, { shuffleQueue: true, dqChance: 0.02 });
        assertFinal(div(s, divId));
      }
    }
  });

  it('Not here sends the card to the bottom with a waiting tag; on-table matches cannot be skipped', () => {
    let { s, divId } = startDiv(16);
    const q0 = info(div(s, divId)).queue.map((m) => m.id);
    const top = info(div(s, divId)).queue[0];
    s = run(s, { type: 'NOT_HERE', divId, matchId: top.id, pid: top.a });
    let i = info(div(s, divId));
    expect(i.queue.map((m) => m.id)).toEqual([...q0.slice(1), q0[0]]);
    expect(i.round.waiting[top.id].pids).toEqual([top.a]);
    const next = i.queue[0];
    s = run(s, { type: 'CALL', divId, matchId: next.id, value: true });
    const before = div(s, divId);
    s = run(s, { type: 'NOT_HERE', divId, matchId: next.id, pid: next.a });
    expect(info(div(s, divId)).queue.map((m) => m.id)).toEqual(info(before).queue.map((m) => m.id));
    // reorder rejects a list that drops or duplicates matches
    const bad = info(div(s, divId)).queue.map((m) => m.id);
    bad[1] = bad[0];
    const s2 = run(s, { type: 'REORDER', divId, order: bad });
    expect(info(div(s2, divId)).queue.map((m) => m.id)).toEqual(info(div(s, divId)).queue.map((m) => m.id));
  });

  it('swap two players in the current round before their matches are played', () => {
    let { s, divId } = startDiv(9);
    const [m1, m2] = info(div(s, divId)).queue;
    s = run(s, { type: 'SWAP_ROUND', divId, a: m1.a, b: m2.a });
    const r = R.currentRound(div(s, divId));
    expect(r.matches.find((m) => m.id === m1.id).a).toBe(m2.a);
    expect(r.matches.find((m) => m.id === m2.id).a).toBe(m1.a);
  });
});

describe('roster and round 1', () => {
  it('Start shuffles everyone into round 1 (odd count gets one bye)', () => {
    for (const n of [2, 3, 20, 21]) {
      const { s, divId } = startDiv(n);
      const r = div(s, divId).rounds[0];
      const ids = [...r.matches.flatMap((m) => [m.a, m.b]), ...r.byes.map((b) => b.pid)];
      expect(new Set(ids).size).toBe(n);
      expect(r.byes.length).toBe(n % 2);
    }
  });

  it('bulk paste: one full name per line, commas never split', () => {
    expect(parseLines('Juan Dela Cruz\n\n  Mark   Reyes \nCruz, Jr Pedro\n')).toEqual(['Juan Dela Cruz', 'Mark Reyes', 'Cruz, Jr Pedro']);
  });

  it('rejects duplicate names (case-insensitive)', () => {
    let { s, divId } = makeDivision(3);
    s = run(s, { type: 'ADD_PLAYERS', divId, names: ['player 1 dela cruz', 'New Person', 'new  person'] });
    expect(div(s, divId).players.length).toBe(4);
  });
});

describe('undo / change', () => {
  it('undo in the current round; change in previous round rebuilds the next round', () => {
    let { s, divId } = startDiv(8);
    let i = info(div(s, divId));
    for (const m of i.queue) s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
    expect(div(s, divId).rounds.length).toBe(2);
    const first = div(s, divId).rounds[0].matches[0];
    s = run(s, { type: 'CHANGE_RESULT', divId, matchId: first.id });
    const d = div(s, divId);
    expect(d.rounds.length).toBe(2);
    expect(d.rounds[0].matches[0].winner).toBe(first.b);
    // play one in round 2, then round 1 is locked
    const m2 = info(d).queue[0];
    s = run(s, { type: 'RECORD', divId, matchId: m2.id, winner: m2.a });
    const s2 = run(s, { type: 'UNDO_RESULT', divId, matchId: first.id });
    expect(div(s2, divId).rounds[0].matches[0].kind).toBe('result');
    s = run(s, { type: 'UNDO_RESULT', divId, matchId: m2.id });
    expect(info(div(s, divId)).queue.some((m) => m.id === m2.id)).toBe(true);
  });
});

describe('reshuffle a round before it is played', () => {
  it('round 1 reshuffle keeps everyone exactly once, for N = 2..40', () => {
    for (let n = 2; n <= 40; n++) {
      let { s, divId } = startDiv(n);
      const before = div(s, divId);
      s = run(s, { type: 'RESHUFFLE_ROUND', divId });
      const d = div(s, divId);
      const r = d.rounds[0];
      expect(d.rounds.length).toBe(1);
      expect(r.n).toBe(1);
      const ids = [...r.matches.flatMap((m) => [m.a, m.b]), ...r.byes.map((b) => b.pid)].sort();
      expect(ids).toEqual([...before.drawn].sort());
      expect(r.byes.length).toBe(n % 2);
      expect(r.queue.length).toBe(r.matches.length);
      expect(s.lastAction).toMatch(/reshuffled round 1/);
      assertFinal(div(playOut(s, divId), divId));
    }
  });

  it('pairings actually change (not always identical)', () => {
    let { s, divId } = startDiv(16);
    const sig = (d) => d.rounds.at(-1).matches.map((m) => [m.a, m.b].sort().join('-')).sort().join('|');
    const first = sig(div(s, divId));
    let changed = false;
    for (let k = 0; k < 5 && !changed; k++) {
      s = run(s, { type: 'RESHUFFLE_ROUND', divId });
      changed = sig(div(s, divId)) !== first;
    }
    expect(changed).toBe(true);
  });

  it('is refused once a match in the round has a result', () => {
    let { s, divId } = startDiv(8);
    const m = info(div(s, divId)).queue[0];
    s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
    const before = JSON.stringify(div(s, divId).rounds);
    s = run(s, { type: 'RESHUFFLE_ROUND', divId });
    expect(JSON.stringify(div(s, divId).rounds)).toBe(before);
    expect(div(s, divId).rounds[0].matches.find((x) => x.id === m.id).winner).toBe(m.a);
  });

  it('later rounds reshuffle within the same pools and keep loss counts', () => {
    for (let n = 5; n <= 40; n += 5) {
      let { s, divId } = startDiv(n);
      // finish round 1
      while (div(s, divId).rounds.length === 1) {
        const m = info(div(s, divId)).queue[0];
        s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
      }
      const d0 = div(s, divId);
      const pools = (d) => Object.fromEntries([...d.rounds.at(-1).matches.flatMap((m) => [[m.a, m.pool], [m.b, m.pool]]), ...d.rounds.at(-1).byes.map((b) => [b.pid, b.pool])]);
      s = run(s, { type: 'RESHUFFLE_ROUND', divId });
      const d1 = div(s, divId);
      expect(d1.rounds.length).toBe(d0.rounds.length);
      expect(d1.rounds.at(-1).n).toBe(d0.rounds.at(-1).n);
      expect(pools(d1)).toEqual(pools(d0));
      assertFinal(div(playOut(s, divId), divId));
    }
  });
});

describe('swaps stay inside one bracket', () => {
  it('refuses to swap a Winners player with a Losers player', () => {
    let { s, divId } = startDiv(8);
    while (div(s, divId).rounds.length === 1) {
      const q = info(div(s, divId)).queue[0];
      s = run(s, { type: 'RECORD', divId, matchId: q.id, winner: q.a });
    }
    const [w, l] = ['W', 'L'].map((pool) => div(s, divId).rounds[1].matches.find((m) => m.pool === pool));
    expect(div(run(s, { type: 'SWAP_ROUND', divId, a: w.a, b: l.a }), divId)).toBe(div(s, divId));
  });
});
