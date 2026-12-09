// Division-level helpers: names, derived info, feeds.
import { standing, currentRound, allMatches } from './rounds.js';

export const fullName = (p) => (p ? (p.name ?? `${p.firstName || ''} ${p.lastName || ''}`).trim() : '');
export const normName = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();
export const cleanName = (name) => name.trim().replace(/\s+/g, ' ');

export function nameOf(div, pid) {
  const p = div.players.find((x) => x.id === pid);
  return p ? fullName(p) : 'Unknown';
}

const cache = new WeakMap();

export function info(div) {
  if (cache.has(div)) return cache.get(div);
  const out = compute(div);
  cache.set(div, out);
  return out;
}

function compute(div) {
  const st = standing(div);
  const late = div.players.filter((p) => p.late).map((p) => p.id);
  if (!div.started) return { ...st, stage: 'setup', late, round: null, queue: [], played: 0, total: 0, progress: 0 };
  const round = currentRound(div);
  const open = round && !st.finished ? round.matches.filter((m) => !m.kind) : [];
  const byId = Object.fromEntries((round?.matches || []).map((m) => [m.id, m]));
  const queue = st.finished ? [] : (round?.queue || []).map((id) => byId[id]).filter((m) => m && !m.kind);
  const played = allMatches(div).filter((m) => m.kind === 'result' || m.kind === 'noshow').length;
  let remaining = 0;
  if (!st.finished) {
    let sum = 0;
    for (const p of st.alive) sum += 2 - st.losses[p];
    remaining = Math.max(1, sum - 2);
    if (st.alive.length === 2 && st.alive.every((p) => st.losses[p] === 1)) remaining = 1;
  }
  const total = played + remaining;
  return {
    ...st,
    stage: st.finished ? 'finished' : 'running',
    late,
    round,
    open,
    queue,
    played,
    total,
    progress: st.finished ? 1 : total ? played / total : 0,
  };
}

// Result log, oldest first, with "ELIMINATED" / "Dropped to Losers" tags.
export function resultFeed(div) {
  const lossCount = {};
  for (const pid of Object.keys(div.lateLoss || {})) lossCount[pid] = 1;
  const items = [];
  const events = [];
  for (const r of div.rounds || []) for (const m of r.matches) if (m.kind) events.push({ ...m, type: 'match', round: r.n });
  for (const [pid, x] of Object.entries(div.dq || {})) events.push({ type: 'dq', pid, seq: x.seq, at: x.at, reason: x.reason });
  events.sort((a, b) => a.seq - b.seq);
  for (const e of events) {
    if (e.type === 'dq') {
      items.push({ ...e, divId: div.id, text: `${nameOf(div, e.pid)}: ${e.reason || 'DQ'}`, tag: 'DQ' });
      continue;
    }
    let tag = 'Walkover';
    if (e.kind === 'result' || e.kind === 'noshow') {
      lossCount[e.loser] = (lossCount[e.loser] || 0) + 1;
      tag = lossCount[e.loser] >= 2 ? 'ELIMINATED' : e.pool === 'GF' ? 'Decider needed' : 'Dropped to Losers';
    }
    items.push({
      ...e,
      divId: div.id,
      winnerName: e.winner ? nameOf(div, e.winner) : '—',
      loserName: e.loser ? nameOf(div, e.loser) : '—',
      code: `R${e.round}`,
      tag,
    });
  }
  return items;
}

export function justPlayedSet(div, lastN = 3) {
  const done = allMatches(div)
    .filter((m) => m.kind === 'result')
    .sort((a, b) => a.seq - b.seq)
    .slice(-lastN);
  const s = new Set();
  for (const m of done) {
    s.add(m.a);
    s.add(m.b);
  }
  return s;
}

// Can a recorded result still be changed? Only in the current round, or in the previous round while
// the current round has no results yet (the current round is then rebuilt).
export function canChange(div, matchId) {
  const rounds = div.rounds || [];
  const ri = rounds.findIndex((r) => r.matches.some((m) => m.id === matchId));
  if (ri < 0) return { ok: false, why: 'Match not found.' };
  const m = rounds[ri].matches.find((x) => x.id === matchId);
  if (m.kind !== 'result' && m.kind !== 'noshow') return { ok: false, why: 'Walkovers from a DQ cannot be changed here. Use Data → Restore previous state.' };
  // Reopening this match would put a disqualified player back in the queue.
  const dqd = [m.a, m.b].find((p) => div.dq?.[p]);
  if (dqd) return { ok: false, why: `${nameOf(div, dqd)} was disqualified after this match, so it can't be changed here. Use Data → Restore previous state.` };
  if (ri === rounds.length - 1) return { ok: true };
  const st = standing(div);
  if (ri === rounds.length - 2 || (st.finished && ri === rounds.length - 1)) {
    const cur = rounds[rounds.length - 1];
    if (cur.matches.some((x) => x.kind)) return { ok: false, why: `Round ${cur.n} already has results. Undo those first.` };
    return { ok: true, rebuild: true };
  }
  return { ok: false, why: `Round ${rounds[ri].n} is closed and later rounds have been played.` };
}

export function statusLabel(m) {
  if (!m.kind) return 'To play';
  return { result: 'Final', noshow: 'No-show', walkover: 'Walkover', void: 'Void' }[m.kind];
}
