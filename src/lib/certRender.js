// Draws a certificate onto a canvas: the Canva background filling the whole A4 page, plus the
// player's text. The same drawing is used for the on-screen preview and for the saved PDF files,
// so what you see is exactly what gets saved.
import { TIERS, FALLBACK_FIELDS, DESIGNS } from './certificates.js';
import { getCertDesign } from './persist.js';

export const PAGE_MM = { w: 297, h: 210 }; // A4 landscape
export const FULL_PX = { w: 3508, h: 2480 }; // 300 dpi

const METALS = {
  gold: { stops: ['#fffbe0', '#ffe066', '#f0b400', '#fff0a0'], glow: 'rgba(255, 200, 40, 0.75)' },
  silver: { stops: ['#ffffff', '#eef1f5', '#b8c0cc', '#ffffff'], glow: 'rgba(230, 238, 255, 0.65)' },
  bronze: { stops: ['#ffe6cf', '#f2a66a', '#c8743a', '#ffd2ac'], glow: 'rgba(240, 140, 60, 0.7)' },
  flame: { stops: ['#ffe0bd', '#ff9a3c', '#f06a1e', '#ffc08a'], glow: 'rgba(255, 120, 40, 0.5)' },
};
const STOP_AT = [0, 0.4, 0.58, 1];

const images = new Map();
function loadImage(src) {
  if (!images.has(src))
    images.set(
      src,
      new Promise((ok, fail) => {
        const img = new Image();
        img.onload = () => ok(img);
        img.onerror = () => {
          images.delete(src);
          fail(new Error(`Design image missing: ${src}`));
        };
        img.src = src;
      })
    );
  return images.get(src);
}

// Designs uploaded on this laptop, as object URLs (null = use the built-in file).
const custom = {};
export async function loadCustomDesigns() {
  for (const key of Object.keys(DESIGNS)) {
    const v = await getCertDesign(key).catch(() => null);
    if (custom[key]) {
      images.delete(custom[key]);
      URL.revokeObjectURL(custom[key]);
    }
    custom[key] = v?.blob ? URL.createObjectURL(v.blob) : null;
  }
}

export async function fontsReady() {
  try {
    await Promise.all(['700 40px "Barlow Condensed"', '600 40px "Barlow Condensed"', '600 40px "Barlow"', 'italic 900 40px "Playfair Display"'].map((f) => document.fonts.load(f)));
  } catch {
    /* falls back to system fonts */
  }
}

// c: {tier, metal, place, name, division, event, date}; scale 1 = 300 dpi.
export async function renderCertificate(c, scale = 1) {
  const W = Math.round(FULL_PX.w * scale);
  const H = Math.round(FULL_PX.h * scale);
  const mm = W / PAGE_MM.w; // pixels per millimetre
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  let img = null;
  const t = TIERS[c.tier];
  for (const src of [custom[t.design], t.file].filter(Boolean)) {
    try {
      img = await loadImage(src);
      break;
    } catch {
      img = null; // an unreadable upload falls back to the built-in design
    }
  }
  if (img) g.drawImage(img, 0, 0, W, H);
  else drawFallback(g, W, H, mm, c);
  const F = img ? TIERS[c.tier].fields : FALLBACK_FIELDS;
  const dark = img && c.tier !== 'regular';

  const text = (key, value, { upper = false, spacing = 0, font = 'Barlow Condensed', weight = 700, italic = false, serif = false, big = false, metal = null, shadow = false } = {}) => {
    const f = F[key];
    if (!f || !value) return;
    const s = upper ? value.toUpperCase() : value;
    let size = (big && f.sizeBig ? f.sizeBig : f.size) * mm;
    const maxW = (f.width / 100) * W;
    const setFont = () => {
      g.font = `${italic ? 'italic ' : ''}${weight} ${size}px "${font}", ${serif ? 'Georgia, serif' : '"Arial Narrow", sans-serif'}`;
      g.letterSpacing = `${spacing * size}px`;
    };
    setFont();
    while (g.measureText(s).width > maxW && size > 4) {
      size *= 0.95;
      setFont();
    }
    const x = ((f.left + f.width / 2) / 100) * W;
    const y = ((big && f.topBig ? f.topBig : f.top) / 100) * H + size * 0.05;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    g.save();
    if (metal) {
      const m = METALS[metal];
      const grad = g.createLinearGradient(0, y, 0, y + size);
      m.stops.forEach((col, i) => grad.addColorStop(STOP_AT[i], col));
      g.shadowColor = m.glow;
      g.shadowBlur = 1.8 * mm;
      g.fillStyle = grad;
      g.fillText(s, x, y);
      g.shadowBlur = 0;
      g.fillText(s, x, y);
    } else {
      if (shadow) {
        g.shadowColor = 'rgba(0, 0, 0, 0.8)';
        g.shadowBlur = 1.2 * mm;
        g.shadowOffsetY = 0.4 * mm;
      }
      g.fillStyle = f.color || '#1a1a1a';
      g.fillText(s, x, y);
    }
    g.restore();
  };

  // "TOP 1–5": italic serif, bigger for the podium, metallic with a glow.
  const serif = { font: 'Playfair Display', weight: 900, italic: true, serif: true };
  if (img && c.metal) text('place', c.place, { ...serif, upper: true, spacing: 0.04, big: c.rank <= 3, metal: c.metal });
  // 6th and below: "TOP 6 · HEAVYWEIGHT" (6th–10th) or "Thank you for competing · Heavyweight",
  // in the same italic serif, in the design's red.
  else if (img && TIERS[c.tier].withDivision) {
    const line = c.division ? `${c.place}  ·  ${c.division}` : c.place;
    text('place', line, { ...serif, upper: c.rank <= 10, spacing: c.rank <= 10 ? 0.04 : 0.01 });
  } else text('place', c.place, { upper: true, spacing: 0.06 });
  text('name', c.name, { spacing: 0.02, shadow: dark });
  text('division', c.division, img ? { upper: true, spacing: 0.08 } : { font: 'Barlow', weight: 600 });
  text('date', c.date, { font: 'Barlow', weight: 600 });
  return canvas;
}

// Plain design when the Canva image is missing.
function drawFallback(g, W, H, mm, c) {
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, W, H);
  const col = c.tier === 'special' ? '#b8860b' : c.tier === 'honor' ? '#6b7280' : '#8a94a6';
  g.strokeStyle = col;
  g.lineWidth = 3 * mm;
  g.strokeRect(10 * mm, 10 * mm, W - 20 * mm, H - 20 * mm);
  g.textAlign = 'center';
  g.textBaseline = 'top';
  g.fillStyle = '#1a1a1a';
  g.font = `600 ${7 * mm}px "Barlow Condensed", sans-serif`;
  g.fillText((c.event || '').toUpperCase(), W / 2, H * 0.16);
  g.fillStyle = c.tier === 'special' ? '#8a6508' : '#1a1a1a';
  g.font = `700 ${11 * mm}px "Barlow Condensed", sans-serif`;
  g.fillText(c.tier === 'regular' ? 'Certificate of Participation' : 'Certificate of Achievement', W / 2, H * 0.23);
}

// One A4 landscape PDF page per certificate, the design filling the whole page.
export async function certificatePdf(canvases) {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  canvases.forEach((cv, i) => {
    if (i) pdf.addPage('a4', 'landscape');
    pdf.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, PAGE_MM.w, PAGE_MM.h);
  });
  return pdf.output('blob');
}

export const safeFileName = (s) => s.replace(/[\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'player';
