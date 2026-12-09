import { useState } from 'react';
import { Btn, Pill, Modal, Dots, BracketTag, LifeMark, NameTags, lifeClass, cx } from './ui.jsx';
import { StageChip } from './StageChip.jsx';
import { info, nameOf, resultFeed, canChange, statusLabel } from '../lib/division.js';
import { poolLabel, stageLabel } from '../lib/rounds.js';
import { fmtTime } from '../lib/persist.js';
import { FeedTag } from './Overview.jsx';
import { DivisionSettings } from './Roster.jsx';
import { Champion, presenceTags } from './Queue.jsx';
import BracketDiagram from './BracketDiagram.jsx';

// Compact match card for the Rounds tab: tap players to swap them (current round only).
function MatchRow({ div, i, m, round, sel, selPool, onTap }) {
  const tappable = (p) => onTap && !m.kind && !round.onTable[m.id] && p && (!selPool || selPool === m.pool);
  const side = (p) => {
    const losses = i.losses[p] || 0;
    const out = !!div.dq?.[p] || losses >= 2;
    return (
      <button
        type="button"
        disabled={!tappable(p)}
        onClick={() => onTap(p)}
        className={cx('side', lifeClass(losses, out), m.winner === p && 'won', m.loser === p && 'lost')}
        style={{ minHeight: 56, ...(sel === p ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent)' } : {}) }}
      >
        <span className="nline">
          <span className="who" style={{ fontSize: 22 }}>
            {nameOf(div, p)}
          </span>
          <LifeMark losses={losses} out={out} />
        </span>
        {m.winner === p ? <span className="hint">Winner</span> : !m.kind && round === i.round && <NameTags tags={presenceTags(round, m, p, null)} />}
      </button>
    );
  };
  return (
    <div className={cx('match', m.kind && 'done')}>
      <div className="mtop">
        <BracketTag pool={m.pool} />
        {m.rematch && <Pill tone="amber">Rematch</Pill>}
        <Pill tone={m.kind ? 'green' : 'slate'}>{statusLabel(m)}</Pill>
      </div>
      <div className="faceoff">
        {side(m.a)}
        <span className="vs">vs</span>
        {side(m.b)}
      </div>
    </div>
  );
}

export function RoundView({ div, dispatch }) {
  const i = info(div);
  const [sel, setSel] = useState(null);
  const [target, setTarget] = useState(null);
  const [reshuffle, setReshuffle] = useState(false);
  const round = i.round;
  const canSwap = !i.finished;
  const untouched = !i.finished && !round.matches.some((m) => m.kind);
  const tap = (p) => {
    if (!sel) return setSel(p);
    if (sel === p) return setSel(null);
    setTarget(p);
  };
  // Once a player is picked, only players from the same bracket can be tapped.
  const selPool = sel ? (round.matches.find((m) => m.a === sel || m.b === sel) || round.byes.find((b) => b.pid === sel))?.pool : null;
  const past = div.rounds.slice(0, -1).reverse();
  return (
    <div className="rounds-split">
      <BracketDiagram div={div} />
      <div className="rounds-list">
      {i.finished && <Champion div={div} />}
      <div className="roundbar">
        <h2 className="row gap-2">
          Round {round.n} <StageChip round={round} />
        </h2>
        <span className="muted">
          {round.matches.filter((m) => m.kind).length} of {round.matches.length} done
        </span>
      </div>
      {untouched && (
        <div className="panel no-print" style={{ borderColor: 'var(--accent)' }}>
          <p className="m-0 text-lg">
            <b>Check the round {round.n} pairings before calling anyone.</b> Tap a player, then the player to swap with (for example to split up sparring
            partners), or reshuffle the whole round.
          </p>
          <div className="row">
            <Btn onClick={() => setReshuffle(true)}>Reshuffle round {round.n}</Btn>
            <Btn variant="primary" onClick={() => dispatch({ type: 'SET_VIEW', div: div.id, tab: 'next' })}>
              Pairings look good → Up Next
            </Btn>
          </div>
        </div>
      )}
      {canSwap && (
        <p className="muted mb-3 mt-0">
          {sel ? (
            <>
              <b style={{ color: 'var(--accent)' }}>{nameOf(div, sel)}</b> selected: tap the player in the same bracket to swap with.{' '}
              <button type="button" className="link" onClick={() => setSel(null)}>
                Cancel
              </button>
            </>
          ) : (
            'To swap two players in this round, tap one then the other (same bracket, matches not yet played).'
          )}
        </p>
      )}
      <div className="stack">
        {round.matches.map((m) => (
          <MatchRow key={m.id} div={div} i={i} m={m} round={round} sel={sel} selPool={selPool} onTap={canSwap ? tap : null} />
        ))}
      </div>
      {round.byes.length > 0 && (
        <div className="byes mt-3">
          <b>Bye to next round:</b>{' '}
          {round.byes.map((b) => (
            <button
              key={b.pid}
              type="button"
              disabled={!canSwap || (!!selPool && selPool !== b.pool)}
              onClick={() => tap(b.pid)}
              className="btn ghost ml-1 mt-1"
              style={sel === b.pid ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 2px var(--accent)' } : undefined}
            >
              {nameOf(div, b.pid)} <span className="muted">· {poolLabel(b.pool)}</span>
            </button>
          ))}
        </div>
      )}
      {past.length > 0 && <h2 className="section-title">Earlier rounds</h2>}
      {past.map((r) => (
        <details key={r.n} className="panel">
          <summary className="display min-h-12 cursor-pointer py-2 text-xl">
            Round {r.n}{stageLabel(r) !== `Round ${r.n}` ? ` · ${stageLabel(r)}` : ''} · {r.matches.length} matches{r.byes.length ? ` · bye: ${r.byes.map((b) => nameOf(div, b.pid)).join(', ')}` : ''}
          </summary>
          <div className="stack">
            {r.matches.map((m) => (
              <MatchRow key={m.id} div={div} i={i} m={m} round={r} />
            ))}
          </div>
        </details>
      ))}
      </div>
      <Modal
        open={reshuffle}
        title={`Reshuffle round ${round.n}?`}
        onClose={() => setReshuffle(false)}
        actions={
          <>
            <Btn onClick={() => setReshuffle(false)}>Cancel</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                dispatch({ type: 'RESHUFFLE_ROUND', divId: div.id });
                setReshuffle(false);
                setSel(null);
              }}
            >
              Reshuffle
            </Btn>
          </>
        }
      >
        <p>
          Every pairing in round {round.n} is drawn again at random{round.n > 1 ? ' (unbeaten players still meet unbeaten players, one-loss meets one-loss)' : ''}.
          Any swaps you made are replaced. Undo is in Data → Restore previous state.
        </p>
      </Modal>
      <Modal
        open={!!target}
        title="Swap players?"
        onClose={() => setTarget(null)}
        actions={
          <>
            <Btn onClick={() => setTarget(null)}>Cancel</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                dispatch({ type: 'SWAP_ROUND', divId: div.id, a: sel, b: target });
                setTarget(null);
                setSel(null);
              }}
            >
              Swap
            </Btn>
          </>
        }
      >
        {sel && target && (
          <p>
            Swap <b>{nameOf(div, sel)}</b> and <b>{nameOf(div, target)}</b> in round {round.n}?
          </p>
        )}
      </Modal>
    </div>
  );
}

