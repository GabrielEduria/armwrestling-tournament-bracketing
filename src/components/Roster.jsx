import { useEffect, useRef, useState } from 'react';
import { Btn, Modal, cx } from './ui.jsx';
import { fullName } from '../lib/division.js';
import { isDuplicate, parseLines } from '../lib/store.js';
import { lateJoinOpen, lateJoinRound } from '../lib/rounds.js';

export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

function Cutoff({ div, dispatch }) {
  const now = useNow();
  const [h, m] = (div.cutoff || '12:00').split(':').map(Number);
  const cut = new Date();
  cut.setHours(h, m, 0, 0);
  const diff = cut.getTime() - now;
  const abs = Math.abs(diff);
  const hh = Math.floor(abs / 3600000);
  const mm = Math.floor((abs % 3600000) / 60000);
  const ss = Math.floor((abs % 60000) / 1000);
  const span = `${hh ? hh + 'h ' : ''}${mm}m ${String(ss).padStart(2, '0')}s`;
  const label = new Date(0, 0, 0, h, m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return (
    <div className="panel">
      <div className="row justify-between">
        <span className="display text-4xl tabular-nums">{new Date(now).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</span>
        {!div.started && !div.remote && (
          <label className="row gap-2">
            <span className="muted">Cutoff</span>
            <input
              type="time"
              value={div.cutoff || '12:00'}
              onChange={(e) => dispatch({ type: 'SET_CUTOFF', divId: div.id, cutoff: e.target.value || '12:00' })}
              className="field w-36"
            />
          </label>
        )}
      </div>
      {div.started && lateJoinRound(div) === 2 ? (
        <p className="m-0" style={{ color: 'var(--lose)', fontWeight: 600 }}>
          Round 2 is on: a late player can still join below, in the Losers bracket with one loss. Once round 3 starts, late players are disqualified.
        </p>
      ) : div.started && lateJoinOpen(div) ? (
        <p className="m-0" style={{ color: 'var(--lose)', fontWeight: 600 }}>
          Round 1 is still on: a late player can still join below. In round 2 they can still join, but with one loss.
        </p>
      ) : div.started ? (
        <p className="err">Registration is closed, late players are disqualified.</p>
      ) : diff > 0 ? (
        <p className="m-0">
          Registration closes at <b>{label}</b>, in <b className="tabular-nums">{span}</b>.
        </p>
      ) : (
        <p className="err">
          Cutoff {label} passed {span} ago. Anyone not checked in at Start can still join during round 1, or in round 2 with one loss. After that they are DQ (late).
        </p>
      )}
    </div>
  );
}

// During rounds 1 and 2: add someone who wasn't on the roster at all.
function LateAdd({ div, dispatch }) {
  const n = lateJoinRound(div);
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    if (isDuplicate(div, name)) return setErr(`"${name.trim()}" is already on the roster. If they are marked Late, use "Arrived" on their row.`);
    dispatch({ type: 'LATE_JOIN', divId: div.id, name });
    setName('');
    setErr('');
  };
  return (
    <form onSubmit={add} className="mt-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
      <div className="row">
        <input className="field flex-1" placeholder="Late player: full name" aria-label="Late player, full name" value={name} onChange={(e) => { setName(e.target.value); setErr(''); }} />
        <Btn type="submit" variant="primary" disabled={!name.trim()}>
          Add to round {n}
        </Btn>
      </div>
      <p className="muted mb-0 mt-1 text-[15px]">
        {n === 2 ? 'They start with one loss in the Losers bracket and play whoever has its bye.' : 'They play whoever has the round 1 bye.'} If nobody has a bye, they get it and
        the next late player plays them.
      </p>
      {err && <p className="err">{err}</p>}
    </form>
  );
}

function PlayerRow({ div, p, n, dispatch }) {
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(fullName(p));
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const saveEdit = (e) => {
    e.preventDefault();
    if (!name.trim()) return setErr('Enter a name.');
    if (isDuplicate(div, name, p.id)) return setErr(`"${name.trim()}" is already on the roster.`);
    dispatch({ type: 'EDIT_PLAYER', divId: div.id, pid: p.id, name });
    setEdit(false);
    setErr('');
  };
  if (edit)
    return (
      <li>
        <form onSubmit={saveEdit} className="row w-full">
          <input className="field min-w-[12rem] flex-1" value={name} onChange={(e) => setName(e.target.value)} aria-label="Full name" autoFocus />
          <Btn type="submit" variant="primary">
            Save
          </Btn>
          <Btn onClick={() => setEdit(false)}>Cancel</Btn>
          {err && <p className="err w-full">{err}</p>}
        </form>
      </li>
    );
  const editButton = (
    <button
      type="button"
      className="iconbtn"
      onClick={() => {
        setName(fullName(p));
        setErr('');
        setEdit(true);
      }}
      aria-label={`Edit ${fullName(p)}`}
      title="Edit name"
    >
      ✎
    </button>
  );
  return (
    <li>
      <span className="seed">{n}</span>
      <span className="nm text-lg">{fullName(p)}</span>
      {div.started ? (
        <span className="row gap-2">
          {p.late &&
            (lateJoinOpen(div) && !div.remote ? (
              <>
                <span className="tag warn">Late</span>
                <Btn variant="primary" onClick={() => dispatch({ type: 'LATE_JOIN', divId: div.id, pid: p.id })}>
                  {lateJoinRound(div) === 2 ? 'Arrived: add to round 2 with 1 loss' : 'Arrived: add to round 1'}
                </Btn>
              </>
            ) : (
              <span className="tag bad">DQ (late)</span>
            ))}
          {!div.remote && editButton}
        </span>
      ) : (
        <span className="row gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={p.checkedIn}
            aria-label={`Checked in: ${fullName(p)}`}
            className={cx('switch', p.checkedIn && 'on')}
            onClick={() => dispatch({ type: 'CHECKIN', divId: div.id, pid: p.id, value: !p.checkedIn })}
          >
            {p.checkedIn ? '✓ In' : 'Not in'}
          </button>
          {editButton}
          <button type="button" className="iconbtn bad" onClick={() => setConfirm(true)} aria-label={`Remove ${fullName(p)}`} title="Remove">
            ✕
          </button>
        </span>
      )}
      <Modal
        open={confirm}
        title="Remove player?"
        onClose={() => setConfirm(false)}
        actions={
          <>
            <Btn onClick={() => setConfirm(false)}>Cancel</Btn>
            <Btn variant="danger" onClick={() => dispatch({ type: 'REMOVE_PLAYER', divId: div.id, pid: p.id })}>
              Remove {fullName(p)}
            </Btn>
          </>
        }
      >
        Remove <b>{fullName(p)}</b> from {div.name}?
      </Modal>
    </li>
  );
}

export function DivisionSettings({ div, dispatch }) {
  const [name, setName] = useState(div.name);
  const [del, setDel] = useState(false);
  useEffect(() => setName(div.name), [div.name]);
  return (
    <details className="panel mt-6 no-print">
      <summary className="display min-h-12 cursor-pointer py-2 text-2xl">Division settings</summary>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          dispatch({ type: 'RENAME_DIVISION', divId: div.id, name });
        }}
      >
        <input className="field flex-1" value={name} onChange={(e) => setName(e.target.value)} aria-label="Division name" />
        <Btn type="submit">Rename</Btn>
        <Btn variant="danger" onClick={() => setDel(true)}>
          Delete division
        </Btn>
      </form>
      <label className="row">
        Offer "Mark as no-show" after
        <input type="number" min="1" className="field w-24" value={div.noShowMinutes ?? 10} onChange={(e) => dispatch({ type: 'SET_NOSHOW_MIN', divId: div.id, minutes: e.target.value })} />
        minutes of waiting
      </label>
      <Modal
        open={del}
        title={`Delete ${div.name}?`}
        onClose={() => setDel(false)}
        actions={
          <>
            <Btn onClick={() => setDel(false)}>Cancel</Btn>
            <Btn variant="danger" onClick={() => dispatch({ type: 'DELETE_DIVISION', divId: div.id })}>
              Delete
            </Btn>
          </>
        }
      >
        This removes its roster, rounds and all results. You can still get it back from Data → Restore previous state.
      </Modal>
    </details>
  );
}

