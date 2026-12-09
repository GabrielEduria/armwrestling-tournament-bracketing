// App state and the single reducer. Every action returns a new state that is saved before it is shown.
import * as R from './rounds.js';
import { uid } from './random.js';
import { normName, cleanName, nameOf, info, canChange } from './division.js';
import { mergeCloud, isRemote } from './sync.js';

export const SCHEMA = 2;

export function initialState() {
  return {
    app: 'arm-wrestling-bracket',
    schema: SCHEMA,
    version: 0,
    savedAt: 0,
    lastAction: 'New tournament',
    createdAt: Date.now(),
    theme: 'system',
    view: { div: null, tab: 'overview' },
    feedFilter: 'all',
    divisions: [],
  };
}

export function newDivision(name) {
  return {
    id: uid('div'),
    name: name.trim() || 'Division',
    createdAt: Date.now(),
    cutoff: '12:00',
    noShowMinutes: 10,
    players: [],
    draw: null,
    started: false,
    startedAt: null,
    drawn: [],
    rounds: [],
    dq: {},
    tieBreaks: [],
    seq: 0,
  };
}

export const totalResults = (state) =>
  state.divisions.reduce((n, d) => n + R.allMatches(d).filter((m) => m.kind === 'result' || m.kind === 'noshow').length, 0);

function updDiv(state, divId, fn) {
  let changed = false;
  const divisions = state.divisions.map((d) => {
    if (d.id !== divId) return d;
    const nd = fn(d);
    if (nd !== d) changed = true;
    return nd;
  });
  return changed ? { ...state, divisions } : state;
}

const checkedIds = (div) => div.players.filter((p) => p.checkedIn).map((p) => p.id);

export function isDuplicate(div, name, exceptId) {
  const k = normName(name);
  return div.players.some((p) => p.id !== exceptId && normName(p.name ?? `${p.firstName} ${p.lastName}`) === k);
}

// Bulk paste: one full name per line. Never split by comma.
export function parseLines(text) {
  return text.split(/\r?\n/).map(cleanName).filter(Boolean);
}

// Replace the current round; if it is now complete, generate the next round.
function setRound(div, round) {
  const rounds = div.rounds.slice();
  rounds[rounds.length - 1] = round;
  return advance({ ...div, rounds });
}

function advance(div) {
  let d = div;
  for (let guard = 0; guard < 10; guard++) {
    const cur = R.currentRound(d);
    if (!cur || cur.matches.some((m) => !m.kind)) return d;
    const next = R.makeRound(d);
    if (!next) return d;
    d = { ...d, rounds: [...d.rounds, next] };
  }
  return d;
}

function findMatch(div, matchId) {
  const ri = div.rounds.findIndex((r) => r.matches.some((m) => m.id === matchId));
  if (ri < 0) return {};
  return { ri, round: div.rounds[ri], m: div.rounds[ri].matches.find((m) => m.id === matchId) };
}

const isCurrent = (div, ri) => ri === div.rounds.length - 1;

function patchMatch(round, matchId, patch) {
  const waiting = { ...round.waiting };
  const onTable = { ...round.onTable };
  if (patch.kind) {
    delete waiting[matchId];
    delete onTable[matchId];
  }
  return { ...round, waiting, onTable, matches: round.matches.map((m) => (m.id === matchId ? { ...m, ...patch } : m)) };
}

function replaceCurrent(d, round) {
  const rounds = d.rounds.slice();
  rounds[rounds.length - 1] = round;
  return { ...d, rounds };
}

