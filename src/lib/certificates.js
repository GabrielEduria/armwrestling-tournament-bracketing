// Printable A4 certificates after a division finishes.
// Three designs: 1st–3rd special, 4th–5th semi-special, 6th and below regular.
// A design is a background image exported from Canva (public/certificates/), with the player's
// text placed on top (positions in % of the page, font size in mm). Drawn by certRender.js.
// Without an image a plain built-in design is used, so saving always works.

// Top 5: APEX Year Ender design (Canva DAHcyT9-kK0), A4 landscape, dark background.
const TOP5 = {
  design: 'top',
  file: 'certificates/special.jpg',
  fields: {
    name: { top: 47.6, left: 20, width: 60, size: 14, color: '#ffffff' },
    place: { top: 59.5, left: 25, width: 50, size: 9.5, topBig: 59.2, sizeBig: 11.5 }, // *Big: 1st–3rd
    division: { top: 73.8, left: 30, width: 40, size: 5.4, color: '#ffffff' },
  },
};

// 6th and below: light design (Canva DAHcyUFk4WM), A4 landscape.
// One line under the name: "TOP 6 · HEAVYWEIGHT" for 6th–10th, "Thank you for competing ·
// Heavyweight" from 11th down ("Thank you for participating") (the division is part of that line on this design).
const REST = {
  design: 'regular',
  file: 'certificates/regular.jpg',
  withDivision: true,
  fields: {
    name: { top: 42.2, left: 15, width: 70, size: 14, color: '#1d2b4a' },
    place: { top: 49.7, left: 20, width: 60, size: 5.4, color: '#b3202c' },
  },
};

export const TIERS = {
  special: { label: '1st–3rd', ...TOP5 },
  honor: { label: '4th–5th', ...TOP5 },
  regular: { label: '6th and below', ...REST },
};

// Text positions for the built-in design (no image).
export const FALLBACK_FIELDS = {
  place: { top: 40, left: 15, width: 70, size: 8, color: '#8a6508' },
  name: { top: 49, left: 10, width: 80, size: 15, color: '#1a1a1a' },
  division: { top: 64, left: 15, width: 70, size: 6, color: '#1a1a1a' },
  date: { top: 80, left: 15, width: 70, size: 4.5, color: '#5b6676' },
};

// The two background designs. The organizer can replace either one with a new Canva export from
// the Certificates screen; it is kept on that laptop, and the built-in file is the fallback.
export const DESIGNS = {
  top: { label: 'Top 5 design (1st–5th)', file: TOP5.file },
  regular: { label: 'Regular design (6th and below)', file: REST.file },
};

// A4 landscape is 297 x 210 (1.414). Canva exports of an A4 design match it closely.
export const isA4Landscape = (w, h) => w > 0 && h > 0 && Math.abs(w / h - 297 / 210) < 0.02;

export const tierOf = (rank) => (rank <= 3 ? 'special' : rank <= 5 ? 'honor' : 'regular');

const ORD = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// Top 1–10 get their place on the certificate; everyone else gets a thank-you line.
export const THANKS = 'Thank you for participating';
export const placeText = (rank) => (rank <= 10 ? `Top ${rank}` : THANKS);
export const ordinal = ORD;
// Colour of the place text: gold, silver, bronze for the podium; 4th–5th keep the design's orange.
export const metalOf = (rank) => ['gold', 'silver', 'bronze'][rank - 1] || (rank <= 5 ? 'flame' : null);

// Certificate batches shown in Rankings: [key, button label, batch description, first, last place].
export const BATCHES = [
  ['top', '1st–5th', '1st–5th (laminated)', 1, 5],
  ['mid', '6th–10th', '6th–10th (bond paper)', 6, 10],
  ['rest', '11th and below', '11th and below (bond paper)', 11, Infinity],
];

// One certificate per ranked player, in place order. which: a BATCHES key, or 'all'.
export function certificateList(ranked, which = 'all') {
  const b = BATCHES.find((x) => x[0] === which);
  return ranked
    .filter((e) => !b || (e.rank >= b[3] && e.rank <= b[4]))
    .map((e) => ({ pid: e.pid, rank: e.rank, tier: tierOf(e.rank), place: placeText(e.rank), metal: metalOf(e.rank) }));
}

export const certificateFiles = () => [...new Set(Object.values(TIERS).map((t) => t.file))];
