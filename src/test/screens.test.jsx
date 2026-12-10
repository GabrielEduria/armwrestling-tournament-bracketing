import { describe, it, expect } from 'vitest';
import { renderToString } from 'react-dom/server';
import { run, makeDivision, div, playOut } from './helpers.js';
import { TabContent, tabsFor } from '../App.jsx';
import Overview from '../components/Overview.jsx';
import { info } from '../lib/division.js';
import { mergeCloud, toDoc } from '../lib/sync.js';

const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const noop = () => {};

function stages() {
  const out = [];
  let { s, divId } = makeDivision(10);
  out.push(['setup', s, divId]);
  s = run(s, { type: 'START', divId });
  out.push(['round 1', s, divId]);
  for (let k = 0; k < 7; k++) {
    const m = info(div(s, divId)).queue[0];
    s = run(s, { type: 'RECORD', divId, matchId: m.id, winner: m.a });
  }
  out.push(['mid', s, divId]);
  out.push(['finished', playOut(s, divId), divId]);
  // the same division as another laptop sees it (view only)
  const fin = out[3][1];
  const doc = { ...toDoc(div(fin, divId), { id: 'other', name: 'Table 2' }), updatedAt: 1 };
  const viewer = mergeCloud({ ...fin, divisions: [] }, [{ id: divId, data: doc }], 'me');
  out.push(['remote', viewer, divId]);
  return out;
}

describe('every screen draws something (no blank pages)', () => {
  for (const [label, s, divId] of stages()) {
    it(label, () => {
      const d = div(s, divId);
      for (const [t] of tabsFor(info(d).stage)) {
        const out = text(renderToString(<TabContent t={t} div={d} dispatch={noop} onRecorded={noop} />));
        expect(out.length, `${label} / ${t} is blank`).toBeGreaterThan(20);
      }
      const ov = text(renderToString(<Overview state={s} dispatch={noop} viewOnly={false} />));
      expect(ov).toContain(d.name);
    });
  }
});

describe('names can be edited from start to end', () => {
  for (const [label, s, divId] of stages()) {
    it(label, () => {
      const d = div(s, divId);
      const html = renderToString(<TabContent t="roster" div={d} dispatch={noop} onRecorded={noop} />);
      const buttons = html.split('aria-label="Edit ').length - 1;
      expect(buttons).toBe(d.remote ? 0 : d.players.length);
    });
  }
});
