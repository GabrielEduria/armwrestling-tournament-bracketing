import { describe, it, expect } from 'vitest';
import { run, makeDivision, div, playOut } from './helpers.js';
import { reduce, commit, initialState } from '../lib/store.js';
import { uploadPlan, mergeCloud, toDoc, fromDoc } from '../lib/sync.js';
import { info } from '../lib/division.js';
import { randInt } from '../lib/random.js';

// A fake Firestore: one map of division documents shared by every simulated laptop.
function makeCloud() {
  const docs = new Map();
  return {
    docs,
    upload(prev, next, device, opts) {
      const plan = uploadPlan(prev, next, opts);
      for (const d of plan.put) docs.set(d.id, { ...toDoc(d, device), updatedAt: (docs.get(d.id)?.updatedAt || 0) + 1 });
      for (const id of plan.del) docs.delete(id);
    },
    list: () => [...docs].map(([id, data]) => ({ id, data })),
  };
}

// One laptop: local state + device identity; every action is uploaded like useStore does.
function laptop(cloud, id) {
  const device = { id, name: `Table ${id}` };
  const me = {
    device,
    s: initialState(),
    online: true,
    act(action) {
      const [n, desc] = reduce(me.s, action);
      if (n === me.s) return;
      const next = commit(me.s, n, desc);
      if (me.online) cloud.upload(me.s, next, device);
      else me.unsent = true;
      me.s = next;
    },
    pull(complete = true) {
      if (!me.online) return;
      if (me.unsent) {
        cloud.upload(null, me.s, device, { all: true }); // queued writes go out on reconnect
        me.unsent = false;
      }
      const [n] = reduce(me.s, { type: 'CLOUD_MERGE', docs: cloud.list(), deviceId: id, complete });
      if (n !== me.s) me.s = commit(me.s, n, null);
    },
  };
  return me;
}

const strip = (d) => {
  const { remote, owner, ownerName, cloudAt, ...plain } = d;
  return plain;
};

describe('upload plan', () => {
  it('sends only changed own divisions and deletions, never remote ones', () => {
    let { s, divId } = makeDivision(4);
    const plan0 = uploadPlan(null, s, { all: true });
    expect(plan0.put.map((d) => d.id)).toEqual([divId]);
    const s2 = run(s, { type: 'SET_VIEW', div: null, tab: 'overview' });
    expect(uploadPlan(s, s2).put).toEqual([]); // view change: nothing to send
    const s3 = run(s2, { type: 'START', divId });
    expect(uploadPlan(s2, s3).put.map((d) => d.id)).toEqual([divId]);
    const remote = { ...div(s3, divId), id: 'other', remote: true };
    const s4 = { ...s3, divisions: [...s3.divisions, remote] };
    expect(uploadPlan(s3, s4).put.map((d) => d.id)).toEqual([]);
    const s5 = run(s4, { type: 'DELETE_DIVISION', divId });
    expect(uploadPlan(s4, s5).del).toEqual([divId]);
  });
});

