import { useEffect, useRef, useState } from 'react';
import { useStore } from './useStore.js';
import { Btn, cx } from './components/ui.jsx';
import Overview from './components/Overview.jsx';
import Roster from './components/Roster.jsx';
import { UpNext } from './components/Queue.jsx';
import { RoundView, Standings, Results, ChampionTab } from './components/RoundTabs.jsx';
import Rankings from './components/Rankings.jsx';
import DataPanel from './components/DataPanel.jsx';
import { info, nameOf } from './lib/division.js';
import { fmtTime } from './lib/persist.js';
import { allMatches } from './lib/rounds.js';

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

export default function App() {
  const { state, dispatch, save, restored, setRestored, persisted, backup, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder } = useStore();
  const [toast, setToast] = useState(null);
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
  const chip = !div
    ? tab === 'data'
      ? 'Data'
      : `${state.divisions.length} division${state.divisions.length === 1 ? '' : 's'}`
    : i.stage === 'setup'
      ? 'Not started'
      : i.stage === 'finished'
        ? 'Finished'
        : `Round ${i.round.n}`;

  let body;
  if (!div) {
    body = tab === 'data' ? <DataPanel {...{ state, dispatch, backup, save, persisted, lastBackup, folder, chooseFolder, reconnectFolder, forgetFolder }} /> : <Overview state={state} dispatch={dispatch} />;
  } else {
    const tabs = i.stage === 'setup' ? SETUP_TABS : PLAY_TABS;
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
        {t === 'roster' && <Roster div={div} dispatch={dispatch} />}
        {t === 'next' && <UpNext div={div} dispatch={dispatch} onRecorded={onRecorded} />}
        {t === 'round' && <RoundView div={div} dispatch={dispatch} />}
        {t === 'standings' && <Standings div={div} dispatch={dispatch} />}
        {t === 'rankings' && <Rankings div={div} dispatch={dispatch} />}
        {t === 'results' && <Results div={div} dispatch={dispatch} />}
        {t === 'champion' && <ChampionTab div={div} />}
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
      {restored && (
        <div className="notice">
          <span className="flex-1">Restored from last save at {fmtTime(restored.at)}</span>
          <button type="button" className="link" onClick={() => setRestored(null)}>
            OK
          </button>
        </div>
      )}

      <main>{body}</main>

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
