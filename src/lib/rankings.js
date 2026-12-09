// Final placements for a division (double elimination). Every player gets their own place, no ties.
// 1st = champion, 2nd = Grand Final loser, then by elimination: later round out = higher place.
// Players knocked out in the same round are ordered by:
//   1. more match wins
//   2. lost to a stronger player (the one who knocked them out finished higher)
//   3. went out later in that round
// The organizer can still move a player above another one from the same round (saved as tieBreaks).
// DQ'd, no-show and late players are listed at the bottom as "DQ", unranked.
import { standing } from './rounds.js';

export function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Apply the organizer's manual "move up" choices ({above, below}) on top of the automatic order.
function applyOverrides(order, tieBreaks) {
  const inG = new Set(order);
  const edges = (tieBreaks || []).filter((t) => inG.has(t.above) && inG.has(t.below) && t.above !== t.below);
  const list = order.slice();
  for (let pass = 0; pass < list.length; pass++) {
    let moved = false;
    for (const e of edges) {
      const ia = list.indexOf(e.above);
      const ib = list.indexOf(e.below);
      if (ia > ib) {
        list.splice(ia, 1);
        list.splice(ib, 0, e.above);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return list;
}

export function rankings(div) {
  const st = standing(div);
  const drawn = div.drawn || [];
  const rounds = div.rounds || [];
  const dq = div.dq || {};
  const losses = st.losses;

  // When and how each player went out.
  const outInfo = {};
  const count = {};
  for (const p of Object.keys(div.lateLoss || {})) count[p] = 1;
  const matches = rounds.flatMap((r) => r.matches.map((m) => ({ ...m, round: r.n }))).filter((m) => m.kind).sort((a, b) => a.seq - b.seq);
  const wins = {};
  for (const m of matches) {
    if (!(m.kind === 'result' || m.kind === 'noshow') || !m.loser) continue;
    wins[m.winner] = (wins[m.winner] || 0) + 1;
    count[m.loser] = (count[m.loser] || 0) + 1;
    if (count[m.loser] === 2) outInfo[m.loser] = { round: m.round, seq: m.seq, noshow: m.kind === 'noshow', by: m.winner };
  }

  const dqList = [];
  for (const p of drawn) if (dq[p] || outInfo[p]?.noshow) dqList.push({ pid: p, status: 'dq', reason: dq[p]?.reason || 'No-show', losses: losses[p] || 0 });
  for (const p of (div.players || []).filter((x) => x.late)) dqList.push({ pid: p.id, status: 'dq', reason: 'Late', losses: 0 });
  const dqSet = new Set(dqList.map((x) => x.pid));

  const contention = st.finished
    ? []
    : st.alive
        .filter((p) => !dqSet.has(p))
        .sort((a, b) => losses[a] - losses[b])
        .map((p) => ({ pid: p, status: 'alive', rank: null, losses: losses[p] }));

  const out = drawn.filter((p) => outInfo[p] && !dqSet.has(p));
  // Group the eliminated by round, latest round first.
  const byRound = {};
  for (const p of out) (byRound[outInfo[p].round] ||= []).push(p);
  const roundOrder = Object.keys(byRound)
    .map(Number)
    .sort((a, b) => b - a);

  const ranked = [];
  let placed = 0;
  if (st.finished && st.champion) {
    ranked.push({ pid: st.champion, status: 'champion', rank: 1, tie: false, losses: losses[st.champion] || 0, wins: wins[st.champion] || 0 });
    placed = 1;
  } else placed = contention.length;

  // Place of each player decided so far (lower = better); players still in count as best.
  const placeOf = {};
  for (const e of contention) placeOf[e.pid] = 0;
  for (const e of ranked) placeOf[e.pid] = e.rank;
  const elimPlace = (p) => placeOf[outInfo[p].by] ?? Infinity;

  for (const r of roundOrder) {
    const auto = byRound[r].slice().sort(
      (a, b) => (wins[b] || 0) - (wins[a] || 0) || elimPlace(a) - elimPlace(b) || outInfo[b].seq - outInfo[a].seq
    );
    const order = applyOverrides(auto, div.tieBreaks);
    for (const p of order) {
      placed += 1;
      ranked.push({ pid: p, status: 'out', rank: placed, tie: false, losses: losses[p], wins: wins[p] || 0, round: r, by: outInfo[p].by, roundGroup: order });
      placeOf[p] = placed;
    }
  }
  return { contention, ranked, dq: dqList, finished: st.finished };
}

export const rankLabel = (e) => (e.rank ? ordinal(e.rank) : e.status === 'alive' ? 'In contention' : 'DQ');

export function rankingsCsv(div, nameOf) {
  const { contention, ranked, dq } = rankings(div);
  const esc = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = [['Rank', 'Name', 'Losses']];
  for (const e of contention) rows.push(['In contention', nameOf(e.pid), e.losses]);
  for (const e of ranked) rows.push([rankLabel(e), nameOf(e.pid), e.losses]);
  for (const e of dq) rows.push([`DQ (${e.reason})`, nameOf(e.pid), e.losses]);
  return rows.map((r) => r.map(esc).join(',')).join('\r\n');
}
