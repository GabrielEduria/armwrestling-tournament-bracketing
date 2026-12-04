import { useEffect, useRef, useState } from 'react';
import { useStore } from './useStore.js';
import { Btn, Modal, cx } from './components/ui.jsx';
import Overview from './components/Overview.jsx';
import Roster from './components/Roster.jsx';
import { UpNext } from './components/Queue.jsx';
import { RoundView, Standings, Results, ChampionTab } from './components/RoundTabs.jsx';
import Rankings from './components/Rankings.jsx';
import DataPanel from './components/DataPanel.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { info, nameOf } from './lib/division.js';
import { fmtTime } from './lib/persist.js';
import { allMatches, stageLabel } from './lib/rounds.js';

const SETUP_TABS = [['roster', 'Roster']];
const PLAY_TABS = [
  ['next', 'Up Next'],
  ['round', 'Rounds'],
  ['standings', 'Standings'],
  ['rankings', 'Rankings'],
  ['results', 'Results'],
  ['champion', 'Champion'],
  ['roster', 'Roster'],
];
// Older saved views pointed at tabs that are now merged into Standings.
const TAB_ALIAS = { wpool: 'standings', lpool: 'standings', out: 'standings' };
const THEMES = { system: 'Auto', light: 'Light', dark: 'Dark' };
const NEXT_THEME = { system: 'light', light: 'dark', dark: 'system' };

// The screen for one tab of a division (tested in src/test/screens.test.jsx: every tab must draw something).
export function TabContent({ t, div, dispatch, onRecorded }) {
  if (t === 'roster') return <Roster div={div} dispatch={dispatch} />;
  if (t === 'next') return <UpNext div={div} dispatch={dispatch} onRecorded={onRecorded} />;
  if (t === 'round') return <RoundView div={div} dispatch={dispatch} />;
  if (t === 'standings') return <Standings div={div} dispatch={dispatch} />;
  if (t === 'rankings') return <Rankings div={div} dispatch={dispatch} />;
  if (t === 'results') return <Results div={div} dispatch={dispatch} />;
  if (t === 'champion') return <ChampionTab div={div} />;
  return null;
}
export const tabsFor = (stage) => (stage === 'setup' ? SETUP_TABS : PLAY_TABS);