// Standings: Winners (0 losses), Losers (1 loss), Out (2 losses, DQ, late).
export function Standings({ div, dispatch }) {
  const i = info(div);
  const [dq, setDq] = useState(null);
  const [reason, setReason] = useState('DQ');
  const status = (p) => {
    if (!i.round || i.finished) return '';
    const m = i.round.matches.find((x) => x.a === p || x.b === p);
    if (m) {
      const opp = nameOf(div, m.a === p ? m.b : m.a);
      if (!m.kind) return `vs ${opp}`;
      return m.winner === p ? `beat ${opp}` : `lost to ${opp}`;
    }
    if (i.round.byes.some((b) => b.pid === p)) return 'bye';
    return '';
  };
  const byName = (a, b) => nameOf(div, a).localeCompare(nameOf(div, b));
  const alive = (list) =>
    [...list].sort(byName).map((p) => (
      <li key={p} className="flex-nowrap">
        <span className="nm min-w-0">
          {nameOf(div, p)}
          {status(p) && <span className="muted block text-[14px] font-normal">{status(p)}</span>}
        </span>
        <Dots losses={i.losses[p] || 0} />
        {!i.finished && (
          <button type="button" className="link" style={{ color: 'var(--danger)' }} onClick={() => setDq(p)}>
            DQ
          </button>
        )}
      </li>
    ));
  const elimBy = {};
  for (const f of resultFeed(div)) if (f.tag === 'ELIMINATED') elimBy[f.loser] = f;
  return (
    <div>
      {i.finished && <Champion div={div} />}
      <section className="group win">
        <h3>
          Winners bracket <span>{i.W.length} unbeaten</span>
        </h3>
        {i.W.length ? <ul>{alive(i.W)}</ul> : <p className="muted m-0">Nobody.</p>}
      </section>
      <section className="group lose">
        <h3>
          Losers bracket <span>{i.L.length} with one loss</span>
        </h3>
        {i.L.length ? <ul>{alive(i.L)}</ul> : <p className="muted m-0">Nobody.</p>}
      </section>
      <section className="group out">
        <h3>
          Out <span>{i.out.length + i.dqd.length + i.late.length}</span>
        </h3>
        {i.out.length + i.dqd.length + i.late.length === 0 && <p className="muted m-0">Nobody yet.</p>}
        <ul>
          {[...i.out]
            .sort((a, b) => (elimBy[b]?.seq || 0) - (elimBy[a]?.seq || 0))
            .map((p) => (
              <li key={p} className="flex-nowrap">
                <span className="min-w-0 flex-1">
                  <span className="nm block">{nameOf(div, p)}</span>
                  {elimBy[p] && (
                    <span className="muted block text-[14px]">
                      lost to {elimBy[p].winnerName}, {elimBy[p].code}
                    </span>
                  )}
                </span>
                <Dots losses={2} />
              </li>
            ))}
          {i.dqd.map((p) => (
            <li key={p}>
              <span className="nm">{nameOf(div, p)}</span>
              <span className="tag bad">{div.dq[p].reason}</span>
            </li>
          ))}
          {i.late.map((p) => (
            <li key={p}>
              <span className="nm">{nameOf(div, p)}</span>
              <span className="tag bad">DQ (late)</span>
            </li>
          ))}
        </ul>
      </section>
      <Modal
        open={!!dq}
        title={`Remove ${dq ? nameOf(div, dq) : ''}?`}
        onClose={() => setDq(null)}
        actions={
          <>
            <Btn onClick={() => setDq(null)}>Cancel</Btn>
            <Btn
              variant="danger"
              onClick={() => {
                dispatch({ type: 'DQ', divId: div.id, pid: dq, reason });
                setDq(null);
              }}
            >
              Confirm {reason}
            </Btn>
          </>
        }
      >
        <p>The player is out. Their match this round becomes a walkover for the opponent (no loss for the opponent).</p>
        <div className="row mt-3">
          {['DQ', 'Withdrew', 'No-show'].map((r) => (
            <Btn key={r} variant={reason === r ? 'primary' : 'ghost'} onClick={() => setReason(r)}>
              {r}
            </Btn>
          ))}
        </div>
      </Modal>
      <DivisionSettings div={div} dispatch={dispatch} />
    </div>
  );
}

