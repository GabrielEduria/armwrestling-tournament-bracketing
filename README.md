# Arm Wrestling Bracket (double elimination)

Mobile-first, offline React + Vite + Tailwind app for double elimination arm wrestling divisions,
paired round by round (Winners bracket = 0 losses, Losers bracket = 1 loss, two losses = out), with a
"Now calling" banner and single-line match cards. Start shuffles round 1 automatically. Any number of
divisions. No backend.

## Run

```
npm install
npm run dev        # local development
npm run build      # production build in dist/ (includes the offline service worker)
npm run preview    # serve dist/ (open once with Wi-Fi; afterwards it opens offline)
npm test           # simulation, draw and crash-safety tests
```

Host `dist/` on any static host (or `npm run preview` on the laptop). The service worker needs
http(s) or localhost; it does not work from `file://`.

## Layout

- `src/lib/rounds.js` – round-by-round pairing (pools, byes, rematch avoidance, Grand Final + decider); round 1 is a random shuffle at Start
- `src/lib/store.js` – the single reducer (results, queue order, Not here, no-show, DQ, swaps, undo); every action is saved before it is shown
- `src/lib/persist.js` – localStorage + IndexedDB, 20-snapshot history, backup files (written silently into a chosen backup folder in Chrome/Edge on a computer; otherwise one download when a division finishes)
- `src/lib/firebase.js` – Firebase settings read from `VITE_FIREBASE_*` environment variables (`.env.local`)
- `src/components/` – screens (`Queue.jsx` is the Up Next screen: banner + match cards)
- `legacy/` – the earlier single-file version

## Several laptops (Firebase sync)

- Each division is run by the laptop that created it. The other laptops see it live, view only.
- Every laptop keeps its own full copy (localStorage + IndexedDB) and keeps scoring without internet;
  changes are sent when the connection is back.
- Organizers sign in once per laptop (Data → Laptops & sync) with the Firebase Email/Password account.
  Signed-out devices (players' phones) can only view.
- If a laptop breaks: open its division on another laptop and press **Take over**.
- Firestore layout: `events/main/divisions/{divisionId}` with `{ json, name, owner, ownerName, updatedAt }`.
- Code: `src/lib/sync.js` (pure merge/upload logic, tested in `src/test/sync.test.js`),
  `src/lib/cloud.js` (Firebase calls), `src/lib/device.js` (this laptop's id and name).
- Without the `VITE_FIREBASE_*` variables the app runs fully local, as before.
