import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Btn, cx } from './ui.jsx';
import { nameOf } from '../lib/division.js';
import { rankings } from '../lib/rankings.js';
import { TIERS, FALLBACK_FIELDS, certificateList } from '../lib/certificates.js';

const EVENT_KEY = 'awb-cert-event';

// Is the Canva background for a tier there? (falls back to the built-in design when not)
function useImages() {
  const [ok, setOk] = useState({});
  useEffect(() => {
    for (const [k, t] of Object.entries(TIERS)) {
      const img = new Image();
      img.onload = () => setOk((o) => ({ ...o, [k]: true }));
      img.onerror = () => setOk((o) => ({ ...o, [k]: false }));
      img.src = t.file;
    }
  }, []);
  return ok;
}

const pos = (p) => p && { top: `${p.top}%`, left: `${p.left}%`, width: `${p.width}%`, fontSize: `${p.size}mm`, color: p.color };

function Page({ c, name, division, event, date, image }) {
  const F = image ? TIERS[c.tier].fields : FALLBACK_FIELDS;
  // Long names get smaller so they stay on one line.
  const fit = (f, value) => f && { ...f, size: f.size * Math.min(1, (f.fit || 24) / Math.max(1, value.length)) };
  const text = (key, cls, value) => F[key] && <p className={`cert-text ${cls}`} style={pos(key === 'name' ? fit(F[key], value) : F[key])}>{value}</p>;
  return (
    <section className={cx('cert', `cert-${c.tier}`, image && 'has-img')}>
      {image ? <img className="cert-bg" src={TIERS[c.tier].file} alt="" /> : <div className="cert-frame" />}
      {!image && (
        <>
          <p className="cert-event">{event}</p>
          <p className="cert-title">{c.tier === 'regular' ? 'Certificate of Participation' : 'Certificate of Achievement'}</p>
        </>
      )}
      {text('place', cx('cert-place', image && c.metal && `metal metal-${c.metal}`), c.place)}
      {text('name', 'cert-name', name)}
      {text('division', 'cert-div', division)}
      {text('date', 'cert-date', date)}
    </section>
  );
}

// Button row for the Rankings tab (finished divisions only) + the print preview.
export default function Certificates({ div }) {
  const [which, setWhich] = useState(null);
  const [event, setEvent] = useState(() => {
    try {
      return localStorage.getItem(EVENT_KEY) || 'Arm Wrestling Tournament';
    } catch {
      return 'Arm Wrestling Tournament';
    }
  });
  const images = useImages();
  const { ranked, finished } = rankings(div);
  useEffect(() => {
    document.body.classList.toggle('printing-certs', !!which);
    return () => document.body.classList.remove('printing-certs');
  }, [which]);
  if (!finished || !ranked.length) return null;
  const list = which ? certificateList(ranked, which) : [];
  const date = new Date(div.startedAt || Date.now()).toLocaleDateString([], { year: 'numeric', month: 'long', day: 'numeric' });
  const top = ranked.filter((e) => e.rank <= 5).length;
  const rest = ranked.length - top;
  return (
    <>
      <div className="row no-print mb-3">
        <Btn onClick={() => setWhich('top')}>Certificates 1st–5th ({top})</Btn>
        {rest > 0 && <Btn onClick={() => setWhich('rest')}>Certificates 6th and below ({rest})</Btn>}
      </div>
      {which &&
        createPortal(
          <div className="certs">
            <div className="certs-bar no-print">
              <b>
                {list.length} certificate{list.length === 1 ? '' : 's'} · {which === 'top' ? '1st–5th: print on the paper you laminate' : '6th and below: bond paper'}
              </b>
              <label className="row gap-2">
                <span>Event name</span>
                <input
                  className="field"
                  value={event}
                  onChange={(e) => {
                    setEvent(e.target.value);
                    localStorage.setItem(EVENT_KEY, e.target.value);
                  }}
                />
              </label>
              <span className="row gap-2">
                <Btn variant="primary" onClick={() => window.print()}>
                  Print
                </Btn>
                <Btn onClick={() => setWhich(null)}>Close</Btn>
              </span>
              <span className="muted text-[14px]">In the print window choose A4, margins None, and turn on Background graphics.</span>
            </div>
            <div className="certs-pages">
              {list.map((c) => (
                <Page key={c.pid} c={c} name={nameOf(div, c.pid)} division={div.name} event={event} date={date} image={images[c.tier]} />
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