export function Results({ div, dispatch }) {
  const i = info(div);
  const feed = resultFeed(div).reverse();
  const [blocked, setBlocked] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const tryAction = (type, item) => {
    const c = canChange(div, item.id);
    if (!c.ok) return setBlocked(c.why);
    setConfirm({ type, item, rebuild: c.rebuild });
  };
  const oneLine = resultFeed(div)
    .map((f, n) =>
      f.type === 'dq'
        ? `${n + 1}. ${fmtTime(f.at)} ${f.text}`
        : `${n + 1}. ${fmtTime(f.at)} ${f.code} ${f.winnerName} def. ${f.loserName}${f.kind === 'noshow' ? ' (no-show)' : f.kind === 'walkover' ? ' (walkover)' : ''}${f.tag === 'ELIMINATED' ? ' (ELIM)' : ''}`
    )
    .join('\n');
  return (
    <div>
      <div className="roundbar">
        <h2>Results log</h2>
        <span className="muted">{i.played} results</span>
      </div>
      <div className="panel gap-0 py-1">
        {feed.length === 0 && <p className="muted py-3">No results yet.</p>}
        <ul className="log">
          {feed.map((f) => (
            <li key={f.seq}>
              <span className="rd">{f.code}</span>
              <span className="min-w-0 flex-1">
                {f.type === 'dq' ? (
                  <b>{f.text}</b>
                ) : (
                  <>
                    <b>{f.winnerName}</b> <span className="muted">def.</span> {f.loserName}
                    {f.kind === 'noshow' && <span className="muted"> (no-show)</span>}
                  </>
                )}{' '}
                <FeedTag item={f} />
              </span>
              {(f.kind === 'result' || f.kind === 'noshow') && (
                <span className="row gap-1 no-print">
                  <button type="button" className="link" onClick={() => tryAction('CHANGE_RESULT', f)}>
                    Change
                  </button>
                  <button type="button" className="link" onClick={() => tryAction('UNDO_RESULT', f)}>
                    Undo
                  </button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
      <div className="roundbar mt-6">
        <h2>Paper log</h2>
        <span className="row no-print">
          <Btn onClick={() => navigator.clipboard?.writeText(oneLine)}>Copy</Btn>
          <Btn onClick={() => window.print()}>Print</Btn>
        </span>
      </div>
      <pre className="panel m-0 block whitespace-pre-wrap font-mono text-[15px]">{`${div.name}\n${oneLine || '(no results)'}`}</pre>
      <Modal open={!!blocked} title="Can't change this result" onClose={() => setBlocked(null)} actions={<Btn onClick={() => setBlocked(null)}>OK</Btn>}>
        {blocked}
      </Modal>
      <Modal
        open={!!confirm}
        title={confirm?.type === 'UNDO_RESULT' ? 'Undo result?' : 'Change winner?'}
        onClose={() => setConfirm(null)}
        actions={
          <>
            <Btn onClick={() => setConfirm(null)}>Cancel</Btn>
            <Btn
              variant="danger"
              onClick={() => {
                dispatch({ type: confirm.type, divId: div.id, matchId: confirm.item.id });
                setConfirm(null);
              }}
            >
              {confirm?.type === 'UNDO_RESULT' ? 'Undo' : `Make ${confirm?.item.loserName} the winner`}
            </Btn>
          </>
        }
      >
        {confirm && (
          <>
            <p>
              {confirm.item.code}: <b>{confirm.item.winnerName}</b> def. {confirm.item.loserName}
            </p>
            {confirm.rebuild && <p className="mt-2" style={{ color: 'var(--lose)' }}>The next round has not started yet, so it will be paired again from the corrected results.</p>}
          </>
        )}
      </Modal>
    </div>
  );
}

export function ChampionTab({ div }) {
  const i = info(div);
  if (i.finished) return <Champion div={div} />;
  return (
    <div className="panel">
      <p className="m-0 text-lg">
        No champion yet. {i.alive.length} players still in: {i.W.length} unbeaten, {i.L.length} with one loss.
      </p>
      <p className="muted m-0">
        Grand Final: when one unbeaten and one one-loss player remain, they meet. If the one-loss player wins, both have one loss and one more deciding match is played.
      </p>
    </div>
  );
}
