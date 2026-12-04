import { useState } from 'react';
import { Btn, Pill, ProgressBar, cx } from './ui.jsx';
import { info, nameOf, resultFeed } from '../lib/division.js';
import { rankings, rankLabel } from '../lib/rankings.js';
import { fmtTime } from '../lib/persist.js';
import { poolLabel, stageLabel, isGrandFinal } from '../lib/rounds.js';

export const defaultTab = (div) => {
  const st = info(div).stage;
  return st === 'setup' ? 'roster' : st === 'finished' ? 'rankings' : 'next';
};

export const StageBadge = ({ stage }) =>
  stage === 'setup' ? <Pill>Setup</Pill> : stage === 'finished' ? <Pill tone="green">Finished</Pill> : <Pill tone="amber">In progress</Pill>;

export function FeedTag({ item }) {
  if (item.tag === 'ELIMINATED') return <Pill tone="red">Eliminated</Pill>;
  if (item.tag === 'DQ') return <Pill tone="red">DQ</Pill>;
  if (item.tag === 'Decider needed') return <Pill tone="amber">Decider needed</Pill>;
  if (item.tag === 'Walkover') return <Pill>Walkover</Pill>;
  return <Pill tone="amber">Dropped to Losers</Pill>;
}

export function FeedLine({ item, divName, onClick }) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 py-2 text-left">
      {divName && <span className="rd w-auto text-sm uppercase tracking-wide">{divName}</span>}
      {item.type === 'dq' ? (
        <span className="font-semibold">{item.text}</span>
      ) : (
        <span>
          <b>{item.winnerName}</b> <span className="muted">def.</span> {item.loserName}
          {item.kind === 'noshow' && <span className="muted"> (no-show)</span>}
        </span>
      )}
      <FeedTag item={item} />
      <span className="muted ml-auto text-sm">{fmtTime(item.at)}</span>
    </Tag>
  );
}

const MEDAL = ['gold', 'silver', 'bronze'];

function DivisionCard({ div, go }) {
  const i = info(div);
  const feed = div.started ? resultFeed(div).slice(-5).reverse() : [];
  const [now, next] = i.queue || [];
  const top3 = i.stage === 'finished' ? rankings(div).ranked.filter((e) => e.rank <= 3) : [];
  return (
    <section className="panel content-start">
      <button type="button" onClick={() => go(div.id, defaultTab(div))} className="flex min-h-12 items-start justify-between gap-2 text-left">
        <h2 className="text-3xl leading-tight">{div.name}</h2>
        <span className="row shrink-0 gap-1">
          {div.remote && <Pill>{div.ownerName}</Pill>}
          <StageBadge stage={i.stage} />
        </span>
      </button>
      {i.stage === 'setup' ? (
        <p className="muted m-0">
          {div.players.length} registered · {div.players.filter((p) => p.checkedIn).length} checked in
        </p>
      ) : (
        <>
          <div>
            <ProgressBar value={i.progress} />
            <div className="mt-1 flex justify-between text-[15px]">
              <span className="muted">
                {i.played} of {i.stage === 'finished' ? i.played : `~${i.total}`} matches
              </span>
              <span>
                <b style={{ color: 'var(--win)' }}>{i.alive.length} alive</b>, <span className="muted">{i.out.length + i.dqd.length} out</span>
              </span>
            </div>
          </div>
          {i.stage === 'finished' ? (
            <div className="grid gap-2">
              {top3.map((e) => (
                <button key={e.pid} type="button" onClick={() => go(div.id, 'rankings')} className={cx('medal py-2 text-left', MEDAL[e.rank - 1])} style={{ gridColumn: 'auto' }}>
                  <div className="place">{rankLabel(e)}</div>
                  <div className="who" style={{ fontSize: e.rank === 1 ? 34 : 24 }}>
                    {nameOf(div, e.pid)}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <button type="button" onClick={() => go(div.id, 'next')} className={cx('callout m-0 text-left', isGrandFinal(i.round) && 'gf')}>
              <p className="eyebrow">
                Now calling · {stageLabel(i.round)}
                {now && !isGrandFinal(i.round) ? ` · ${poolLabel(now.pool)}` : ''}
              </p>
              <p className="names" style={{ fontSize: 28 }}>
                {now ? (
                  <>
                    {nameOf(div, now.a)} <span>vs</span> {nameOf(div, now.b)}
                  </>
                ) : (
                  'Waiting…'
                )}
              </p>
              {next && (
                <p className="next">
                  Next: {nameOf(div, next.a)} vs {nameOf(div, next.b)}
                </p>
              )}
            </button>
          )}
          {feed.length > 0 && (
            <ul className="log">
              {feed.map((f) => (
                <li key={f.seq} className="py-0">
                  <FeedLine item={f} onClick={() => go(div.id, 'results')} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

export default function Overview({ state, dispatch, viewOnly }) {
  const [name, setName] = useState('');
  const go = (div, tab) => dispatch({ type: 'SET_VIEW', div, tab });
  const filter = state.feedFilter || 'all';
  const all = state.divisions
    .flatMap((d) => (d.started ? resultFeed(d).map((f) => ({ ...f, divName: d.name })) : []))
    .filter((f) => filter === 'all' || f.divId === filter)
    .sort((a, b) => b.at - a.at || b.seq - a.seq)
    .slice(0, 40);
  const add = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    dispatch({ type: 'ADD_DIVISION', name });
    setName('');
  };
  return (
    <div>
      {state.divisions.length === 0 && <div className="panel">No divisions yet. Create one below, for example "Heavyweight", "Women's" or "Left Arm".</div>}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {state.divisions.map((d) => (
          <DivisionCard key={d.id} div={d} go={go} />
        ))}
      </div>
      {!viewOnly && <form onSubmit={add} className="row mt-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="New division name" aria-label="New division name" className="field flex-1" style={{ background: 'var(--surface)' }} />
        <Btn type="submit" variant="primary">
          + Add division
        </Btn>
      </form>}

      <h2 className="section-title">Recent results</h2>
      <div className="chips">
        {[{ id: 'all', name: 'All' }, ...state.divisions].map((d) => (
          <button key={d.id} type="button" onClick={() => dispatch({ type: 'FEED_FILTER', filter: d.id })} className={cx('divchip', filter === d.id && 'on')}>
            {d.name}
          </button>
        ))}
      </div>
      <div className="panel gap-0 py-1">
        {all.length === 0 ? (
          <p className="muted py-3">No results yet.</p>
        ) : (
          <ul className="log">
            {all.map((f) => (
              <li key={f.divId + f.seq} className="py-0">
                <FeedLine item={f} divName={filter === 'all' ? f.divName : null} onClick={() => go(f.divId, f.type === 'dq' ? 'standings' : 'results')} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