export default function App() {
  const store = useStore();
  const { state, dispatch, save, restored, setRestored, persisted, backup, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder, cloud, signIn, signOut, renameDevice, testSync } = store;
  const [takeOver, setTakeOver] = useState(false);
  const [toast, setToast] = useState(null);
  const [crash, setCrash] = useState(null);
  useEffect(() => {
    const onErr = (e) => setCrash(String(e?.error?.message || e?.reason?.message || e?.message || e?.reason || 'Unknown error'));
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    return () => {
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onErr);
    };
  }, []);
  const toastTimer = useRef(null);
  const theme = state?.theme || 'system';

  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  if (!state) return <div className="shell pt-8 text-2xl">Loading saved tournament…</div>;

  const div = state.divisions.find((d) => d.id === state.view.div);
  const tab = TAB_ALIAS[state.view.tab] || state.view.tab;
  const go = (divId, t) => dispatch({ type: 'SET_VIEW', div: divId, tab: t });
  const onRecorded = (divId, matchId) => {
    clearTimeout(toastTimer.current);
    setToast({ divId, matchId });
    toastTimer.current = setTimeout(() => setToast(null), 8000);
  };

  const i = div ? info(div) : null;
  // View-only: signed-out devices see everything but change nothing; other laptops' divisions are view-only here.
  const viewOnly = cloud.enabled && !cloud.user;
  const locked = viewOnly || !!div?.remote;
  const chip = !div
    ? tab === 'data'
      ? 'Data'
      : `${state.divisions.length} division${state.divisions.length === 1 ? '' : 's'}`
    : i.stage === 'setup'
      ? 'Not started'
      : i.stage === 'finished'
        ? 'Finished'
        : stageLabel(i.round);

  let body;
  if (!div) {
    body = tab === 'data' ? <DataPanel {...{ state, dispatch, backup, save, persisted, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder, cloud, signIn, signOut, renameDevice, testSync }} /> : <Overview state={state} dispatch={dispatch} viewOnly={viewOnly} />;
  } else {
    const tabs = tabsFor(i.stage);
    const t = tabs.some(([k]) => k === tab) ? tab : tabs[0][0];
    body = (
      <>
        <nav className="tabs no-print" role="tablist" aria-label="Division sections">
          {tabs.map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={t === k} className={cx(t === k && 'on')} onClick={() => go(div.id, k)}>
              {label}
            </button>
          ))}
        </nav>
        {div.remote && (
          <div className="notice no-print">
            <span className="flex-1">
              <b>{div.ownerName}</b> runs this division. View only on this laptop; it updates live.
            </span>
            {!viewOnly && <Btn onClick={() => setTakeOver(true)}>Take over</Btn>}
          </div>
        )}
        <fieldset className="lock" disabled={locked}>
          <TabContent t={t} div={div} dispatch={dispatch} onRecorded={onRecorded} />
        </fieldset>
        <Modal
          open={takeOver}
          title={`Run ${div.name} on this laptop?`}
          onClose={() => setTakeOver(false)}
          actions={
            <>
              <Btn onClick={() => setTakeOver(false)}>Cancel</Btn>
              <Btn
                variant="danger"
                onClick={() => {
                  setTakeOver(false);
                  dispatch({ type: 'TAKE_OVER', divId: div.id });
                }}
              >
                Take over
              </Btn>
            </>
          }
        >
          <p>
            Only do this if <b>{div.ownerName}</b> is broken or switched off. From now on this laptop records results for {div.name}, and {div.ownerName} becomes view only
            for it. Results entered on {div.ownerName} that never reached the internet are not included.
          </p>
        </Modal>
      </>
    );
  }

  const toastDiv = toast && state.divisions.find((d) => d.id === toast.divId);
  const toastRes = toastDiv && allMatches(toastDiv).find((m) => m.id === toast.matchId && m.kind === 'result');

  return (
    <div className="shell">
      <header className="top">
        <div>
          <h1>Arm Wrestling Bracket</h1>
          <p>{div ? `${div.name}. Two losses and you are out.` : 'All divisions. Two losses and you are out.'}</p>
        </div>
        <div className="meta">
          <span className="roundchip">{chip}</span>
          <span className={cx('status', save.error && 'bad')} role="status" title={save.error || 'Saved after every action'}>
            {save.error ? 'SAVE FAILED' : `Saved ${fmtTime(save.at)}`}
          </span>
          {cloud.enabled && (
            <button type="button" className={cx('status cloud', cloud.error && 'bad')} onClick={() => go(null, 'data')} title={cloud.error || 'Laptops & sync'}>
              {cloud.error
                ? 'Sync problem'
                : cloud.user === undefined
                  ? 'Connecting…'
                  : !cloud.user
                    ? 'View only · Sign in'
                    : cloud.status === 'live'
                      ? '● Live'
                      : cloud.status === 'syncing'
                        ? 'Syncing…'
                        : 'Offline · will sync'}
            </button>
          )}
        </div>
      </header>

      <nav className="chips no-print" aria-label="Divisions">
        <button type="button" className={cx('divchip', !div && tab !== 'data' && 'on')} onClick={() => go(null, 'overview')}>
          All Divisions
        </button>
        {state.divisions.map((d) => {
          const st = info(d).stage;
          return (
            <button
              key={d.id}
              type="button"
              className={cx('divchip', div?.id === d.id && 'on')}
              onClick={() => go(d.id, d.id === state.view.div ? tab : st === 'setup' ? 'roster' : st === 'finished' ? 'rankings' : 'next')}
            >
              <span className={cx('dot', st === 'setup' ? 'set' : st === 'finished' ? 'fin' : 'run')} />
              {d.name}
            </button>
          );
        })}
        <button type="button" className={cx('divchip', !div && tab === 'data' && 'on')} onClick={() => go(null, 'data')}>
          Data
        </button>
        <button type="button" className="divchip" onClick={() => dispatch({ type: 'THEME', value: NEXT_THEME[theme] })} aria-label="Change light/dark theme">
          Theme: {THEMES[theme]}
        </button>
      </nav>

      {save.error && (
        <div className="notice bad" role="alert">
          {save.error} Download a backup now (Data).
        </div>
      )}
      {folder.status === 'prompt' && (
        <div className="notice warn no-print">
          <span className="flex-1">Backups to the folder "{folder.name}" are paused until you allow it again.</span>
          <Btn variant="primary" onClick={reconnectFolder}>
            Allow
          </Btn>
        </div>
      )}
      {viewOnly && cloud.user === null && (
        <div className="notice no-print">
          <span className="flex-1">View only. Organizers: sign in on this laptop to run divisions.</span>
          <Btn variant="primary" onClick={() => go(null, 'data')}>
            Sign in
          </Btn>
        </div>
      )}
      {cloud.error && (
        <div className="notice bad no-print" role="alert">
          <span className="flex-1">Sync: {cloud.error}</span>
          <button type="button" className="link" onClick={() => go(null, 'data')}>
            Details
          </button>
        </div>
      )}
      {crash && (
        <div className="notice bad no-print" role="alert">
          <span className="flex-1">Error: {crash}. Your saved results are safe. If this keeps happening, send this message to the developer.</span>
          <button type="button" className="link" style={{ color: '#fff' }} onClick={() => setCrash(null)}>
            Dismiss
          </button>
        </div>
      )}
      {restored && (
        <div className="notice">
          <span className="flex-1">Restored from last save at {fmtTime(restored.at)}</span>
          <button type="button" className="link" onClick={() => setRestored(null)}>
            OK
          </button>
        </div>
      )}

      <main>
        <ErrorBoundary resetKey={`${state.view.div}|${state.view.tab}`} onHome={() => go(null, 'overview')}>
          {body}
        </ErrorBoundary>
      </main>

      {toastRes && (
        <div className="toast no-print">
          <span className="flex-1">
            <b>{nameOf(toastDiv, toastRes.winner)}</b> def. {nameOf(toastDiv, toastRes.loser)}
          </span>
          <Btn
            variant="primary"
            onClick={() => {
              dispatch({ type: 'UNDO_RESULT', divId: toast.divId, matchId: toast.matchId });
              setToast(null);
            }}
          >
            Undo
          </Btn>
        </div>
      )}
    </div>
  );
}
