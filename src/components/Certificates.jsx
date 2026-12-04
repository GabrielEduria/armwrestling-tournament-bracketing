import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Btn } from './ui.jsx';
import { nameOf } from '../lib/division.js';
import { rankings } from '../lib/rankings.js';
import { certificateList } from '../lib/certificates.js';
import { renderCertificate, certificatePdf, fontsReady, safeFileName } from '../lib/certRender.js';
import { folderSupported, getCertFolder, pickCertFolder, folderPermission } from '../lib/persist.js';

const pad = (n) => String(n).padStart(2, '0');
export const certFileName = (c) => `${pad(c.rank)} ${c.rank <= 10 ? `TOP ${c.rank} - ` : '- '}${safeFileName(c.name)}.pdf`;

// Rankings tab (finished divisions): preview the certificates and save them as PDF files, one per
// player, into a folder on this laptop. Nothing is printed from here: print the files later.
export default function Certificates({ div }) {
  const [which, setWhich] = useState(null);
  const [pages, setPages] = useState([]); // preview image URLs
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState('');
  const [err, setErr] = useState('');
  const { ranked, finished } = rankings(div);

  const list = which
    ? certificateList(ranked, which).map((c) => ({ ...c, name: nameOf(div, c.pid), division: div.name, date: new Date(div.startedAt || Date.now()).toLocaleDateString() }))
    : [];
  const key = list.map((c) => c.pid + c.rank).join();

  // Preview: the exact same drawing as the saved files, at a smaller size.
  useEffect(() => {
    if (!which) return;
    let live = true;
    const urls = [];
    setPages([]);
    (async () => {
      await fontsReady();
      for (const c of list) {
        const cv = await renderCertificate(c, 0.3);
        const url = cv.toDataURL('image/jpeg', 0.85);
        if (!live) return;
        urls.push(url);
        setPages([...urls]);
      }
    })();
    return () => {
      live = false;
    };
  }, [which, key]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!finished || !ranked.length) return null;
  const top = ranked.filter((e) => e.rank <= 5).length;
  const rest = ranked.length - top;

  const open = (w) => {
    setWhich(w);
    setDone('');
    setErr('');
  };

  const save = async (change = false) => {
    setErr('');
    setDone('');
    try {
      await fontsReady();
      if (!folderSupported()) {
        // Browsers without folder access: one PDF with every certificate.
        setBusy('Making the PDF…');
        const canvases = [];
        for (const c of list) canvases.push(await renderCertificate(c));
        const blob = await certificatePdf(canvases);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${safeFileName(div.name)} certificates ${which === 'top' ? 'top 5' : '6th and below'}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        setDone(`Downloaded one PDF with ${list.length} certificates.`);
        return;
      }
      let dir = change ? null : await getCertFolder();
      if (dir && (await folderPermission(dir, true)) !== 'granted') dir = null;
      if (!dir) dir = await pickCertFolder();
      const sub = await dir.getDirectoryHandle(safeFileName(div.name), { create: true });
      let n = 0;
      for (const c of list) {
        setBusy(`Saving ${++n} of ${list.length}: ${c.name}`);
        const blob = await certificatePdf([await renderCertificate(c)]);
        const fh = await sub.getFileHandle(certFileName(c), { create: true });
        const w = await fh.createWritable();
        await w.write(blob);
        await w.close();
      }
      setDone(`Saved ${list.length} certificate${list.length === 1 ? '' : 's'} in the folder "${dir.name}/${sub.name}".`);
    } catch (e) {
      if (e?.name !== 'AbortError') setErr(`Could not save: ${e?.message || e}`);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <div className="row no-print mb-3">
        <Btn onClick={() => open('top')}>Certificates 1st–5th ({top})</Btn>
        {rest > 0 && <Btn onClick={() => open('rest')}>Certificates 6th and below ({rest})</Btn>}
      </div>
      {which &&
        createPortal(
          <div className="certs">
            <div className="certs-bar">
              <b>
                {list.length} certificate{list.length === 1 ? '' : 's'} · {which === 'top' ? '1st–5th (laminated)' : '6th and below (bond paper)'}
              </b>
              <span className="row gap-2">
                <Btn variant="primary" onClick={() => save(false)} disabled={!!busy}>
                  {folderSupported() ? 'Save to folder' : 'Download PDF'}
                </Btn>
                {folderSupported() && (
                  <Btn onClick={() => save(true)} disabled={!!busy}>
                    Save to a different folder
                  </Btn>
                )}
                <Btn onClick={() => setWhich(null)} disabled={!!busy}>
                  Close
                </Btn>
              </span>
              {busy && <span className="muted">{busy}</span>}
              {done && <span className="ok">{done}</span>}
              {err && <span className="err">{err}</span>}
              <span className="muted w-full text-[14px]">
                One A4 landscape PDF per player, named by place and name, in a folder for this division. Print them later at 100% scale (Actual size).
              </span>
            </div>
            <div className="certs-pages">
              {list.map((c, k) =>
                pages[k] ? <img key={c.pid} className="cert-img" src={pages[k]} alt={`Certificate for ${c.name}`} /> : <div key={c.pid} className="cert-img cert-wait" />
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
