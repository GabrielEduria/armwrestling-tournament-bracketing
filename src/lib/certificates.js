// Printable A4 certificates after a division finishes.
// Three designs: 1st–3rd special, 4th–5th semi-special, 6th and below regular.
// A design is a background image exported from Canva (public/certificates/), with the player's
// text placed on top (positions in % of the page, font size in mm). Without an image a plain
// built-in design is used, so printing always works.

// APEX Year Ender design (Canva DAHcyT9-kK0), A4 landscape, dark background.
const APEX = {
  file: 'certificates/special.jpg',
  fields: {
    name: { top: 47.6, left: 20, width: 60, size: 14, color: '#ffffff' },
    place: { top: 59.4, left: 25, width: 50, size: 7, color: '#ff8a2a' },
    division: { top: 73.8, left: 30, width: 40, size: 5.4, color: '#ffffff' },
  },
};

// Until separate 4th–5th and 6th+ designs exist, every tier uses the same one.
export const TIERS = {
  special: { label: '1st–3rd', ...APEX },
  honor: { label: '4th–5th', ...APEX },
  regular: { label: '6th and below', ...APEX },
};

// Text positions for the built-in design (no image).
export const FALLBACK_FIELDS = {
  place: { top: 36, left: 10, width: 80, size: 8 },
  name: { top: 45, left: 10, width: 80, size: 15 },
  division: { top: 60, left: 10, width: 80, size: 6 },
  date: { top: 80, left: 10, width: 80, size: 4.5 },
};

export const tierOf = (rank) => (rank <= 3 ? 'special' : rank <= 5 ? 'honor' : 'regular');

const ORD = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
export const placeText = (rank) => (rank === 1 ? '1st Place · Champion' : `${ORD(rank)} Place`);

// One certificate per ranked player, in place order. which: 'top' (1–5), 'rest' (6+), 'all'.
export function certificateList(ranked, which = 'all') {
  return ranked
    .filter((e) => (which === 'top' ? e.rank <= 5 : which === 'rest' ? e.rank > 5 : true))
    .map((e) => ({ pid: e.pid, rank: e.rank, tier: tierOf(e.rank), place: placeText(e.rank) }));
}

export const certificateFiles = () => [...new Set(Object.values(TIERS).map((t) => t.file))];