// Returns [newState, description]. Description becomes lastAction (restore list); null = view-only change.
export function reduce(state, a) {
  const divName = (id) => state.divisions.find((d) => d.id === id)?.name || '';
  // Divisions run by another laptop are view-only here (until taken over).
  if (a.divId && a.type !== 'TAKE_OVER' && isRemote(state.divisions.find((d) => d.id === a.divId))) return [state, null];
  switch (a.type) {
    // ----- multi-laptop sync -----
    case 'CLOUD_MERGE':
      return [mergeCloud(state, a.docs, a.deviceId, { complete: a.complete }), null];
    case 'TAKE_OVER':
      return [
        updDiv(state, a.divId, (d) => {
          if (!isRemote(d)) return d;
          const { remote, owner, ownerName, cloudAt, ...own } = d;
          return own;
        }),
        `Took over ${divName(a.divId)} on this laptop`,
      ];
    case 'SET_VIEW':
      return [{ ...state, view: { div: a.div ?? null, tab: a.tab } }, null];
    case 'THEME':
      return [{ ...state, theme: a.value || (state.theme === 'dark' ? 'light' : 'dark') }, null];
    case 'FEED_FILTER':
      return [{ ...state, feedFilter: a.filter }, null];

    case 'ADD_DIVISION': {
      const div = newDivision(a.name);
      return [{ ...state, divisions: [...state.divisions, div], view: { div: div.id, tab: 'roster' } }, `Added division ${div.name}`];
    }
    case 'RENAME_DIVISION':
      return [updDiv(state, a.divId, (d) => ({ ...d, name: a.name.trim() || d.name })), `Renamed division to ${a.name}`];
    case 'DELETE_DIVISION':
      return [
        { ...state, divisions: state.divisions.filter((d) => d.id !== a.divId), view: { div: null, tab: 'overview' } },
        `Deleted division ${divName(a.divId)}`,
      ];
    case 'SET_CUTOFF':
      return [updDiv(state, a.divId, (d) => ({ ...d, cutoff: a.cutoff })), `Cutoff set to ${a.cutoff}`];
    case 'SET_NOSHOW_MIN':
      return [updDiv(state, a.divId, (d) => ({ ...d, noShowMinutes: Math.max(1, Number(a.minutes) || 10) })), `No-show time ${a.minutes} min`];

    case 'ADD_PLAYERS': {
      const added = [];
      const s = updDiv(state, a.divId, (d) => {
        if (d.started) return d;
        const players = d.players.slice();
        for (const raw of a.names) {
          const name = cleanName(raw);
          if (!name || isDuplicate({ players }, name)) continue;
          players.push({ id: uid('p'), name, checkedIn: a.checkedIn !== false, late: false });
          added.push(name);
        }
        return added.length ? ({ ...d, players }) : d;
      });
      return [s, added.length === 1 ? `Added ${added[0]}` : `Added ${added.length} players`];
    }
    case 'LATE_JOIN': {
      // A late player (a.pid, already on the roster) or a new name (a.name), during round 1 or 2.
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        const n = R.lateJoinRound(d);
        if (!n) return d;
        let players = d.players;
        let pid = a.pid;
        if (pid) {
          const p = players.find((x) => x.id === pid);
          if (!p || (d.drawn || []).includes(pid)) return d;
          players = players.map((x) => (x.id === pid ? { ...x, checkedIn: true, late: false } : x));
        } else {
          const name = cleanName(a.name || '');
          if (!name || isDuplicate(d, name)) return d;
          pid = uid('p');
          players = [...players, { id: pid, name, checkedIn: true, late: false }];
        }
        const before = R.currentRound(d);
        const round = R.addLatePlayer(before, pid, n === 1 ? 'W' : 'L', d.dq);
        const opp = round.matches.length > before.matches.length ? round.matches[round.matches.length - 1].a : null;
        desc = `${d.name}: ${nameOf({ players }, pid)} joined round ${n} late${n === 2 ? ' with one loss' : ''}${opp ? `, plays ${nameOf(d, opp)}` : ' (bye for now)'}`;
        const next = { ...d, players, drawn: [...(d.drawn || []), pid], rounds: [...d.rounds.slice(0, -1), round] };
        return n === 2 ? { ...next, lateLoss: { ...d.lateLoss, [pid]: true } } : next;
      });
      return [s, desc];
    }
    case 'EDIT_PLAYER':
      return [
        updDiv(state, a.divId, (d) =>
          !cleanName(a.name) || isDuplicate(d, a.name, a.pid)
            ? d
            : { ...d, players: d.players.map((p) => (p.id === a.pid ? { id: p.id, name: cleanName(a.name), checkedIn: p.checkedIn, late: p.late } : p)) }
        ),
        `Renamed player to ${a.name}`,
      ];
    case 'REMOVE_PLAYER': {
      const div = state.divisions.find((d) => d.id === a.divId);
      return [
        updDiv(state, a.divId, (d) => (d.started ? d : ({ ...d, players: d.players.filter((p) => p.id !== a.pid) }))),
        `Removed ${div ? nameOf(div, a.pid) : ''}`,
      ];
    }
    case 'CHECKIN': {
      const div = state.divisions.find((d) => d.id === a.divId);
      return [
        updDiv(state, a.divId, (d) =>
          d.started ? d : ({ ...d, players: d.players.map((p) => (p.id === a.pid ? { ...p, checkedIn: a.value } : p)) })
        ),
        `${a.value ? 'Checked in' : 'Unchecked'} ${div ? nameOf(div, a.pid) : ''}`,
      ];
    }
    case 'CHECKIN_ALL':
      return [
        updDiv(state, a.divId, (d) => (d.started ? d : ({ ...d, players: d.players.map((p) => ({ ...p, checkedIn: a.value })) }))),
        a.value ? 'Checked in everyone' : 'Cleared all check-ins',
      ];

    case 'START':
      return [
        updDiv(state, a.divId, (d) => {
          if (d.started) return d;
          const ids = checkedIds(d);
          if (ids.length < 2) return d;
          const draw = { pairs: R.randomPairs(ids), drawnAt: Date.now() };
          const players = d.players.map((p) => ({ ...p, late: !p.checkedIn }));
          return {
            ...d,
            players,
            draw,
            drawn: ids,
            rounds: [R.roundOneFromDraw(draw.pairs)],
            started: true,
            startedAt: Date.now(),
          };
        }),
        `Started ${divName(a.divId)}`,
      ];

    // ----- results -----
    case 'RECORD':
    case 'NO_SHOW': {
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        const { ri, round, m } = findMatch(d, a.matchId);
        if (!m || m.kind || !isCurrent(d, ri)) return d;
        const winner = a.type === 'RECORD' ? a.winner : m.a === a.pid ? m.b : m.b === a.pid ? m.a : null;
        if (!winner || (winner !== m.a && winner !== m.b)) return d;
        const loser = winner === m.a ? m.b : m.a;
        const seq = d.seq + 1;
        const kind = a.type === 'RECORD' ? 'result' : 'noshow';
        desc = `${d.name}: ${nameOf(d, winner)} def. ${nameOf(d, loser)}${kind === 'noshow' ? ' (no-show)' : ''}`;
        const d2 = setRound({ ...d, seq }, patchMatch(round, m.id, { winner, loser, kind, seq, at: Date.now() }));
        return replaceCurrent(d2, R.restFirst(R.currentRound(d2), new Set([m.a, m.b])));
      });
      return [s, desc];
    }
    case 'UNDO_RESULT':
    case 'CHANGE_RESULT': {
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        if (!canChange(d, a.matchId).ok) return d;
        const { ri } = findMatch(d, a.matchId);
        const dd = isCurrent(d, ri) ? d : { ...d, rounds: d.rounds.slice(0, ri + 1) };
        const { round, m } = findMatch(dd, a.matchId);
        if (a.type === 'UNDO_RESULT') {
          desc = `${d.name}: undid ${nameOf(d, m.winner)} def. ${nameOf(d, m.loser)}`;
          return replaceCurrent(dd, patchMatch(round, m.id, { winner: null, loser: null, kind: null, seq: null, at: null }));
        }
        desc = `${d.name}: changed winner to ${nameOf(d, m.loser)}`;
        return setRound(dd, patchMatch(round, m.id, { winner: m.loser, loser: m.winner, kind: 'result', at: Date.now(), changed: true }));
      });
      return [s, desc];
    }
    case 'DQ': {
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        if (!d.started || d.dq[a.pid] || info(d).finished || !info(d).alive.includes(a.pid)) return d;
        const seq = d.seq + 1;
        desc = `${d.name}: ${nameOf(d, a.pid)} ${a.reason}`;
        const dq = { ...d.dq, [a.pid]: { at: Date.now(), reason: a.reason, seq } };
        let dd = { ...d, seq, dq };
        const round = R.currentRound(dd);
        // A DQ'd player who had a bye this round simply drops out.
        const m = round.matches.find((x) => !x.kind && (x.a === a.pid || x.b === a.pid));
        if (!m) return advance(dd);
        const other = m.a === a.pid ? m.b : m.a;
        const patch = dq[other]
          ? { kind: 'void', winner: null, loser: null, seq: seq + 1, at: Date.now() }
          : { kind: 'walkover', winner: other, loser: a.pid, seq: seq + 1, at: Date.now() };
        dd = { ...dd, seq: seq + 1 };
        return setRound(dd, patchMatch(round, m.id, patch));
      });
      return [s, desc];
    }

    // ----- call-out queue -----
    case 'REORDER':
      return [
        updDiv(state, a.divId, (d) => {
          const round = R.currentRound(d);
          if (!round) return d;
          const isOpen = (id) => round.matches.some((m) => m.id === id && !m.kind);
          const open = round.queue.filter(isOpen);
          const want = a.order;
          if (want.length !== open.length || new Set(want).size !== want.length || !want.every((id) => open.includes(id))) return d;
          const done = round.queue.filter((id) => !isOpen(id));
          return replaceCurrent(d, { ...round, queue: [...want, ...done] });
        }),
        `${divName(a.divId)}: reordered queue`,
      ];
    case 'NOT_HERE': {
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        const round = R.currentRound(d);
        const m = round?.matches.find((x) => x.id === a.matchId);
        // A match already on the table cannot be skipped.
        if (!m || m.kind || round.onTable[m.id] || (a.pid !== m.a && a.pid !== m.b)) return d;
        const prev = round.waiting[m.id];
        const pids = [...new Set([...(prev?.pids || []), a.pid])];
        const queue = [...round.queue.filter((id) => id !== m.id), m.id];
        desc = `${d.name}: waiting for ${nameOf(d, a.pid)}`;
        return replaceCurrent(d, { ...round, queue, waiting: { ...round.waiting, [m.id]: { pids, since: prev?.since || Date.now() } } });
      });
      return [s, desc];
    }
    case 'HERE_NOW':
      return [
        updDiv(state, a.divId, (d) => {
          const round = R.currentRound(d);
          if (!round?.waiting[a.matchId]) return d;
          const waiting = { ...round.waiting };
          delete waiting[a.matchId];
          return replaceCurrent(d, { ...round, waiting });
        }),
        `${divName(a.divId)}: player arrived`,
      ];
    case 'CALL':
      return [
        updDiv(state, a.divId, (d) => {
          const round = R.currentRound(d);
          const m = round?.matches.find((x) => x.id === a.matchId);
          if (!m || m.kind) return d;
          const onTable = { ...round.onTable };
          const waiting = { ...round.waiting };
          if (a.value) {
            onTable[m.id] = Date.now();
            delete waiting[m.id];
          } else delete onTable[m.id];
          return replaceCurrent(d, { ...round, onTable, waiting });
        }),
        `${divName(a.divId)}: ${a.value ? 'called match to the table' : 'took match off the table'}`,
      ];
    case 'SWAP_ROUND': {
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        const round = R.currentRound(d);
        if (!round || a.a === a.b || info(d).finished) return d;
        const slotOf = (p) => {
          if (d.dq[p]) return null; // a disqualified player is never swapped back in
          const m = round.matches.find((x) => x.a === p || x.b === p);
          if (m) return m.kind || round.onTable[m.id] ? null : m;
          return round.byes.find((b) => b.pid === p) || null;
        };
        const sa = slotOf(a.a);
        const sb = slotOf(a.b);
        // Swaps stay inside one bracket: an unbeaten player is never moved into a Losers match.
        if (!sa || !sb || sa === sb || sa.pool !== sb.pool) return d;
        const sw = (p) => (p === a.a ? a.b : p === a.b ? a.a : p);
        let r2 = {
          ...round,
          matches: round.matches.map((m) => (m.kind ? m : { ...m, a: sw(m.a), b: sw(m.b) })),
          byes: round.byes.map((b) => ({ ...b, pid: sw(b.pid) })),
          waiting: {},
        };
        for (const [mid, w] of Object.entries(round.waiting)) {
          const m = r2.matches.find((x) => x.id === mid);
          const pids = w.pids.filter((p) => m && (m.a === p || m.b === p));
          if (pids.length) r2.waiting[mid] = { ...w, pids };
        }
        r2 = R.reflag(d, r2);
        desc = `${d.name}: swapped ${nameOf(d, a.a)} and ${nameOf(d, a.b)} in round ${round.n}`;
        return replaceCurrent(d, r2);
      });
      return [s, desc];
    }

    case 'RESHUFFLE_ROUND': {
      // New random pairings for the current round, only while nothing in it has been played.
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        const round = R.currentRound(d);
        if (!round || info(d).finished || round.matches.some((m) => m.kind)) return d;
        const r2 = R.makeRound({ ...d, rounds: d.rounds.slice(0, -1) });
        if (!r2) return d;
        desc = `${d.name}: reshuffled round ${round.n}`;
        return replaceCurrent(d, r2);
      });
      return [s, desc];
    }

    // ----- rankings: organizer's tie breaks -----
    case 'BREAK_TIE': {
      // a.pid moves above every player in a.others (all tied with it)
      let desc = null;
      const s = updDiv(state, a.divId, (d) => {
        const others = a.others.filter((o) => o !== a.pid);
        if (!others.length) return d;
        const keep = (d.tieBreaks || []).filter((t) => !others.some((o) => (t.above === o && t.below === a.pid) || (t.above === a.pid && t.below === o)));
        desc = `${d.name}: ${nameOf(d, a.pid)} placed above ${others.map((o) => nameOf(d, o)).join(', ')}`;
        return { ...d, tieBreaks: [...keep, ...others.map((o) => ({ above: a.pid, below: o, at: Date.now() }))] };
      });
      return [s, desc];
    }
    case 'CLEAR_TIES': {
      const set = new Set(a.pids);
      return [
        updDiv(state, a.divId, (d) => ({ ...d, tieBreaks: (d.tieBreaks || []).filter((t) => !(set.has(t.above) && set.has(t.below))) })),
        `${divName(a.divId)}: tie restored`,
      ];
    }

    case 'REPLACE_ALL':
      return [{ ...a.state, version: state.version, savedAt: state.savedAt }, a.label || 'Replaced state'];
    case 'NEW_TOURNAMENT':
      // Clears this laptop's own divisions; divisions run by other laptops stay visible.
      return [{ ...initialState(), theme: state.theme, divisions: state.divisions.filter(isRemote) }, 'New tournament'];
    default:
      return [state, null];
  }
}

export function commit(prev, next, desc) {
  return {
    ...next,
    version: (prev.version || 0) + 1,
    savedAt: Math.max(Date.now(), (prev.savedAt || 0) + 1),
    lastAction: desc || prev.lastAction,
  };
}

export function validateImport(obj) {
  if (!obj || typeof obj !== 'object') return 'Not a JSON object.';
  if (obj.app !== 'arm-wrestling-bracket') return 'This file is not an arm wrestling bracket backup.';
  if (obj.schema !== SCHEMA) return `This backup uses an older format (version ${obj.schema}) that this version cannot open.`;
  if (!Array.isArray(obj.divisions)) return 'Backup has no divisions list.';
  for (const d of obj.divisions) {
    if (!d || typeof d.id !== 'string' || typeof d.name !== 'string' || !Array.isArray(d.players) || !Array.isArray(d.rounds))
      return 'A division in the backup is damaged.';
  }
  return null;
}
