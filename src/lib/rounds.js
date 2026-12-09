// Round-by-round double elimination (no fixed bracket tree).
// Winners bracket = 0 losses, Losers bracket = 1 loss, two losses = out.
// Each round is generated from the results of the previous ones.
import { shuffle, randInt } from './random.js';

const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// Results that count as a loss for the loser. A walkover caused by a DQ gives nobody a loss.
const countsAsLoss = (m) => m.loser && (m.kind === 'result' || m.kind === 'noshow');

export function allMatches(div) {
  return (div.rounds || []).flatMap((r) => r.matches);
}

export function playedPairs(div) {
  const s = new Set();
  for (const m of allMatches(div)) if (m.kind === 'result' || m.kind === 'noshow') s.add(key(m.a, m.b));
  return s;
}

export function drawnIds(div) {
  return (div.players || []).filter((p) => p.checkedIn && !p.late).map((p) => p.id);
}

// Losses, byes, pools, champion.
export function standing(div) {
  const ids = div.started ? div.drawn || [] : drawnIds(div);
  const losses = {};
  const byes = {};
  for (const p of ids) {
    losses[p] = div.lateLoss?.[p] ? 1 : 0; // joined in round 2: starts with one loss
    byes[p] = 0;
  }
  for (const r of div.rounds || []) {
    for (const m of r.matches) if (countsAsLoss(m)) losses[m.loser] = (losses[m.loser] || 0) + 1;
    for (const b of r.byes) byes[b.pid] = (byes[b.pid] || 0) + 1;
  }
  const dq = div.dq || {};
  const alive = ids.filter((p) => !dq[p] && losses[p] < 2);
  const W = alive.filter((p) => losses[p] === 0);
  const L = alive.filter((p) => losses[p] === 1);
  const out = ids.filter((p) => !dq[p] && losses[p] >= 2);
  const dqd = ids.filter((p) => dq[p]);
  const cur = currentRound(div);
  const roundOpen = cur && cur.matches.some((m) => !m.kind);
  const finished = !!div.started && !roundOpen && alive.length <= 1;
  return { losses, byes, alive, W, L, out, dqd, finished, champion: finished ? alive[0] || null : null };
}

export const currentRound = (div) => (div.rounds && div.rounds.length ? div.rounds[div.rounds.length - 1] : null);

// Pair a pool: random order, odd one out gets a bye (fewest byes so far), then swap to avoid rematches.
export function pairPool(pool, pool_name, byes, played) {
  let list = shuffle(pool);
  const out = { pairs: [], byes: [] };
  if (list.length % 2 === 1) {
    const min = Math.min(...list.map((p) => byes[p] || 0));
    const cands = list.filter((p) => (byes[p] || 0) === min);
    const b = cands[randInt(cands.length)];
    out.byes.push({ pid: b, pool: pool_name });
    list = list.filter((p) => p !== b);
  }
  const pairs = [];
  for (let i = 0; i < list.length; i += 2) pairs.push([list[i], list[i + 1]]);
  for (let i = 0; i < pairs.length; i++) {
    if (!played.has(key(...pairs[i]))) continue;
    for (let j = 0; j < pairs.length; j++) {
      if (j === i) continue;
      const [a, b] = pairs[i];
      const [c, d] = pairs[j];
      if (!played.has(key(a, d)) && !played.has(key(c, b))) {
        pairs[i] = [a, d];
        pairs[j] = [c, b];
        break;
      }
      if (!played.has(key(a, c)) && !played.has(key(b, d))) {
        pairs[i] = [a, c];
        pairs[j] = [b, d];
        break;
      }
    }
  }
  // An odd pool's bye can also be traded to fix a rematch that swaps could not.
  if (out.byes.length) {
    for (let i = 0; i < pairs.length; i++) {
      if (!played.has(key(...pairs[i]))) continue;
      const b = out.byes[0].pid;
      for (const k of [0, 1]) {
        const stay = pairs[i][1 - k];
        if (!played.has(key(stay, b)) && (byes[pairs[i][k]] || 0) <= (byes[b] || 0)) {
          out.byes[0] = { pid: pairs[i][k], pool: pool_name };
          pairs[i] = [stay, b];
          break;
        }
      }
    }
  }
  out.pairs = pairs.map(([a, b]) => ({ a, b, rematch: played.has(key(a, b)) }));
  return out;
}

export function mkMatch(n, i, pool, a, b, rematch = false) {
  return { id: `r${n}m${i + 1}`, pool, a, b, rematch, winner: null, loser: null, kind: null, seq: null, at: null };
}

// Builds the next round from the standings, or returns null when the division is finished.
export function makeRound(div) {
  const st = standing({ ...div, rounds: div.rounds });
  if (st.alive.length <= 1) return null;
  const n = (div.rounds || []).length + 1;
  const prev = currentRound(div);
  const played = playedPairs(div);
  let matches = [];
  let byes = [];
  if (st.W.length === 1 && st.L.length === 1) {
    matches = [mkMatch(n, 0, 'GF', st.W[0], st.L[0])];
  } else if (st.W.length === 0 && st.L.length === 2 && prev && prev.matches.some((m) => m.pool === 'GF')) {
    // The one-loss player won the Grand Final: one more deciding match.
    matches = [mkMatch(n, 0, 'GF2', st.L[0], st.L[1])];
  } else {
    const w = pairPool(st.W, 'W', st.byes, played);
    const l = pairPool(st.L, 'L', st.byes, played);
    let i = 0;
    for (const p of w.pairs) matches.push(mkMatch(n, i++, 'W', p.a, p.b, p.rematch));
    for (const p of l.pairs) matches.push(mkMatch(n, i++, 'L', p.a, p.b, p.rematch));
    byes = [...w.byes, ...l.byes];
  }
  return newRoundObj(n, matches, byes, restOrder(div, matches));
}

