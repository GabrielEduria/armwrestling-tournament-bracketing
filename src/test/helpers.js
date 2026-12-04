import { reduce, commit, initialState } from '../lib/store.js';
import { info } from '../lib/division.js';
import { allMatches } from '../lib/rounds.js';
import { randInt } from '../lib/random.js';

export function run(state, action) {
  const [next, desc] = reduce(state, action);
  return commit(state, next, desc);
}

export function makeDivision(n, opts = {}) {
  let s = run(initialState(), { type: 'ADD_DIVISION', name: opts.name || `Div ${n}` });
  const divId = s.divisions[s.divisions.length - 1].id;
  const names = Array.from({ length: n }, (_, i) => `Player ${i + 1} Dela Cruz`);
  s = run(s, { type: 'ADD_PLAYERS', divId, names, checkedIn: true });
  return { s, divId };
}

export const div = (s, divId) => s.divisions.find((d) => d.id === divId);

export function startDiv(n) {
  let { s, divId } = makeDivision(n);
  s = run(s, { type: 'START', divId });
  return { s, divId };
}

// Invariants at every step.
export function checkStep(d) {
  const i = info(d);
  if (i.finished) return i;
  const seen = new Set();
  for (const m of i.open) {
    for (const p of [m.a, m.b]) {
      if (seen.has(p)) throw new Error(`player ${p} in two matches at once`);
      seen.add(p);
      if ((i.losses[p] || 0) >= 2) throw new Error(`eliminated player ${p} scheduled in ${m.id}`);
      if (d.dq[p]) throw new Error(`DQ player ${p} scheduled in ${m.id}`);
    }
  }
  for (const b of i.round.byes) if (seen.has(b.pid)) throw new Error(`player ${b.pid} has a bye and a match`);
  // queue holds every match of the round exactly once
  const q = i.round.queue;
  if (new Set(q).size !== q.length || q.length !== i.round.matches.length) throw new Error('queue lost or duplicated a match');
  if (!i.open.length) throw new Error('round has no open match but division is not finished');
  return i;
}

export function playOut(s, divId, { onStep, dqChance = 0, shuffleQueue = false } = {}) {
  for (let guard = 0; guard < 2000; guard++) {
    const d = div(s, divId);
    const i = checkStep(d);
    if (i.finished) return s;
    const r = randInt(1000);
    if (dqChance && r < dqChance * 1000 && i.alive.length > 2) {
      s = run(s, { type: 'DQ', divId, pid: i.alive[randInt(i.alive.length)], reason: 'Withdrew' });
    } else if (shuffleQueue && r % 3 === 0 && i.queue.length > 1) {
      const m = i.queue[randInt(i.queue.length)];
      s = run(s, { type: 'NOT_HERE', divId, matchId: m.id, pid: randInt(2) ? m.a : m.b });
    } else if (shuffleQueue && r % 7 === 0 && i.queue.length > 1) {
      const ids = i.queue.map((m) => m.id);
      const [x] = ids.splice(randInt(ids.length), 1);
      ids.splice(randInt(ids.length + 1), 0, x);
      s = run(s, { type: 'REORDER', divId, order: ids });
    } else {
      // play any queued match, not only the top one
      const m = i.queue[shuffleQueue ? randInt(i.queue.length) : 0];
      if (shuffleQueue && r % 11 === 0) s = run(s, { type: 'NO_SHOW', divId, matchId: m.id, pid: m.a });
      else s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: randInt(2) ? m.a : m.b });
    }
    if (onStep) s = onStep(s) || s;
  }
  throw new Error('runaway');
}

export const played = (d) => allMatches(d).filter((m) => m.kind === 'result' || m.kind === 'noshow');
