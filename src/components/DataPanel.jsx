import { useEffect, useState } from 'react';
import { Btn, Card, H2, Modal, Pill } from './ui.jsx';
import { listHistory, fmtTime } from '../lib/persist.js';
import { validateImport, totalResults } from '../lib/store.js';
import { resultFeed } from '../lib/division.js';
import { firebaseConfigured, missingFirebaseVars, firebaseConfig, getFirebaseApp } from '../lib/firebase.js';

const fmtDate = (t) => (t ? new Date(t).toLocaleString() : 'unknown');

export default function DataPanel({ state, dispatch, backup, save, persisted, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder }) {
  const [hist, setHist] = useState([]);
  const [restore, setRestore] = useState(null);
  const [imp, setImp] = useState(null); // {state, error}
  const [reset, setReset] = useState(false);
  const [copied, setCopied] = useState('');

  useEffect(() => {
    listHistory().then(setHist);
  }, [state.version]);

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      const error = validateImport(obj);
      setImp({ state: obj, error, file: f.name });
    } catch (err) {
      setImp({ error: `Could not read file: ${err.message}`, file: f.name });
    }
  };

  const copy = async () => {
    const txt = JSON.stringify(state);
    try {
      await navigator.clipboard.writeText(txt);
      setCopied('Copied JSON to clipboard.');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = txt;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      setCopied('Copied JSON (fallback).');
    }
  };

  const paper = state.divisions
    .filter((d) => d.started)
    .map(
      (d) =>
        `${d.name}: ` +
        resultFeed(d)
          .map((f) => (f.type === 'dq' ? `${f.text}` : `${f.code} ${f.winnerName} def. ${f.loserName}`))
          .join(' | ')
    )
    .join('\n');

  return (
    <div>
      <H2>Save status</H2>
      <Card className="text-lg">
        <p>
          Last saved <b>{fmtTime(save.at)}</b> to this device (localStorage + IndexedDB), after every action.
        </p>
        {save.error && <p className="err">{save.error}</p>}
        <p className="mt-1">
          Persistent storage:{' '}
          {persisted ? <Pill tone="green">granted</Pill> : <Pill tone="amber">not granted (browser may clear data if disk is low)</Pill>}
        </p>
        <p className="mt-1">{totalResults(state)} results recorded.</p>
      </Card>

      <H2>Backup folder</H2>
      <Card className="text-lg">
        {folder.status === 'unsupported' ? (
          <p>
            This browser can't save into a folder by itself (folders work in Chrome or Edge on a computer). Backups are kept inside the app, and one file
            downloads only when a division finishes. Use <b>Download backup</b> below any time you want a file.
          </p>
        ) : folder.status === 'none' ? (
          <>
            <p>
              Pick a folder once and backup files are saved into it automatically (every 10 results and when a division finishes), with no download pop-ups.
              Until then, backups stay inside the app and a file downloads only when a division finishes.
            </p>
            <div className="row">
              <Btn variant="primary" onClick={chooseFolder}>
                Choose backup folder
              </Btn>
            </div>
          </>
        ) : (
          <>
            <p>
              Folder: <b>{folder.name}</b>{' '}
              {folder.status === 'ok' ? <Pill tone="green">saving here</Pill> : <Pill tone="amber">needs permission</Pill>}
            </p>
            <p className="muted m-0">Backups are written here every 10 results and when a division finishes.</p>
            <div className="row">
              {folder.status === 'prompt' && (
                <Btn variant="primary" onClick={reconnectFolder}>
                  Allow saving to {folder.name}
                </Btn>
              )}
              <Btn onClick={chooseFolder}>Change folder</Btn>
              <Btn onClick={forgetFolder}>Stop using folder</Btn>
            </div>
          </>
        )}
        {folder.error && <p className="err">{folder.error}</p>}
        {lastBackup && (
          <p className="muted m-0">
            Last backup {fmtTime(lastBackup.at)}: <code className="text-base">{lastBackup.name}</code> {lastBackup.where ? `in ${lastBackup.where}` : '(downloaded)'}
          </p>
        )}
      </Card>

      <H2>Backup</H2>
      <Card className="row">
        <Btn variant="primary" onClick={() => backup(null)}>
          {folder.status === 'ok' ? 'Save backup now' : 'Download backup'}
        </Btn>
        <label className="btn ghost cursor-pointer">
          Import backup
          <input type="file" accept="application/json,.json" className="sr-only" onChange={onFile} />
        </label>
        <Btn onClick={copy}>Copy JSON</Btn>
        {copied && <span className="self-center">{copied}</span>}
      </Card>

      <H2>Restore previous state</H2>
      <Card className="gap-0">
        {hist.length === 0 && <p className="muted">No snapshots yet.</p>}
        {hist.map((h, n) => (
          <div key={h.hid} className="flex min-h-12 flex-wrap items-center gap-2 border-t py-2 first:border-t-0" style={{ borderColor: 'var(--line)' }}>
            <span className="w-24 font-mono tabular-nums">{fmtTime(h.savedAt)}</span>
            <span className="min-w-0 flex-1">{h.lastAction}</span>
            {n === 0 ? (
              <Pill tone="green">current</Pill>
            ) : (
              <Btn variant="ghost" onClick={() => setRestore(h)}>
                Restore
              </Btn>
            )}
          </div>
        ))}
      </Card>

      <H2>Paper log (all divisions, one line each)</H2>
      <pre className="panel block whitespace-pre-wrap font-mono text-sm">{paper || '(no results yet)'}</pre>

      <H2>Several devices</H2>
      <Card className="text-lg">
        Everything is stored on this device only and works without Wi-Fi. There is no live sync between devices (that needs a server). To move a tournament to
        another device, Download backup here and Import it there.
        <p className="mt-2">
          Firebase:{' '}
          {firebaseConfigured && getFirebaseApp() ? (
            <Pill tone="green">connected to {firebaseConfig.projectId}</Pill>
          ) : (
            <Pill tone="amber">not configured (missing {missingFirebaseVars.join(', ')})</Pill>
          )}
        </p>
      </Card>

      <H2>New tournament</H2>
      <Card>
        <Btn variant="danger" onClick={() => setReset(true)}>
          New tournament…
        </Btn>
      </Card>

      <Modal
        open={!!restore}
        title="Restore this snapshot?"
        onClose={() => setRestore(null)}
        actions={
          <>
            <Btn onClick={() => setRestore(null)}>Cancel</Btn>
            <Btn
              variant="danger"
              onClick={() => {
                dispatch({ type: 'REPLACE_ALL', state: restore.state, label: `Restored snapshot from ${fmtTime(restore.savedAt)}` });
                setRestore(null);
              }}
            >
              Restore
            </Btn>
          </>
        }
      >
        {restore && (
          <p>
            Go back to <b>{fmtTime(restore.savedAt)}</b> ({restore.lastAction}). The current state stays in this list, so you can undo the restore.
          </p>
        )}
      </Modal>

      <Modal
        open={!!imp}
        title="Import backup"
        onClose={() => setImp(null)}
        actions={
          <>
            <Btn onClick={() => setImp(null)}>Cancel</Btn>
            {imp && !imp.error && (
              <Btn
                variant="danger"
                onClick={() => {
                  backup('before-import');
                  dispatch({ type: 'REPLACE_ALL', state: imp.state, label: `Imported ${imp.file}` });
                  setImp(null);
                }}
              >
                Replace current state
              </Btn>
            )}
          </>
        }
      >
        {imp?.error ? (
          <p className="err">{imp.error}</p>
        ) : (
          imp && (
            <div>
              <p>
                File: <b>{imp.file}</b>
              </p>
              <p>
                Saved: <b>{fmtDate(imp.state.savedAt)}</b>
              </p>
              <p>
                Results recorded: <b>{totalResults(imp.state)}</b> in {imp.state.divisions.length} division(s): {imp.state.divisions.map((d) => d.name).join(', ')}
              </p>
              <p className="mt-2" style={{ color: 'var(--lose)' }}>This replaces everything on this device. A backup of the current state is saved first.</p>
            </div>
          )
        )}
      </Modal>

      <Modal
        open={reset}
        title="Start a new tournament?"
        onClose={() => setReset(false)}
        actions={
          <>
            <Btn onClick={() => setReset(false)}>Cancel</Btn>
            <Btn
              variant="danger"
              onClick={() => {
                backup('before-new-tournament');
                dispatch({ type: 'NEW_TOURNAMENT' });
                setReset(false);
              }}
            >
              Save backup & start new
            </Btn>
          </>
        }
      >
        All divisions, rosters and results will be cleared. A backup file is saved first.
      </Modal>
    </div>
  );
}
