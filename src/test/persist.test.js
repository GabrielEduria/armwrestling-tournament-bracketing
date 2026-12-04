import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach } from 'vitest';
import { saveLocal, saveIdb, loadState, resetDbConnection, listHistory, LS_KEY, HISTORY_MAX, backupFileName } from '../lib/persist.js';
import { initialState, reduce, commit, validateImport } from '../lib/store.js';
import { info } from '../lib/division.js';
import { randInt } from '../lib/random.js';

class MemStorage {
  constructor() { this.m = new Map(); }
  getItem(k) { return this.m.has(k) ? this.m.get(k) : null; }
  setItem(k, v) { this.m.set(k, String(v)); }
  removeItem(k) { this.m.delete(k); }
}
globalThis.localStorage = new MemStorage();

async function act(state, action) {
  const [n, desc] = reduce(state, action);
  const next = commit(state, n, desc);
  expect(saveLocal(next)).toBe(true);
  await saveIdb(next);
  return next;
}

async function reload() {
  resetDbConnection();
  const r = await loadState();
  return r.state;
}

describe('crash safety', () => {
  beforeEach(() => globalThis.localStorage = new MemStorage());

  it('reload after every action restores the exact state (full tournament, 2 divisions)', async () => {
    let s = initialState();
    const roundTrip = async (action) => {
      s = await act(s, action);
      const back = await reload();
      expect(back).toEqual(JSON.parse(JSON.stringify(s)));
      s = back; // continue from the reloaded copy, as a real reload would
    };
    await roundTrip({ type: 'ADD_DIVISION', name: 'Heavyweight' });
    await roundTrip({ type: 'ADD_DIVISION', name: 'Lightweight' });
    for (const d of s.divisions) {
      const divId = d.id;
      for (let i = 0; i < 21; i++) await roundTrip({ type: 'ADD_PLAYERS', divId, names: [`Player ${i} Dela Cruz`], checkedIn: i < 20 });
      const players = s.divisions.find((x) => x.id === divId).players;
      await roundTrip({ type: 'CHECKIN', divId, pid: players[20].id, value: true });
      await roundTrip({ type: 'CHECKIN', divId, pid: players[20].id, value: false });
      await roundTrip({ type: 'EDIT_PLAYER', divId, pid: players[3].id, name: 'Renamed Player' });
      await roundTrip({ type: 'START', divId });
      await roundTrip({ type: 'SET_VIEW', div: divId, tab: 'next' });
    }
    let steps = 0;
    for (;;) {
      const running = s.divisions.filter((d) => info(d).stage === 'running');
      if (!running.length) break;
      const d = running[randInt(running.length)];
      const i = info(d);
      const q = i.queue;
      if (steps === 7) {
        await roundTrip({ type: 'DQ', divId: d.id, pid: i.alive[0], reason: 'Withdrew' });
      } else if (steps % 5 === 1 && q.length > 1) {
        await roundTrip({ type: 'NOT_HERE', divId: d.id, matchId: q[0].id, pid: q[0].a });
      } else if (steps % 5 === 2 && q.length > 1) {
        await roundTrip({ type: 'REORDER', divId: d.id, order: [...q.slice(1), q[0]].map((m) => m.id) });
      } else if (steps % 9 === 3) {
        await roundTrip({ type: 'CALL', divId: d.id, matchId: q[0].id, value: true });
      } else if (steps === 11) {
        await roundTrip({ type: 'RECORD', divId: d.id, matchId: q[0].id, winner: q[0].a });
        await roundTrip({ type: 'UNDO_RESULT', divId: d.id, matchId: q[0].id });
      } else {
        await roundTrip({ type: 'RECORD', divId: d.id, matchId: q[0].id, winner: randInt(2) ? q[0].a : q[0].b });
      }
      steps++;
    }
    expect(s.divisions.every((d) => info(d).champion)).toBe(true);
    expect(s.view.tab).toBe('next');
    const hist = await listHistory();
    expect(hist.length).toBe(HISTORY_MAX);
    expect(hist[0].version).toBe(s.version);
  });

  it('picks the newest copy when localStorage and IndexedDB disagree', async () => {
    let s = initialState();
    s = await act(s, { type: 'ADD_DIVISION', name: 'A' });
    const older = s;
    s = commit(s, reduce(s, { type: 'ADD_DIVISION', name: 'B' })[0], 'B');
    await saveIdb(s); // IDB newer, localStorage older
    expect((await reload()).divisions.length).toBe(2);
    const s2 = commit(s, reduce(s, { type: 'ADD_DIVISION', name: 'C' })[0], 'C');
    saveLocal(s2); // localStorage newer
    expect((await reload()).divisions.length).toBe(3);
    expect(older.version).toBeLessThan(s2.version);
  });

  it('validates imports and names backups', () => {
    expect(validateImport({})).toMatch(/not an arm wrestling/);
    const s = initialState();
    expect(validateImport(JSON.parse(JSON.stringify(s)))).toBe(null);
    const name = backupFileName(s, null, new Date(2026, 11, 6, 14, 32, 10));
    expect(name).toBe('tournament-backup_2026-12-06_14-32-10_after-result-0.json');
    expect(LS_KEY).toBeTruthy();
  });
});
