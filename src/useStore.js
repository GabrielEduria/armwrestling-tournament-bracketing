import { useCallback, useEffect, useRef, useState } from 'react';
import { reduce, commit, initialState, totalResults, validateImport } from './lib/store.js';
import {
  saveLocal,
  LS_KEY,
  saveIdb,
  loadState,
  requestPersistence,
  downloadJson,
  folderSupported,
  getBackupFolder,
  pickBackupFolder,
  forgetBackupFolder,
  folderPermission,
  writeBackupToFolder,
} from './lib/persist.js';
import { info } from './lib/division.js';
import { uploadPlan, VIEW_ACTIONS } from './lib/sync.js';
import { startCloud, cloudErrorText } from './lib/cloud.js';
import { getDevice, setDeviceName } from './lib/device.js';
import { firebaseConfigured } from './lib/firebase.js';

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'division';

export function useStore() {
  const [state, setState] = useState(null);
  const ref = useRef(null);
  const [save, setSave] = useState({ at: 0, error: null });
  const [restored, setRestored] = useState(null);
  const [persisted, setPersisted] = useState(null);
  const [lastBackup, setLastBackup] = useState(null);
  // Backup folder: status 'unsupported' | 'none' | 'ok' | 'prompt' (needs a tap to allow again)
  const [folder, setFolder] = useState({ status: folderSupported() ? 'none' : 'unsupported', name: null, error: null });
  const dirRef = useRef(null);

  // Multi-laptop sync. user: undefined = still checking, null = signed out, {email} = organizer.
  const [cloud, setCloud] = useState({ enabled: firebaseConfigured, user: undefined, status: 'connecting', error: null, device: getDevice() });
  const cloudApi = useRef(null);
  const lastDocs = useRef(null); // latest Firestore snapshot, to re-apply after an import/restore
  const serverSeen = useRef(false); // merged at least one snapshot from the server
  const userRef = useRef(undefined);
  const uploadedAll = useRef(false);

  const persist = useCallback((s, history) => {
    // localStorage is synchronous: the state is on disk before React shows it.
    const ok = saveLocal(s);
    setSave({ at: s.savedAt, error: ok ? null : 'Could not write to localStorage (storage full or blocked).' });
    saveIdb(s, history).catch((e) =>
      setSave({ at: s.savedAt, error: `IndexedDB save failed${ok ? ' (localStorage copy is OK)' : ''}: ${e?.message || e}` })
    );
    return ok;
  }, []);

  useEffect(() => {
    let alive = true;
    loadState()
      .then((r) => {
        if (!alive) return;
        let s = r && !validateImport(r.state) ? r.state : null;
        if (s) setRestored({ at: s.savedAt, source: r.source });
        else s = initialState();
        ref.current = s;
        setState(s);
        setSave({ at: s.savedAt, error: null });
      })
      .catch(() => {
        const s = initialState();
        ref.current = s;
        setState(s);
      });
    requestPersistence().then(setPersisted);
    if (folderSupported())
      getBackupFolder().then(async (dir) => {
        if (!alive || !dir) return;
        dirRef.current = dir;
        const p = await folderPermission(dir).catch(() => 'prompt');
        if (alive) setFolder({ status: p === 'granted' ? 'ok' : 'prompt', name: dir.name, error: null });
      });
    return () => {
      alive = false;
    };
  }, []);

  // Two tabs of the app on the same laptop: when another tab saves, take its newer copy at once,
  // so an old tab can never save an outdated tournament over newer results.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key !== LS_KEY || !e.newValue || !ref.current) return;
      try {
        const parsed = JSON.parse(e.newValue);
        if ((parsed.savedAt || 0) <= (ref.current.savedAt || 0) || validateImport(parsed)) return;
        const other = { ...parsed, view: ref.current.view }; // keep showing this tab's own screen
        ref.current = other;
        setState(other);
        setSave({ at: other.savedAt, error: null });
      } catch {
        /* ignore a half-written value */
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Save on every way the page can go away.
  useEffect(() => {
    const flush = () => {
      if (!ref.current) return;
      saveLocal(ref.current);
      saveIdb(ref.current, false).catch(() => {});
    };
    const onVis = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, []);

  const readOnly = () => firebaseConfigured && !userRef.current;

  const upload = useCallback((prev, next, opts) => {
    const api = cloudApi.current;
    if (!api || !userRef.current) return;
    const device = getDevice();
    const plan = uploadPlan(prev, next, opts);
    for (const d of plan.put) api.put(d, device);
    for (const id of plan.del) api.del(id);
  }, []);

  // Once signed in and the server's copy has been merged, make sure every own division is in the cloud.
  const uploadAllOnce = useCallback(() => {
    if (uploadedAll.current || !userRef.current || !serverSeen.current || !ref.current) return;
    uploadedAll.current = true;
    upload(null, ref.current, { all: true });
  }, [upload]);

  const applyDocs = useCallback((docs, complete) => {
    const prev = ref.current;
    if (!prev) return;
    const [n] = reduce(prev, { type: 'CLOUD_MERGE', docs, deviceId: getDevice().id, complete });
    if (n === prev) return;
    const next = commit(prev, n, null);
    persist(next, false);
    ref.current = next;
    setState(next);
  }, [persist]);

  useEffect(() => {
    if (!firebaseConfigured || !state) return;
    let alive = true;
    startCloud({
      onAuth: (user) => {
        userRef.current = user;
        if (!user) uploadedAll.current = false;
        setCloud((c) => ({ ...c, user }));
        uploadAllOnce();
      },
      onDocs: (docs, { complete, pending }) => {
        lastDocs.current = docs;
        applyDocs(docs, complete);
        if (complete) serverSeen.current = true;
        // The error stays until a later save is accepted by the server (onSaved), so it can't flash and vanish.
        setCloud((c) => ({ ...c, status: pending ? 'syncing' : complete ? 'live' : 'offline' }));
        uploadAllOnce();
      },
      onSaved: () => setCloud((c) => (c.error ? { ...c, error: null } : c)),
      onError: (err) => setCloud((c) => ({ ...c, error: cloudErrorText(err) })),
    })
      .then((api) => {
        if (alive) cloudApi.current = api;
        uploadAllOnce();
      })
      .catch((err) => setCloud((c) => ({ ...c, status: 'offline', error: cloudErrorText(err) })));
    return () => {
      alive = false;
    };
  }, [!!state, applyDocs, uploadAllOnce]); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = useCallback(async (email, password) => {
    const api = cloudApi.current;
    if (!api) throw new Error('Still connecting to Firebase, try again in a moment.');
    try {
      await api.signIn(email, password);
    } catch (e) {
      throw new Error(cloudErrorText(e));
    }
  }, []);
  const signOut = useCallback(() => cloudApi.current?.signOut(), []);
  const testSync = useCallback(async () => {
    const api = cloudApi.current;
    if (!api) throw new Error('Still connecting to Firebase.');
    try {
      await api.test(userRef.current?.uid);
      setCloud((c) => ({ ...c, error: null }));
      upload(null, ref.current, { all: true }); // resend everything now that it works
    } catch (e) {
      throw new Error(cloudErrorText(e));
    }
  }, [upload]);
  const renameDevice = useCallback((name) => {
    const device = setDeviceName(name);
    setCloud((c) => ({ ...c, device }));
    upload(null, ref.current, { all: true }); // the other laptops show the new name
  }, [upload]);

  // Saves a backup file. With a backup folder it is written there silently; otherwise it downloads.
  // Automatic backups (auto=true) never download when there is no folder, except when a division
  // finishes (keep=true), so the browser isn't filling up Downloads during the event.
  const backup = useCallback(async (reason, { auto = false, keep = false } = {}) => {
    const s = ref.current;
    const dir = dirRef.current;
    if (dir) {
      try {
        if ((await folderPermission(dir)) !== 'granted') throw new Error('permission');
        const name = await writeBackupToFolder(dir, s, reason);
        setLastBackup({ name, at: Date.now(), where: dir.name });
        setFolder((f) => ({ ...f, status: 'ok', error: null }));
        return name;
      } catch (e) {
        setFolder((f) => ({
          ...f,
          status: 'prompt',
          error: e?.message === 'permission' ? null : `Could not write to the backup folder: ${e?.message || e}`,
        }));
      }
    }
    if (auto && !keep) return null;
    const name = downloadJson(s, reason);
    setLastBackup({ name, at: Date.now(), where: null });
    return name;
  }, []);

  const chooseFolder = useCallback(async () => {
    try {
      const dir = await pickBackupFolder();
      dirRef.current = dir;
      setFolder({ status: 'ok', name: dir.name, error: null });
      return true;
    } catch (e) {
      if (e?.name !== 'AbortError') setFolder((f) => ({ ...f, error: `Could not use that folder: ${e?.message || e}` }));
      return false;
    }
  }, []);

  const reconnectFolder = useCallback(async () => {
    const dir = dirRef.current;
    if (!dir) return chooseFolder();
    const p = await folderPermission(dir, true).catch(() => 'denied');
    setFolder({ status: p === 'granted' ? 'ok' : 'prompt', name: dir.name, error: p === 'granted' ? null : 'Permission not given.' });
    return p === 'granted';
  }, [chooseFolder]);

  const forgetFolder = useCallback(async () => {
    dirRef.current = null;
    await forgetBackupFolder().catch(() => {});
    setFolder({ status: 'none', name: null, error: null });
  }, []);

  const dispatch = useCallback(
    (action) => {
      const prev = ref.current;
      if (!prev) return prev;
      // Signed-out devices (players' phones) can look but not change anything.
      if (readOnly() && !VIEW_ACTIONS.has(action.type)) return prev;
      const [n, desc] = reduce(prev, action);
      if (n === prev) return prev;
      const next = commit(prev, n, desc);
      persist(next, !!desc);
      ref.current = next;
      setState(next);

      // Send this laptop's changed divisions to the other laptops.
      upload(prev, next);
      if (action.type === 'REPLACE_ALL' && lastDocs.current) {
        applyDocs(lastDocs.current, false);
        upload(null, ref.current, { all: true });
      }

      // Automatic backup files
      const before = totalResults(prev);
      const after = totalResults(next);
      if (action.type === 'RECORD' && after > before && after % 10 === 0) backup(null, { auto: true });
      for (const d of next.divisions) {
        const old = prev.divisions.find((x) => x.id === d.id);
        if (old && old.started && info(old).stage !== 'finished' && info(d).stage === 'finished') {
          backup(`after-result-${after}_finished-${slug(d.name)}`, { auto: true, keep: true });
        }
      }
      return next;
    },
    [persist, backup, upload, applyDocs]
  );

  return { state, dispatch, save, restored, setRestored, persisted, backup, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder, cloud, signIn, signOut, renameDevice, testSync };
}
