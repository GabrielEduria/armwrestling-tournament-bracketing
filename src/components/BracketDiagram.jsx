import { useEffect, useRef } from 'react';
import { bracketLayout, BOX_W, ROW_H } from '../lib/diagram.js';
import { nameOf } from '../lib/division.js';
import { poolLabel } from '../lib/rounds.js';
import { cx } from './ui.jsx';

const MAX = 18;
const short = (s) => (s.length > MAX ? `${s.slice(0, MAX - 1)}…` : s);
const PAD = 4; // keeps box borders from being cut off at the edges

// Read-only picture of every round so far.
export default function BracketDiagram({ div }) {
  const { nodes, links, titles, columns, width, height } = bracketLayout(div.rounds);
  const scroller = useRef(null);
  // Show the newest round without having to scroll sideways.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [div.id, columns.length]);

  return (
    <section className="diagram" aria-label="Bracket diagram">
      <div className="diagram-scroll" ref={scroller}>
        <svg width={width + PAD * 2} height={height + PAD * 2} viewBox={`${-PAD} ${-PAD} ${width + PAD * 2} ${height + PAD * 2}`} role="img" aria-label={`Bracket diagram of ${div.name}`}>
          {columns.map((c) => (
            <text key={c.n} className="dg-round" x={c.x} y={14}>
              Round {c.n}
            </text>
          ))}
          {titles.map((t) => (
            <text key={t.section} className={cx('dg-title', t.section)} x={t.x} y={t.y}>
              {t.section === 'GF' ? 'Grand Final' : poolLabel(t.section)}
            </text>
          ))}
          {links.map((l) => {
            const x1 = l.from.x + BOX_W;
            const y1 = l.from.y + l.from.h / 2;
            const x2 = l.to.x;
            const y2 = l.to.y + l.to.players.indexOf(l.pid) * ROW_H + ROW_H / 2;
            return <path key={`${l.from.id}-${l.to.id}-${l.pid}`} className="dg-link" d={`M${x1} ${y1}H${x2 - 18}V${y2}H${x2}`} />;
          })}
          {nodes.map((node) => (
            <g key={node.id} transform={`translate(${node.x} ${node.y})`}>
              <rect className={cx('dg-box', node.bye && 'bye')} width={BOX_W} height={node.h} rx={6} />
              {node.players.map((p, i) => (
                <g key={p} transform={`translate(0 ${i * ROW_H})`}>
                  {node.winner === p && <rect className="dg-won" x={1} y={1} width={BOX_W - 2} height={ROW_H - 2} rx={5} />}
                  <text className={cx('dg-name', node.winner === p && 'won', node.loser === p && 'lost')} x={8} y={17}>
                    <title>{nameOf(div, p)}</title>
                    {short(nameOf(div, p))}
                  </text>
                  {node.bye && (
                    <text className="dg-tag" x={BOX_W - 8} y={17} textAnchor="end">
                      bye
                    </text>
                  )}
                </g>
              ))}
              {node.players.length > 1 && <line className="dg-sep" x1={0} x2={BOX_W} y1={ROW_H} y2={ROW_H} />}
            </g>
          ))}
        </svg>
      </div>
    </section>
  );
}
