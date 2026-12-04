import { useCallback, useEffect, useRef, useState } from 'react';
import { reduce, commit, initialState, totalResults, validateImport } from './lib/store.js';
import {
  saveLocal,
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
      const [n, desc] = reduce(prev, action);
      if (n === prev) return prev;
      const next = commit(prev, n, desc);
      persist(next, !!desc);
      ref.current = next;
      setState(next);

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
    [persist, backup]
  );

  return { state, dispatch, save, restored, setRestored, persisted, backup, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder };
}
