import { useState } from 'react';
import { Btn, Modal, Dots, cx } from './ui.jsx';
import { nameOf } from '../lib/division.js';
import { rankings, rankLabel, rankingsCsv, ordinal } from '../lib/rankings.js';
import Certificates from './Certificates.jsx';

const MEDAL = { 1: ['gold', 'Champion'], 2: ['silver', 'Runner-up'], 3: ['bronze', 'Third place'] };

function downloadCsv(div) {
  const csv = rankingsCsv(div, (p) => nameOf(div, p));
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${div.name.replace(/[^\w-]+/g, '_')}_rankings.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function Rankings({ div, dispatch }) {
  const { contention, ranked, dq, finished } = rankings(div);
  const [tie, setTie] = useState(null); // {e, prev}: confirm moving e above prev
  const nm = (p) => nameOf(div, p);

  const podium = ranked.filter((e) => e.rank <= 3);
  const honors = ranked.filter((e) => e.rank === 4 || e.rank === 5);
  const rest = ranked.filter((e) => e.rank > 5);

  // Organizer override: move a player above the one directly above them, if both went out in the same round.
  const above = (e) => {
    const k = ranked.indexOf(e);
    const prev = ranked[k - 1];
    return e.status === 'out' && prev && prev.status === 'out' && prev.round === e.round ? prev : null;
  };
  const moved = (e) => {
    const g = new Set(e.roundGroup || []);
    return (div.tieBreaks || []).some((t) => g.has(t.above) && g.has(t.below));
  };
  const why = (e) => `${e.wins} win${e.wins === 1 ? '' : 's'}${e.by ? ` · out to ${nm(e.by)}` : ''}${e.round ? ` in round ${e.round}` : ''}`;
  const Controls = ({ e }) => {
    const prev = above(e);
    const first = e.status === 'out' && e.roundGroup?.[0] === e.pid;
    return (
      <span className="no-print row shrink-0 gap-1">
        {prev && (
          <button type="button" className="link" onClick={() => setTie({ e, prev })}>
            Move up
          </button>
        )}
        {first && moved(e) && (
          <button type="button" className="link" onClick={() => dispatch({ type: 'CLEAR_TIES', divId: div.id, pids: e.roundGroup })}>
            Reset order
          </button>
        )}
      </span>
    );
  };

  return (
    <div>
      <div className="roundbar">
        <h2>{finished ? 'Final rankings' : 'Rankings so far'}</h2>
        <Btn className="no-print" onClick={() => downloadCsv(div)}>
          Download results
        </Btn>
      </div>
      <p className="muted mt-0">
        {finished ? '' : 'Places fill in as players are eliminated. '}The later you go out, the higher you finish. Players out in the same round are ordered by
        more wins, then losing to a stronger player, then going out later.
      </p>
      <Certificates div={div} />

      {contention.length > 0 && (
        <section className="group acc">
          <h3>
            In contention <span>{contention.length} still in</span>
          </h3>
          <ul>
            {contention.map((e) => (
              <li key={e.pid}>
                <span className="nm text-lg">{nm(e.pid)}</span>
                <Dots losses={e.losses} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {podium.length > 0 && (
        <div className="podium">
          {podium.map((e) => (
            <section key={e.pid} className={cx('medal', MEDAL[e.rank][0])}>
              <div className="place">
                {rankLabel(e)} · {MEDAL[e.rank][1]}
              </div>
              <div className="who">{nm(e.pid)}</div>
              <div className="sub">{e.rank === 1 ? `${e.wins} wins · ${e.losses} loss${e.losses === 1 ? '' : 'es'}` : why(e)}</div>
              <Controls e={e} />
            </section>
          ))}
        </div>
      )}

      {honors.length > 0 && (
        <div className="stack mb-3">
          {honors.map((e) => (
            <section key={e.pid} className="honor">
              <span className="place">{ordinal(e.rank)} place</span>
              <span className="who">
                {nm(e.pid)}
                <span className="muted block text-[14px] font-normal" style={{ fontFamily: 'var(--font-body)' }}>
                  {why(e)}
                </span>
              </span>
              <Controls e={e} />
            </section>
          ))}
        </div>
      )}

      {rest.length > 0 && (
        <section className="group">
          <h3>
            Placings <span>6th and below</span>
          </h3>
          <ul>
            {rest.map((e) => (
              <li key={e.pid} className="flex-nowrap">
                <span className="rd w-auto min-w-[4.5rem] shrink-0">{rankLabel(e)}</span>
                <span className="nm min-w-0">
                  {nm(e.pid)}
                  <span className="muted block text-[14px] font-normal">{why(e)}</span>
                </span>
                <Controls e={e} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {dq.length > 0 && (
        <section className="group out">
          <h3>
            DQ <span>not ranked</span>
          </h3>
          <ul>
            {dq.map((e) => (
              <li key={e.pid}>
                <span className="rd">DQ</span>
                <span className="nm">{nm(e.pid)}</span>
                <span className="tag bad">{e.reason}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {ranked.length === 0 && contention.length === 0 && <div className="panel">No results yet.</div>}

      <Modal
        open={!!tie}
        title="Change the order?"
        onClose={() => setTie(null)}
        actions={
          <>
            <Btn onClick={() => setTie(null)}>Cancel</Btn>
            <Btn
              variant="primary"
              onClick={() => {
                dispatch({ type: 'BREAK_TIE', divId: div.id, pid: tie.e.pid, others: [tie.prev.pid] });
                setTie(null);
              }}
            >
              Move {tie ? nm(tie.e.pid) : ''} up
            </Btn>
          </>
        }
      >
        {tie && (
          <p className="mt-0">
            Put <b>{nm(tie.e.pid)}</b> in {ordinal(tie.prev.rank)} place, above <b>{nm(tie.prev.pid)}</b> (for example after an extra match). "Reset order" puts
            the automatic order back.
          </p>
        )}
      </Modal>
    </div>
  );
}
