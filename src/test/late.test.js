import { describe, it, expect } from 'vitest';
import { run, makeDivision, div, playOut } from './helpers.js';
import { info } from '../lib/division.js';
import { lateJoinOpen } from '../lib/rounds.js';
import { rankings } from '../lib/rankings.js';

// 6 checked in + 1 not checked in at Start.
function withLate(n) {
  let { s, divId } = makeDivision(n);
  s = run(s, { type: 'ADD_PLAYERS', divId, names: ['Late Larry'], checkedIn: false });
  s = run(s, { type: 'START', divId });
  const larry = div(s, divId).players.find((p) => p.name === 'Late Larry').id;
  return { s, divId, larry };
}

const r1 = (s, divId) => div(s, divId).rounds[0];

describe('late players', () => {
  it('a late arrival during round 1 plays the player who had the bye', () => {
    let { s, divId, larry } = withLate(5); // 5 drawn: one bye
    const bye = r1(s, divId).byes[0].pid;
    s = run(s, { type: 'LATE_JOIN', divId, pid: larry });
    const r = r1(s, divId);
    expect(r.byes).toEqual([]);
    const m = r.matches.find((x) => x.b === larry);
    expect(m.a).toBe(bye);
    expect(r.queue).toContain(m.id);
    expect(new Set(r.matches.map((x) => x.id)).size).toBe(r.matches.length);
    expect(div(s, divId).drawn).toContain(larry);
    expect(div(s, divId).players.find((p) => p.id === larry).late).toBe(false);
  });

  it('with no bye the late player gets it, and the next late player plays them', () => {
    let { s, divId, larry } = withLate(6);
    s = run(s, { type: 'LATE_JOIN', divId, pid: larry });
    expect(r1(s, divId).byes.map((b) => b.pid)).toEqual([larry]);
    s = run(s, { type: 'LATE_JOIN', divId, name: 'Brand New' });
    const r = r1(s, divId);
    expect(r.byes).toEqual([]);
    expect(r.matches.some((m) => m.a === larry)).toBe(true);
    s = run(s, { type: 'LATE_JOIN', divId, name: 'brand new' }); // duplicate name: ignored
    expect(div(s, divId).players.length).toBe(8);
  });

  it('still allowed after some round 1 results, refused once round 2 exists', () => {
    let { s, divId, larry } = withLate(6);
    const m = info(div(s, divId)).queue[0];
    s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
    expect(lateJoinOpen(div(s, divId))).toBe(true);
    // finish round 1
    while (div(s, divId).rounds.length === 1) {
      const q = info(div(s, divId)).queue[0];
      s = run(s, { type: 'RECORD', divId, matchId: q.id, winner: q.a });
    }
    expect(lateJoinOpen(div(s, divId))).toBe(false);
    const before = s;
    s = run(s, { type: 'LATE_JOIN', divId, pid: larry });
    s = run(s, { type: 'LATE_JOIN', divId, name: 'Too Late' });
    expect(div(s, divId)).toBe(div(before, divId));
    expect(rankings(div(s, divId)).dq.map((e) => e.pid)).toContain(larry);
  });

  it('a division with late joiners plays out to a single champion with everyone ranked', () => {
    for (let rep = 0; rep < 30; rep++) {
      let { s, divId, larry } = withLate(4 + (rep % 9));
      s = run(s, { type: 'LATE_JOIN', divId, pid: larry });
      if (rep % 2) s = run(s, { type: 'LATE_JOIN', divId, name: 'Second Late' });
      s = playOut(s, divId);
      const d = div(s, divId);
      expect(info(d).stage).toBe('finished');
      const rk = rankings(d);
      expect(rk.ranked.length).toBe(d.drawn.length);
      expect(rk.ranked.map((e) => e.pid)).toContain(larry);
    }
  });
});
