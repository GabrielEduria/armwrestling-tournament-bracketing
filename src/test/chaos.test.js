// Event-day stress test: random tournaments where the organizer presses every button in random
// order (results, no-shows, undo, change winner, DQ, late players, not here, call, swap, reshuffle,
// reorder, tie breaks), with a second laptop following through the sync documents.
// After every action: the bracket rules still hold, every screen's data can be computed, and the
// second laptop shows exactly the same division.
import { describe, it, expect } from 'vitest';
import { run, div, checkStep } from './helpers.js';
import { initialState, reduce } from '../lib/store.js';
import { info, canChange, resultFeed, nameOf } from '../lib/division.js';
import { rankings } from '../lib/rankings.js';
import { allMatches, stageLabel, lateJoinOpen } from '../lib/rounds.js';
import { toDoc, mergeCloud } from '../lib/sync.js';
import { randInt } from '../lib/random.js';

const pick = (xs) => xs[randInt(xs.length)];
const device = { id: 'laptopA', name: 'Laptop A' };

function lossesOk(d) {
  const i = info(d);
  for (const p of d.drawn) if ((i.losses[p] || 0) > 2) throw new Error(`player has ${i.losses[p]} losses`);
  // nobody plays twice in one round
  for (const r of d.rounds) {
    const seen = new Set();
    for (const m of r.matches) for (const p of [m.a, m.b]) {
      if (seen.has(p)) throw new Error(`round ${r.n}: player twice`);
      seen.add(p);
    }
    for (const b of r.byes) if (seen.has(b.pid)) throw new Error(`round ${r.n}: bye and match`);
  }
  // every name the screens show exists
  for (const m of allMatches(d)) for (const p of [m.a, m.b]) if (nameOf(d, p) === 'Unknown') throw new Error('unknown player in a match');
}

function screensData(d) {
  const i = info(d);
  resultFeed(d);
  const r = rankings(d);
  d.rounds.forEach(stageLabel);
  if (i.finished) {
    if (!i.champion && i.alive.length) throw new Error('finished without a champion');
    const ranks = r.ranked.map((e) => e.pid);
    if (new Set(ranks).size !== ranks.length) throw new Error('player ranked twice');
    // every drawn player is either ranked or listed as DQ (withdrew / no-show), never both, never missing
    const dqs = r.dq.map((e) => e.pid).filter((p) => d.drawn.includes(p));
    if (dqs.some((p) => ranks.includes(p))) throw new Error('player both ranked and DQ');
    if (ranks.length + dqs.length !== d.drawn.length) throw new Error(`ranked ${ranks.length} + DQ ${dqs.length} of ${d.drawn.length}`);
    // places are 1..n with no gaps
    r.ranked.forEach((e, k) => { if (e.rank !== k + 1) throw new Error('gap in places'); });
  }
}

function randomAction(s, divId, n) {
  const d = div(s, divId);
  const i = info(d);
  const r = randInt(100);
  const q = i.queue;
  const played = allMatches(d).filter((m) => m.kind === 'result' || m.kind === 'noshow');
  if (r < 4 && lateJoinOpen(d)) return { type: 'LATE_JOIN', divId, name: `Late Player ${n}` };
  if (r < 8 && played.length) return { type: 'UNDO_RESULT', divId, matchId: pick(played).id };
  if (r < 12 && played.length) return { type: 'CHANGE_RESULT', divId, matchId: pick(played).id };
  if (r < 14 && i.alive.length > 2) return { type: 'DQ', divId, pid: pick(i.alive), reason: 'Withdrew' };
  if (r < 20 && q.length) {
    const m = pick(q);
    return { type: 'NOT_HERE', divId, matchId: m.id, pid: randInt(2) ? m.a : m.b };
  }
  if (r < 23 && q.length) return { type: 'HERE_NOW', divId, matchId: pick(q).id };
  if (r < 28 && q.length) return { type: 'CALL', divId, matchId: pick(q).id, value: !!randInt(2) };
  if (r < 31 && i.round) {
    const ps = [...i.round.matches.filter((m) => !m.kind).flatMap((m) => [m.a, m.b]), ...i.round.byes.map((b) => b.pid)];
    if (ps.length > 1) return { type: 'SWAP_ROUND', divId, a: pick(ps), b: pick(ps) };
  }
  if (r < 33) return { type: 'RESHUFFLE_ROUND', divId };
  if (r < 36 && q.length > 1) {
    const ids = q.map((m) => m.id);
    const [x] = ids.splice(randInt(ids.length), 1);
    ids.splice(randInt(ids.length + 1), 0, x);
    return { type: 'REORDER', divId, order: ids };
  }
  if (r < 38 && i.finished) {
    const ids = rankings(d).ranked.map((e) => e.pid);
    if (ids.length > 1) return { type: 'BREAK_TIE', divId, pid: ids[1], others: [ids[0]] };
  }
  if (!q.length) return null;
  const m = r < 80 ? q[0] : pick(q);
  if (r % 9 === 0) return { type: 'NO_SHOW', divId, matchId: m.id, pid: randInt(2) ? m.a : m.b };
  return { type: 'RECORD', divId, matchId: m.id, winner: randInt(2) ? m.a : m.b };
}

