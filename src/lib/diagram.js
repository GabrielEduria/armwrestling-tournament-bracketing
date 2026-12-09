// Positions for the bracket diagram on the Rounds tab. One column per round, Winners bracket on top,
// Losers bracket below, Grand Final to the right. Rounds are paired one at a time, so only rounds that
// already exist are drawn. A line joins a player's previous match in the same bracket to their next one.

export const BOX_W = 168;
export const ROW_H = 24;
const COL_GAP = 36;
const BOX_GAP = 12;
const HEAD = 26; // room for a section title or the round numbers

const sectionOf = (pool) => (pool === 'GF' || pool === 'GF2' ? 'GF' : pool);

export function bracketLayout(rounds = []) {
  const nodes = [];
  const links = [];
  const titles = [];
  const last = { W: {}, L: {}, GF: {} }; // section -> player -> their latest node
  const colX = (n) => (n - 1) * (BOX_W + COL_GAP);
  let bottom = HEAD;

  for (const section of ['W', 'L', 'GF']) {
    const top = section === 'GF' ? HEAD * 2 : bottom + HEAD;
    let used = false;
    for (const r of rounds) {
      const items = [
        ...r.matches.filter((m) => sectionOf(m.pool) === section).map((m) => ({ id: m.id, players: [m.a, m.b], winner: m.winner, loser: m.loser })),
        ...r.byes.filter((b) => sectionOf(b.pool) === section).map((b) => ({ id: `r${r.n}bye${b.pid}`, players: [b.pid], winner: null, loser: null, bye: true })),
      ];
      if (!items.length) continue;
      used = true;
      const placed = items.map((item, order) => {
        // The Grand Final is fed by both brackets; the others only by their own.
        const from = item.players
          .map((p) => last[section][p] || (section === 'GF' ? last.W[p] || last.L[p] : null))
          .map((node, i) => node && { node, pid: item.players[i] })
          .filter(Boolean);
        const h = item.players.length * ROW_H;
        const want = from.length ? from.reduce((s, f) => s + f.node.y + f.node.h / 2, 0) / from.length - h / 2 : Infinity;
        return { ...item, section, n: r.n, h, from, want, order };
      });
      // Boxes sit level with the matches that feed them; newcomers go underneath.
      placed.sort((a, b) => (a.want === b.want ? a.order - b.order : a.want - b.want));
      let y = top;
      for (const { from, want, order, ...node } of placed) {
        node.x = colX(node.n);
        node.y = Number.isFinite(want) ? Math.max(y, want) : y;
        y = node.y + node.h + BOX_GAP;
        nodes.push(node);
        for (const f of from) links.push({ from: f.node, to: node, pid: f.pid });
        for (const p of node.players) last[section][p] = node;
        bottom = Math.max(bottom, node.y + node.h);
      }
    }
    if (used) {
      const first = nodes.find((x) => x.section === section);
      titles.push({ section, x: first.x, y: top - 8 });
    }
  }

  return {
    nodes,
    links,
    titles,
    columns: rounds.map((r) => ({ n: r.n, x: colX(r.n) })),
    width: Math.max(0, rounds.length * (BOX_W + COL_GAP) - COL_GAP),
    height: bottom,
  };
}
