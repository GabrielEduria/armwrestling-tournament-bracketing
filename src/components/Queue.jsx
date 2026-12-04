import { useState } from 'react';
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Btn, Pill, Modal, BracketTag, cx } from './ui.jsx';
import { info, nameOf, justPlayedSet, canChange } from '../lib/division.js';
import { poolLabel } from '../lib/rounds.js';
import { useNow } from './Roster.jsx';

const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export function Champion({ div }) {
  const i = info(div);
  return (
    <section className="champ">
      <p className="eyebrow">{div.name} champion</p>
      <h2>{i.champion ? nameOf(div, i.champion) : 'No champion (all DQ)'}</h2>
      <p>
        {i.played} matches over {div.rounds.length} rounds
      </p>
    </section>
  );
}

function Side({ div, pid, i, jp, state, onClick, disabled }) {
  const hint =
    state === 'won'
      ? 'Winner · tap to undo'
      : state === 'lost'
        ? 'Tap to make winner'
        : [i.losses[pid] ? '1 loss' : 'Unbeaten', jp.has(pid) ? 'just played' : null].filter(Boolean).join(' · ');
  return (
    <button type="button" disabled={disabled} onClick={onClick} className={cx('side', state === 'won' && 'won', state === 'lost' && 'lost')}>
      <span className="who">{nameOf(div, pid)}</span>
      <span className="hint">{hint}</span>
    </button>
  );
}

function OpenCard({ div, m, i, jp, now, dispatch, onRecorded, onNoShow, calling }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: m.id });
  const [ask, setAsk] = useState(false);
  const wait = i.round.waiting[m.id];
  const overdue = wait && now - wait.since >= (div.noShowMinutes ?? 10) * 60000;
  const pick = (winner) => {
    dispatch({ type: 'RECORD', divId: div.id, matchId: m.id, winner });
    onRecorded(div.id, m.id);
  };
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, listStyle: 'none', position: 'relative', zIndex: isDragging ? 20 : undefined }} className={cx('match', calling && 'now')}>
      <div className="mtop">
        <button ref={setActivatorNodeRef} {...attributes} {...listeners} type="button" className="handle" aria-label={`Drag to reorder: ${nameOf(div, m.a)} vs ${nameOf(div, m.b)}`}>
          ⠿
        </button>
        <BracketTag pool={m.pool} />
        {calling && <span className="tag live">Now calling</span>}
        {m.rematch && <Pill tone="amber">Rematch</Pill>}
        {wait && (
          <Pill tone="red">
            Waiting for: {wait.pids.map((p) => nameOf(div, p)).join(', ')}, since {clock(wait.since)}
          </Pill>
        )}
      </div>
      <div className="faceoff">
        <Side div={div} pid={m.a} i={i} jp={jp} state="open" onClick={() => pick(m.a)} />
        <span className="vs">vs</span>
        <Side div={div} pid={m.b} i={i} jp={jp} state="open" onClick={() => pick(m.b)} />
      </div>
      <div className="mfoot">
        <span>Tap the winner</span>
        <span className="row gap-1">
          {wait && (
            <button type="button" className="link" onClick={() => dispatch({ type: 'HERE_NOW', divId: div.id, matchId: m.id })}>
              They're here
            </button>
          )}
          <button type="button" className="link" onClick={() => setAsk((v) => !v)} aria-expanded={ask}>
            Not here
          </button>
        </span>
      </div>
      {(ask || overdue) && (
        <div className="row mt-2">
          {ask &&
            [m.a, m.b].map((p) => (
              <Btn
                key={p}
                onClick={() => {
                  setAsk(false);
                  dispatch({ type: 'NOT_HERE', divId: div.id, matchId: m.id, pid: p });
                }}
              >
                {nameOf(div, p)} not here
              </Btn>
            ))}
          {overdue &&
            wait.pids.map((p) => (
              <Btn key={'ns' + p} variant="danger" onClick={() => onNoShow(m, p)}>
                Mark {nameOf(div, p)} as no-show
              </Btn>
            ))}
        </div>
      )}
    </li>
  );
}