// Calling order for a new round. The bracket order stays as in a normal arm wrestling event
// (Winners bracket matches first, then Losers bracket), and the pairings never change. Inside each
// bracket, matches whose players pulled most recently are called last, so nobody pulls twice in a
// row when another match can go first. Applied once when the round is made; dragging still works.
export function restOrder(div, matches) {
  const last = {};
  for (const m of allMatches(div)) if (m.kind && m.seq) for (const p of [m.a, m.b]) last[p] = Math.max(last[p] || 0, m.seq);
  const tired = (m) => Math.max(last[m.a] || 0, last[m.b] || 0);
  const group = { W: 0, L: 1, GF: 2, GF2: 3 };
  return matches
    .map((m, i) => ({ m, i }))
    .sort((x, y) => (group[x.m.pool] ?? 9) - (group[y.m.pool] ?? 9) || tired(x.m) - tired(y.m) || x.i - y.i)
    .map((x) => x.m.id);
}

// After a result: if the next match to call has a player from the match that just ended, call the
// first open match without them instead (only that one match moves up). When every open match has
// one of them (for example the last players left), the order stays as it is.
export function restFirst(round, pulled) {
  if (!round || !pulled?.size) return round;
  const byId = Object.fromEntries(round.matches.map((m) => [m.id, m]));
  const open = round.queue.filter((id) => byId[id] && !byId[id].kind);
  if (open.length < 2) return round;
  const tired = (id) => pulled.has(byId[id].a) || pulled.has(byId[id].b);
  const first = open[0];
  if (!tired(first) || round.onTable?.[first]) return round;
  const pick = open.find((id) => !tired(id) && !round.waiting?.[id]);
  if (!pick) return round;
  const done = round.queue.filter((id) => !open.includes(id));
  return { ...round, queue: [pick, ...open.filter((id) => id !== pick), ...done] };
}

export function newRoundObj(n, matches, byes, queue = matches.map((m) => m.id)) {
  return { n, matches, byes, queue, waiting: {}, onTable: {}, createdAt: Date.now() };
}

// Round 1 from the locked draw pairs ([a, b] or [a, null] for a bye).
export function roundOneFromDraw(pairs) {
  const matches = [];
  const byes = [];
  let i = 0;
  for (const [a, b] of pairs) {
    if (a && b) matches.push(mkMatch(1, i++, 'W', a, b));
    else if (a || b) byes.push({ pid: a || b, pool: 'W' });
  }
  return newRoundObj(1, matches, byes);
}

// Rematch flags in a round after a manual swap.
export function reflag(div, round) {
  const others = { ...div, rounds: div.rounds.filter((r) => r.n !== round.n) };
  const played = playedPairs(others);
  return {
    ...round,
    matches: round.matches.map((m) => (m.pool === 'GF' || m.pool === 'GF2' ? m : { ...m, rematch: played.has(key(m.a, m.b)) })),
  };
}

export function poolLabel(pool) {
  return { W: 'Winners bracket', L: 'Losers bracket', GF: 'Grand Final', GF2: 'Grand Final decider' }[pool] || pool;
}

// ---------- Round 1 (made automatically at Start) ----------

// Random round 1 pairs; with an odd number, the last one gets a bye.
export function randomPairs(ids) {
  const list = shuffle(ids);
  const pairs = [];
  for (let i = 0; i < list.length; i += 2) pairs.push([list[i], list[i + 1] ?? null]);
  return pairs;
}

// Stage name for a round, from how many players were alive when it was made
// (every alive player is either in a match or has a bye).
export function stageLabel(round) {
  if (!round) return '';
  if (round.matches.some((m) => m.pool === 'GF2')) return 'Grand Final, Deciding Match';
  if (round.matches.some((m) => m.pool === 'GF')) return 'Grand Final';
  const alive = round.matches.length * 2 + round.byes.length;
  if (alive >= 5 && alive <= 8) return 'Quarterfinals';
  if (alive >= 3 && alive <= 4) return 'Semifinals';
  return `Round ${round.n}`;
}

export const isGrandFinal = (round) => !!round && round.matches.some((m) => m.pool === 'GF' || m.pool === 'GF2');

// A late player can still join while round 1 or round 2 is being played. Returns that round number,
// or 0 when entry is closed. In round 2 they enter the Losers bracket with one loss.
export function lateJoinRound(div) {
  const n = (div.rounds || []).length;
  if (!div.started || n < 1 || n > 2 || standing(div).finished) return 0;
  return n === 2 && isGrandFinal(currentRound(div)) ? 0 : n;
}
export const lateJoinOpen = (div) => lateJoinRound(div) > 0;

// Put a late player into the current round: they take on the player who had a bye in that bracket,
// or get the bye themselves (then the next late arrival takes them on).
// A player disqualified while holding the bye is skipped: the late player never faces them.
export function addLatePlayer(round, pid, pool, dq = {}) {
  const b = round.byes.find((x) => x.pool === pool && !dq[x.pid]);
  if (b) {
    const m = mkMatch(round.n, round.matches.length, pool, b.pid, pid);
    return { ...round, matches: [...round.matches, m], byes: round.byes.filter((x) => x !== b), queue: [...round.queue, m.id] };
  }
  return { ...round, byes: [...round.byes, { pid, pool }] };
}
