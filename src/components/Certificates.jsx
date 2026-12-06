import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Btn } from './ui.jsx';
import { nameOf } from '../lib/division.js';
import { rankings } from '../lib/rankings.js';
import { certificateList, BATCHES, TIERS, DESIGNS, isA4Landscape, tierOf } from '../lib/certificates.js';
import { renderCertificate, certificatePdf, fontsReady, safeFileName, loadCustomDesigns } from '../lib/certRender.js';
import { folderSupported, getCertFolder, pickCertFolder, folderPermission, getCertDesign, setCertDesign } from '../lib/persist.js';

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
  const [designs, setDesigns] = useState({}); // key -> {name, at} of an uploaded design
  const [designVer, setDesignVer] = useState(0); // bumped after an upload, to redraw the preview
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
      await Promise.all([fontsReady(), loadCustomDesigns()]);
      const info = {};
      for (const key of Object.keys(DESIGNS)) {
        const v = await getCertDesign(key);
        if (v) info[key] = { name: v.name, at: v.at };
      }
      if (live) setDesigns(info);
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
  }, [which, key, designVer]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!finished || !ranked.length) return null;
  const batch = BATCHES.find((b) => b[0] === which);

  const open = (w) => {
    setWhich(w);
    setDone('');
    setErr('');
  };

  const save = async (change = false) => {
    setErr('');
    setDone('');
    try {
      await Promise.all([fontsReady(), loadCustomDesigns()]);
      if (!folderSupported()) {
        // Browsers without folder access: one PDF with every certificate.
        setBusy('Making the PDF…');
        const canvases = [];
        for (const c of list) canvases.push(await renderCertificate(c));
        const blob = await certificatePdf(canvases);
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${safeFileName(div.name)} certificates ${batch[1]}.pdf`;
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

  // A new export from Canva: checked (must be an A4 landscape image) and kept on this laptop.
  const useDesign = async (dkey, file) => {
    setErr('');
    setDone('');
    if (!file) return;
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((ok, fail) => {
        const im = new Image();
        im.onload = () => ok(im);
        im.onerror = () => fail(new Error('That file is not a picture this browser can open. In Canva, download it as JPG or PNG.'));
        im.src = url;
      });
      URL.revokeObjectURL(url);
      if (!isA4Landscape(img.naturalWidth, img.naturalHeight))
        throw new Error(`That picture is ${img.naturalWidth} x ${img.naturalHeight}, not A4 landscape. In Canva, download the A4 landscape design as JPG or PNG.`);
      await setCertDesign(dkey, { blob: file, name: file.name, at: Date.now() });
      setDone(`New ${DESIGNS[dkey].label.toLowerCase()} in use on this laptop.`);
      setDesignVer((v) => v + 1);
    } catch (e) {
      setErr(`Could not use that design: ${e?.message || e}`);
    }
  };
  const builtIn = async (dkey) => {
    await setCertDesign(dkey, null);
    setDone(`Back to the built-in ${DESIGNS[dkey].label.toLowerCase()}.`);
    setDesignVer((v) => v + 1);
  };
  // The design(s) this batch uses.
  const batchDesigns = batch ? [...new Set(list.map((c) => TIERS[c.tier].design))] : [];
  if (batch && !batchDesigns.length) batchDesigns.push(TIERS[tierOf(batch[3])].design);

  return (
    <>
      <div className="row no-print mb-3">
        {BATCHES.map(([key, label]) => {
          const n = certificateList(ranked, key).length;
          return n > 0 && <Btn key={key} onClick={() => open(key)}>Certificates {label} ({n})</Btn>;
        })}
      </div>
      {which &&
        createPortal(
          <div className="certs">
            <div className="certs-bar">
              <b>
                {list.length} certificate{list.length === 1 ? '' : 's'} · {batch[2]}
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
              {batchDesigns.map((dkey) => (
                <span key={dkey} className="row w-full gap-2 text-[14px]">
                  <b>{DESIGNS[dkey].label}:</b>
                  <span className="muted">
                    {designs[dkey] ? `your Canva export "${designs[dkey].name}" (loaded ${new Date(designs[dkey].at).toLocaleString()})` : 'built-in'}
                  </span>
                  <label className={`btn ghost cursor-pointer ${busy ? 'opacity-50' : ''}`}>
                    Use a new Canva export…
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      className="hidden"
                      disabled={!!busy}
                      aria-label={`New Canva export for the ${DESIGNS[dkey].label}`}
                      onChange={(e) => {
                        useDesign(dkey, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {designs[dkey] && (
                    <Btn onClick={() => builtIn(dkey)} disabled={!!busy}>
                      Back to built-in
                    </Btn>
                  )}
                </span>
              ))}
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
