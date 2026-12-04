// Multi-laptop sync, pure part (no Firebase here, so it can be tested).
//
// Every laptop keeps the whole tournament locally (localStorage + IndexedDB), exactly as before.
// A division is "own" when this laptop runs it, or "remote" (d.remote === true) when another
// laptop runs it. Own divisions are uploaded to Firestore after every change; remote divisions are
// copied in from Firestore and are view-only here. Local data always wins for own divisions, so a
// laptop keeps scoring with no internet and catches up later.

export const EVENT_ID = 'main';
export const divisionsPath = () => ['events', EVENT_ID, 'divisions'];

export const isRemote = (d) => !!d?.remote;

// What goes into the Firestore document for one division.
// The division is stored as a JSON string: Firestore can't hold arrays inside arrays.
export function toDoc(div, device) {
  const { remote, owner, ownerName, cloudAt, ...plain } = div;
  return {
    json: JSON.stringify(plain),
    name: plain.name,
    owner: device.id,
    ownerName: device.name,
    updatedAt: Date.now(),
  };
}

// The document text each remote division was made from. Two saves can carry the same updatedAt
// (same millisecond), so "unchanged" is decided by the text itself, never by the time alone.
const sourceJson = new WeakMap();

export function fromDoc(id, doc) {
  const d = JSON.parse(doc.json);
  const out = { ...d, id, remote: true, owner: doc.owner, ownerName: doc.ownerName || 'another laptop', cloudAt: doc.updatedAt || 0 };
  sourceJson.set(out, doc.json);
  return out;
}

const sameDoc = (d, doc) => isRemote(d) && d.owner === doc.owner && d.ownerName === (doc.ownerName || 'another laptop') && sourceJson.get(d) === doc.json;

// Which own divisions changed between two states: {put: [division], del: [divisionId]}.
// The reducer never mutates, so a changed division is a new object.
export function uploadPlan(prev, next, { all = false } = {}) {
  const before = new Map((prev?.divisions || []).map((d) => [d.id, d]));
  const after = new Map((next?.divisions || []).map((d) => [d.id, d]));
  const put = [];
  const del = [];
  for (const d of next?.divisions || []) {
    if (isRemote(d)) continue;
    if (all || before.get(d.id) !== d) put.push(d);
  }
  for (const d of prev?.divisions || []) {
    if (isRemote(d)) continue;
    if (!after.has(d.id)) del.push(d.id);
  }
  return { put, del };
}

// Bring Firestore documents into the local state.
//   docs: [{id, data}] for every division document in the event
//   complete: true when the list came from the server (then remote divisions missing from it are
//             removed); false for an offline cache snapshot (nothing is removed then)
// Returns the same state object when nothing changed.
export function mergeCloud(state, docs, deviceId, { complete = true } = {}) {
  const byId = new Map(docs.map((x) => [x.id, x.data]));
  let changed = false;
  const out = [];
  for (const d of state.divisions) {
    const doc = byId.get(d.id);
    if (doc && doc.owner !== deviceId) {
      // Run by another laptop (also after that laptop took this division over).
      if (sameDoc(d, doc)) out.push(d);
      else {
        try {
          out.push(fromDoc(d.id, doc));
          changed = true;
        } catch {
          out.push(d); // damaged document: keep what we have
        }
      }
    } else if (!doc && isRemote(d) && complete) {
      changed = true; // deleted on the laptop that ran it
    } else {
      out.push(d); // own division (local always wins), or not loaded yet
    }
  }
  const known = new Set(state.divisions.map((d) => d.id));
  const added = [];
  for (const x of docs) {
    if (known.has(x.id) || x.data.owner === deviceId) continue;
    try {
      added.push(fromDoc(x.id, x.data));
    } catch {
      /* skip damaged */
    }
  }
  if (added.length) {
    added.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || a.name.localeCompare(b.name));
    out.push(...added);
    changed = true;
  }
  if (!changed) return state;
  const view = state.view?.div && !out.some((d) => d.id === state.view.div) ? { div: null, tab: 'overview' } : state.view;
  return { ...state, divisions: out, view };
}

// Actions anyone may use, even when signed out (view-only devices).
export const VIEW_ACTIONS = new Set(['SET_VIEW', 'THEME', 'FEED_FILTER']);
