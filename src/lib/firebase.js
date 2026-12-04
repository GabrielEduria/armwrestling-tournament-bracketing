// Firebase setup. Values come from environment variables (.env.local locally, Vercel env vars in production).
// Nothing is hard-coded here, so the repo never contains the project's keys.
import { initializeApp, getApps } from 'firebase/app';

const env = import.meta.env;

export const firebaseConfig = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

const REQUIRED = Object.keys(firebaseConfig);
export const missingFirebaseVars = REQUIRED.filter((k) => !firebaseConfig[k]);
export const firebaseConfigured = missingFirebaseVars.length === 0;

let app = null;

// Returns the Firebase app, or null when the env vars are missing (the app keeps working offline-only).
export function getFirebaseApp() {
  if (!firebaseConfigured) return null;
  if (!app) app = getApps()[0] || initializeApp(firebaseConfig);
  return app;
}
