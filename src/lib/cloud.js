// Firebase part of multi-laptop sync: organizer sign-in (email + password) and the Firestore
// collection with one document per division. Loaded on demand, only when Firebase is configured.
// Firestore keeps its own offline cache and queues writes while there is no internet.
import { firebaseConfigured, getFirebaseApp } from './firebase.js';
import { divisionsPath, toDoc } from './sync.js';

let started = null; // one connection per page (React StrictMode mounts effects twice)
let handlers = {};

export function startCloud(h) {
  handlers = h;
  if (!firebaseConfigured) return Promise.resolve(null);
  if (!started) started = connect();
  return started;
}

async function connect() {
  const [authMod, fs] = await Promise.all([import('firebase/auth'), import('firebase/firestore')]);
  const app = getFirebaseApp();
  const auth = authMod.getAuth(app);
  let db;
  try {
    db = fs.initializeFirestore(app, { localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }) });
  } catch {
    db = fs.getFirestore(app);
  }
  const col = fs.collection(db, ...divisionsPath());

  authMod.onAuthStateChanged(auth, (u) => handlers.onAuth?.(u ? { uid: u.uid, email: u.email } : null));
  fs.onSnapshot(
    col,
    { includeMetadataChanges: true },
    (snap) =>
      handlers.onDocs?.(
        snap.docs.map((d) => ({ id: d.id, data: d.data() })),
        { complete: !snap.metadata.fromCache, pending: snap.metadata.hasPendingWrites }
      ),
    (err) => handlers.onError?.(err)
  );

  const report = (err) => handlers.onError?.(err);
  return {
    signIn: (email, password) => authMod.signInWithEmailAndPassword(auth, email.trim(), password),
    signOut: () => authMod.signOut(auth),
    put: (div, device) => fs.setDoc(fs.doc(col, div.id), toDoc(div, device)).catch(report),
    del: (id) => fs.deleteDoc(fs.doc(col, id)).catch(report),
  };
}

// Plain-language messages for the errors people will actually see.
export function cloudErrorText(err) {
  const code = err?.code || '';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found' || code === 'auth/invalid-email')
    return 'Wrong email or password.';
  if (code === 'auth/too-many-requests') return 'Too many tries. Wait a few minutes and try again.';
  if (code === 'auth/network-request-failed') return 'No internet. Sign in needs internet once; after that the laptop stays signed in offline.';
  if (code === 'permission-denied')
    return 'Firestore refused the change. Check that this laptop is signed in with the organizer account and that the Firestore rules use its UID.';
  return err?.message || String(err);
}
