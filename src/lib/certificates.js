// Printable A4 certificates after a division finishes.
// Three designs: 1st–3rd special, 4th–5th semi-special, 6th and below regular.
// A design is a background image (exported from Canva) in public/certificates/, with the
// text placed on top at the positions below (percent of the page). Without the image a plain
// built-in design is used, so printing always works.

export const TIERS = {
  special: { label: '1st–3rd', file: '/certificates/special.png' },
  honor: { label: '4th–5th', file: '/certificates/honor.png' },
  regular: { label: '6th and below', file: '/certificates/regular.png' },
};

export const tierOf = (rank) => (rank <= 3 ? 'special' : rank <= 5 ? 'honor' : 'regular');

// Where each text goes (top/left/width in % of the page; size in mm). Adjusted to the Canva designs.
export const LAYOUT = {
  orientation: 'portrait',
  name: { top: 44, left: 10, width: 80, size: 16 },
  place: { top: 36, left: 10, width: 80, size: 9 },
  division: { top: 56, left: 10, width: 80, size: 6 },
  date: { top: 80, left: 10, width: 80, size: 4.5 },
};

const ORD = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const placeText = (rank) => (rank === 1 ? 'Champion' : `${ORD(rank)} Place`);

// One certificate per ranked player, in place order. which: 'top' (1–5), 'rest' (6+), 'all'.
export function certificateList(ranked, which = 'all') {
  return ranked
    .filter((e) => (which === 'top' ? e.rank <= 5 : which === 'rest' ? e.rank > 5 : true))
    .map((e) => ({ pid: e.pid, rank: e.rank, tier: tierOf(e.rank), place: placeText(e.rank) }));
}