export default function Roster({ div, dispatch }) {
  const [box, setBox] = useState('');
  const [boxMsg, setBoxMsg] = useState('');
  const [one, setOne] = useState('');
  const [oneErr, setOneErr] = useState('');
  const [start, setStart] = useState(false);
  const oneRef = useRef(null);
  const checked = div.players.filter((p) => p.checkedIn);
  const notIn = div.players.filter((p) => !p.checkedIn);

  const addNames = () => {
    const seen = new Set();
    const dup = [];
    const ok = [];
    for (const n of parseLines(box)) {
      const k = n.toLowerCase();
      if (seen.has(k) || isDuplicate(div, n)) dup.push(n);
      else {
        seen.add(k);
        ok.push(n);
      }
    }
    if (ok.length) dispatch({ type: 'ADD_PLAYERS', divId: div.id, names: ok, checkedIn: true });
    setBoxMsg(`Added ${ok.length} name${ok.length === 1 ? '' : 's'}.${dup.length ? ` Already on the roster (left in the box): ${dup.join('; ')}` : ''}`);
    setBox(dup.join('\n'));
  };
  const addOne = (e) => {
    e.preventDefault();
    if (!one.trim()) return;
    if (isDuplicate(div, one)) return setOneErr(`"${one.trim()}" is already on the roster.`);
    dispatch({ type: 'ADD_PLAYERS', divId: div.id, names: [one], checkedIn: true });
    setOne('');
    setOneErr('');
    oneRef.current?.focus();
  };

  return (
    <div>
      <Cutoff div={div} dispatch={dispatch} />

      {!div.started && !div.remote && (
        <div className="panel">
          <h2>Add names</h2>
          <textarea
            value={box}
            onChange={(e) => setBox(e.target.value)}
            rows={8}
            aria-label="Names, one full name per line"
            placeholder={'One full name per line, e.g.\nJuan Dela Cruz\nMark Reyes\nAna Santos'}
            className="field text-xl leading-relaxed"
          />
          <p className="muted m-0 text-[15px]">One full name per line. Commas are kept as part of the name.</p>
          <Btn variant="primary" className="big" onClick={addNames} disabled={!box.trim()}>
            Add names
          </Btn>
          {boxMsg && <p className="ok">{boxMsg}</p>}
        </div>
      )}

      <section className="group acc">
        <h3>
          Roster <span>{div.players.length} players{div.started && !lateJoinOpen(div) ? ' · entry closed, names can still be edited' : ''}</span>
        </h3>
        {div.players.length === 0 && <p className="muted m-0">No players yet. Type names in the box above.</p>}
        <ul>
          {div.players.map((p, idx) => (
            <PlayerRow key={p.id} div={div} p={p} n={idx + 1} dispatch={dispatch} />
          ))}
        </ul>
        {div.started && !div.remote && lateJoinOpen(div) && <LateAdd div={div} dispatch={dispatch} />}
        {!div.started && !div.remote && div.players.length > 0 && (
          <form onSubmit={addOne} className="mt-2 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
            <div className="row">
              <input
                ref={oneRef}
                className="field flex-1"
                placeholder="Add player: full name"
                aria-label="Add player, full name"
                enterKeyHint="done"
                value={one}
                onChange={(e) => {
                  setOne(e.target.value);
                  setOneErr('');
                }}
              />
              <Btn type="submit" variant="primary" disabled={!one.trim()}>
                Add
              </Btn>
            </div>
            {oneErr && <p className="err mt-2">{oneErr}</p>}
          </form>
        )}
      </section>

      {!div.started && !div.remote && (
        <div className="panel">
          <p className="m-0">
            {checked.length < 2 ? 'Add at least 2 players to start.' : <>Start shuffles the {checked.length} players randomly and creates round 1.</>}
            {notIn.length > 0 && <span className="err"> {notIn.length} not checked in can still join during round 1 (round 2 with one loss), then DQ (late).</span>}
          </p>
          <Btn variant="primary" className="big" disabled={checked.length < 2} onClick={() => setStart(true)}>
            Start
          </Btn>
        </div>
      )}

      <Modal
        open={start}
        title={`Start ${div.name}?`}
        onClose={() => setStart(false)}
        actions={
          <>
            <Btn onClick={() => setStart(false)}>Cancel</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                setStart(false);
                dispatch({ type: 'START', divId: div.id });
                dispatch({ type: 'SET_VIEW', div: div.id, tab: 'round' });
              }}
            >
              Lock roster & start
            </Btn>
          </>
        }
      >
        <p>
          <b>{checked.length}</b> players are shuffled into round 1. After this, players can't be removed, but names can still be edited.
        </p>
        {notIn.length > 0 && (
          <p className="err mt-2">
            Not checked in (can join during round 1, or round 2 with one loss; DQ after): {notIn.map((p) => fullName(p)).join(', ')}
          </p>
        )}
      </Modal>
      <DivisionSettings div={div} dispatch={dispatch} />
    </div>
  );
}