function DoneCard({ div, m, i, jp, dispatch, onBlocked }) {
  const changeable = m.kind === 'result' || m.kind === 'noshow';
  const tap = (p) => {
    if (!changeable) return;
    const c = canChange(div, m.id);
    if (!c.ok) return onBlocked(c.why);
    dispatch({ type: p === m.winner ? 'UNDO_RESULT' : 'CHANGE_RESULT', divId: div.id, matchId: m.id });
  };
  const st = (p) => (p === m.winner ? 'won' : 'lost');
  return (
    <li className="match done" style={{ listStyle: 'none' }}>
      <div className="mtop">
        <BracketTag pool={m.pool} />
        {m.kind !== 'result' && <Pill>{m.kind === 'noshow' ? 'No-show' : m.kind === 'walkover' ? 'Walkover' : 'Void'}</Pill>}
      </div>
      <div className="faceoff">
        <Side div={div} pid={m.a} i={i} jp={jp} state={st(m.a)} onClick={() => tap(m.a)} disabled={!changeable} />
        <span className="vs">vs</span>
        <Side div={div} pid={m.b} i={i} jp={jp} state={st(m.b)} onClick={() => tap(m.b)} disabled={!changeable} />
      </div>
    </li>
  );
}

export function UpNext({ div, dispatch, onRecorded }) {
  const i = info(div);
  const jp = justPlayedSet(div);
  const now = useNow(15000);
  const [noShow, setNoShow] = useState(null);
  const [blocked, setBlocked] = useState(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );
  if (i.stage === 'finished') return <Champion div={div} />;
  const ids = i.queue.map((m) => m.id);
  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    dispatch({ type: 'REORDER', divId: div.id, order: arrayMove(ids, ids.indexOf(active.id), ids.indexOf(over.id)) });
  };
  const finished = i.round.matches.filter((m) => m.kind).sort((a, b) => b.seq - a.seq);
  const [calling, next] = i.queue;
  return (
    <div>
      <section className="callout sticky top-2 z-10" aria-live="polite">
        <p className="eyebrow">Now calling{calling ? ` · ${poolLabel(calling.pool)}` : ''}</p>
        <p className="names">
          {calling ? (
            <>
              {nameOf(div, calling.a)} <span>vs</span> {nameOf(div, calling.b)}
            </>
          ) : (
            '—'
          )}
        </p>
        {calling && i.round.waiting[calling.id] && <p className="next">Waiting for {i.round.waiting[calling.id].pids.map((p) => nameOf(div, p)).join(', ')}</p>}
        <p className="next">Next: {next ? `${nameOf(div, next.a)} vs ${nameOf(div, next.b)} (${poolLabel(next.pool)})` : 'last match of this round'}</p>
      </section>

      <div className="roundbar">
        <h2>Round {i.round.n}</h2>
        <span className="muted">
          {finished.length} of {i.round.matches.length} done
        </span>
      </div>
      <p className="muted mb-3 mt-0 no-print">
        Drag the <b>⠿</b> handle to change the calling order.
        {finished.length === 0 && (
          <>
            {' '}
            Need different pairings?{' '}
            <button type="button" className="link px-0" onClick={() => dispatch({ type: 'SET_VIEW', div: div.id, tab: 'round' })}>
              Swap or reshuffle in Rounds
            </button>
          </>
        )}
      </p>
      {i.round.byes.length > 0 && (
        <p className="byes">
          <b>Bye:</b> {i.round.byes.map((b) => nameOf(div, b.pid)).join(', ')} goes straight to the next round.
        </p>
      )}

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="stack m-0 p-0">
            {i.queue.map((m, idx) => (
              <OpenCard key={m.id} div={div} m={m} i={i} jp={jp} now={now} dispatch={dispatch} onRecorded={onRecorded} onNoShow={(mm, p) => setNoShow({ m: mm, p })} calling={idx === 0} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {finished.length > 0 && (
        <ol className="stack m-0 mt-3 p-0">
          {finished.map((m) => (
            <DoneCard key={m.id} div={div} m={m} i={i} jp={jp} dispatch={dispatch} onBlocked={setBlocked} />
          ))}
        </ol>
      )}
      <Modal open={!!blocked} title="Can't change this result" onClose={() => setBlocked(null)} actions={<Btn onClick={() => setBlocked(null)}>OK</Btn>}>
        {blocked}
      </Modal>
      <Modal
        open={!!noShow}
        title="Mark as no-show?"
        onClose={() => setNoShow(null)}
        actions={
          <>
            <Btn onClick={() => setNoShow(null)}>Cancel</Btn>
            <Btn
              variant="danger"
              onClick={() => {
                dispatch({ type: 'NO_SHOW', divId: div.id, matchId: noShow.m.id, pid: noShow.p });
                setNoShow(null);
              }}
            >
              Confirm no-show
            </Btn>
          </>
        }
      >
        {noShow && (
          <p>
            <b>{nameOf(div, noShow.p)}</b> gets a forfeit loss. <b>{nameOf(div, noShow.m.a === noShow.p ? noShow.m.b : noShow.m.a)}</b> wins by walkover.
          </p>
        )}
      </Modal>
    </div>
  );
}