describe('merge from the cloud', () => {
  it('adds other laptops divisions as view-only, ignores own documents', () => {
    const { s, divId } = makeDivision(6);
    const doc = { ...toDoc(div(s, divId), { id: 'B', name: 'Table 2' }), updatedAt: 5 };
    const mine = { ...toDoc(div(s, divId), { id: 'A', name: 'Table 1' }), updatedAt: 6 };
    const empty = initialState();
    const m = mergeCloud(empty, [{ id: 'x1', data: doc }, { id: 'x2', data: mine }], 'A');
    expect(m.divisions.map((d) => d.id)).toEqual(['x1']);
    expect(m.divisions[0].remote).toBe(true);
    expect(m.divisions[0].ownerName).toBe('Table 2');
    // same document again: same state object (no save, no re-render)
    expect(mergeCloud(m, [{ id: 'x1', data: doc }], 'A')).toBe(m);
    // offline cache snapshot without it: kept; server snapshot without it: removed
    expect(mergeCloud(m, [], 'A', { complete: false })).toBe(m);
    expect(mergeCloud(m, [], 'A', { complete: true }).divisions).toEqual([]);
  });

  it('a division taken over by another laptop becomes view-only here', () => {
    const { s, divId } = makeDivision(6);
    const doc = { ...toDoc(div(s, divId), { id: 'B', name: 'Table 2' }), updatedAt: 9 };
    const m = mergeCloud(s, [{ id: divId, data: doc }], 'A');
    expect(div(m, divId).remote).toBe(true);
    // and own divisions are never overwritten by an echo of this laptop's own upload
    const echo = { ...toDoc(div(s, divId), { id: 'A', name: 'Table 1' }), name: 'changed elsewhere?', updatedAt: 10 };
    expect(mergeCloud(s, [{ id: divId, data: echo }], 'A')).toBe(s);
  });

  it('view-only divisions refuse every change except take over', () => {
    let { s, divId } = makeDivision(6);
    s = run(s, { type: 'START', divId });
    const doc = { ...toDoc(div(s, divId), { id: 'B', name: 'Table 2' }), updatedAt: 3 };
    const viewer = mergeCloud(initialState(), [{ id: divId, data: doc }], 'A');
    const m = info(div(viewer, divId)).queue[0];
    for (const a of [
      { type: 'RECORD', divId, matchId: m.id, winner: m.a },
      { type: 'REORDER', divId, order: [] },
      { type: 'DQ', divId, pid: m.a, reason: 'DQ' },
      { type: 'DELETE_DIVISION', divId },
      { type: 'RESHUFFLE_ROUND', divId },
    ])
      expect(reduce(viewer, a)[0]).toBe(viewer);
    const [taken] = reduce(viewer, { type: 'TAKE_OVER', divId });
    expect(div(taken, divId).remote).toBeUndefined();
    expect(reduce(taken, { type: 'RECORD', divId, matchId: m.id, winner: m.a })[0]).not.toBe(taken);
  });

  it('new tournament clears own divisions but keeps the other laptops ones', () => {
    const { s, divId } = makeDivision(4);
    const doc = { ...toDoc(div(s, divId), { id: 'B', name: 'Table 2' }), updatedAt: 3 };
    const both = mergeCloud(s, [{ id: 'other', data: doc }], 'A');
    const fresh = run(both, { type: 'NEW_TOURNAMENT' });
    expect(fresh.divisions.map((d) => d.id)).toEqual(['other']);
  });

  it('division survives the JSON round trip exactly', () => {
    let { s, divId } = makeDivision(9);
    s = run(s, { type: 'START', divId });
    s = playOut(s, divId);
    const d = div(s, divId);
    const back = fromDoc(d.id, toDoc(d, { id: 'B', name: 'x' }));
    expect(strip(back)).toEqual(d);
  });
});

describe('three laptops, three divisions, running at the same time', () => {
  it('every laptop ends up with all three divisions, identical, even with Wi-Fi drops', () => {
    for (let rep = 0; rep < 5; rep++) {
      const cloud = makeCloud();
      const L = ['A', 'B', 'C'].map((id) => laptop(cloud, id));
      const sizes = [8 + rep, 13, 24 - rep];
      const ids = [];
      L.forEach((l, k) => {
        l.act({ type: 'ADD_DIVISION', name: `Division ${k + 1}` });
        const divId = l.s.divisions.find((d) => !d.remote).id;
        ids.push(divId);
        l.act({ type: 'ADD_PLAYERS', divId, names: Array.from({ length: sizes[k] }, (_, i) => `P${k}-${i}`), checkedIn: true });
        l.act({ type: 'START', divId });
      });
      // play all three at once, in random order, with random pulls and outages
      for (let guard = 0; guard < 5000; guard++) {
        const busy = L.map((l, k) => [l, ids[k]]).filter(([l, id]) => info(div(l.s, id)).stage !== 'finished');
        if (!busy.length) break;
        const [l, id] = busy[randInt(busy.length)];
        const q = info(div(l.s, id)).queue;
        l.act({ type: 'RECORD', divId: id, matchId: q[0].id, winner: randInt(2) ? q[0].a : q[0].b });
        const other = L[randInt(3)];
        if (randInt(10) === 0) other.online = !other.online;
        other.pull(randInt(4) !== 0);
      }
      for (const l of L) {
        l.online = true;
        l.pull();
      }
      for (const l of L) l.pull();
      for (const l of L) {
        expect(l.s.divisions.map((d) => d.id).sort()).toEqual([...ids].sort());
        ids.forEach((id, k) => {
          const d = div(l.s, id);
          expect(!!d.remote).toBe(l !== L[k]);
          expect(strip(d)).toEqual(div(L[k].s, id));
          expect(info(d).stage).toBe('finished');
        });
      }
    }
  });
});