function tournament(size) {
  let s = run(initialState(), { type: 'ADD_DIVISION', name: 'Heavyweight' });
  const divId = s.divisions[0].id;
  const names = Array.from({ length: size }, (_, k) => `Player ${k + 1} Santos`);
  s = run(s, { type: 'ADD_PLAYERS', divId, names, checkedIn: true });
  // a few no-show-at-start players who arrive late
  if (size > 4) s = run(s, { type: 'CHECKIN', divId, pid: s.divisions[0].players[0].id, value: false });
  s = run(s, { type: 'START', divId });
  // second laptop: starts empty and follows the cloud documents
  let B = initialState();
  const log = [];
  for (let step = 0; step < 4000; step++) {
    const d = div(s, divId);
    try {
      checkStep(d);
    } catch (e) {
      throw new Error(`${e.message}\nlast actions:\n${log.slice(-6).map((x) => JSON.stringify(x)).join('\n')}`);
    }
    lossesOk(d);
    screensData(d);
    // sync to laptop B and compare
    const docs = [{ id: divId, data: toDoc(d, device) }];
    B = mergeCloud(B, docs, 'laptopB');
    const bd = B.divisions[0];
    const { remote, owner, ownerName, cloudAt, ...plain } = bd;
    expect(plain).toEqual(JSON.parse(JSON.stringify(d)));
    // B cannot change A's division
    expect(reduce(B, { type: 'RECORD', divId, matchId: 'r1m1', winner: 'x' })[0]).toBe(B);
    if (info(d).finished && randInt(4) === 0) return { s, steps: step };
    const a = randomAction(s, divId, step);
    if (a) {
      const m = a.matchId && allMatches(d).find((x) => x.id === a.matchId);
      log.push({ ...a, divId: undefined, match: m && { a: m.a, b: m.b, kind: m.kind, winner: m.winner }, dq: Object.keys(d.dq), rounds: d.rounds.length });
    }
    if (!a) {
      if (info(d).finished) return { s, steps: step };
      throw new Error('stuck: no action possible but not finished');
    }
    if (a.type === 'UNDO_RESULT' || a.type === 'CHANGE_RESULT') {
      // the reducer must refuse exactly the changes canChange refuses
      const ok = canChange(d, a.matchId).ok;
      const next = run(s, a);
      if (!ok) expect(div(next, divId)).toBe(d);
      s = next;
    } else s = run(s, a);
    // a saved/loaded copy must be identical (localStorage, backups)
    if (step % 25 === 0) s = JSON.parse(JSON.stringify(s));
  }
  throw new Error('runaway tournament');
}

describe('event-day chaos test', () => {
  it('survives random button presses in 300 tournaments of 2 to 40 players', () => {
    let finished = 0;
    for (let k = 0; k < 300; k++) {
      const size = 2 + (k % 39);
      const { s } = tournament(size);
      if (info(s.divisions[0]).finished) finished++;
    }
    expect(finished).toBeGreaterThan(200);
  }, 300000);

  it('a full 64-player division with lots of undo and DQ still finishes with a full ranking', () => {
    for (let k = 0; k < 15; k++) tournament(64);
  }, 300000);
});

describe('bugs found by the chaos test', () => {
  const setup = (n) => {
    let s = run(initialState(), { type: 'ADD_DIVISION', name: 'D' });
    const divId = s.divisions[0].id;
    s = run(s, { type: 'ADD_PLAYERS', divId, names: Array.from({ length: n }, (_, k) => `P ${k + 1} X`), checkedIn: true });
    s = run(s, { type: 'START', divId });
    return { s, divId };
  };

  it('undo/change is refused for a match whose player was disqualified afterwards', () => {
    let { s, divId } = setup(8);
    const m = info(div(s, divId)).queue[0];
    s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
    s = run(s, { type: 'DQ', divId, pid: m.a, reason: 'Injured' });
    const d = div(s, divId);
    expect(canChange(d, m.id).ok).toBe(false);
    expect(canChange(d, m.id).why).toMatch(/disqualified/);
    expect(div(run(s, { type: 'UNDO_RESULT', divId, matchId: m.id }), divId)).toBe(d);
    expect(div(run(s, { type: 'CHANGE_RESULT', divId, matchId: m.id }), divId)).toBe(d);
  });

  it('a late player never gets a disqualified bye player as opponent', () => {
    let { s, divId } = setup(7); // odd: one bye
    const bye = div(s, divId).rounds[0].byes[0].pid;
    s = run(s, { type: 'DQ', divId, pid: bye, reason: 'Withdrew' });
    s = run(s, { type: 'LATE_JOIN', divId, name: 'Late Comer' });
    const d = div(s, divId);
    expect(d.rounds[0].matches.some((m) => m.a === bye || m.b === bye)).toBe(false);
    checkStep(d);
  });

  it('swap never moves a disqualified player back into a match', () => {
    let { s, divId } = setup(7);
    const bye = div(s, divId).rounds[0].byes[0].pid;
    s = run(s, { type: 'DQ', divId, pid: bye, reason: 'Withdrew' });
    const m = info(div(s, divId)).queue[0];
    const before = div(s, divId);
    expect(div(run(s, { type: 'SWAP_ROUND', divId, a: bye, b: m.a }), divId)).toBe(before);
  });

  it('the second laptop never misses an update saved in the same millisecond', () => {
    let { s, divId } = setup(4);
    const now = Date.now;
    Date.now = () => 1000; // every save gets the same time
    try {
      let B = initialState();
      for (const m of info(div(s, divId)).queue) {
        s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
        B = mergeCloud(B, [{ id: divId, data: toDoc(div(s, divId), device) }], 'laptopB');
        expect(B.divisions[0].seq).toBe(div(s, divId).seq);
      }
    } finally {
      Date.now = now;
    }
  });
});
