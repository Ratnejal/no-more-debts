import { initializeApp } from 'firebase/app';
import { getAuth, signInWithCustomToken, signOut } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  initializeFirestore,
  onSnapshot,
  orderBy,
  persistentLocalCache,
  persistentMultipleTabManager,
  query,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import type { HouseholdConfig, LedgerEntry, MonthRecord } from '../types';

// Public Firebase Web App client config (all private data is locked behind Firestore Security Rules)
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'AIzaSyCV8fTXcwA6yyexYVs_E49LSppwmo_va1M',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || 'no-more-debts.firebaseapp.com',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || 'no-more-debts',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || 'no-more-debts.firebasestorage.app',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '751747637481',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '1:751747637481:web:f28d02e8da40bae46a5078',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({
    tabManager: persistentMultipleTabManager(),
  }),
});

export const HOUSEHOLD_DOC = doc(db, 'households', 'main');
export const MONTHS_COL = collection(db, 'households', 'main', 'months');
export const ENTRIES_COL = collection(db, 'households', 'main', 'entries');

export async function signInWithBackendToken(customToken: string) {
  return signInWithCustomToken(auth, customToken);
}

export async function signOutFirebase() {
  return signOut(auth);
}

export function subscribeHousehold(
  onData: (data: HouseholdConfig | null) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    HOUSEHOLD_DOC,
    (snap) => {
      onData(snap.exists() ? (snap.data() as HouseholdConfig) : null);
    },
    (err) => onError(err)
  );
}

export function subscribeMonths(
  onData: (months: MonthRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(MONTHS_COL, orderBy('monthKey', 'asc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as MonthRecord));
    },
    (err) => onError(err)
  );
}

export function subscribeEntries(
  onData: (entries: LedgerEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(ENTRIES_COL, orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<LedgerEntry, 'id'>),
        }))
      );
    },
    (err) => onError(err)
  );
}

export async function saveHousehold(data: HouseholdConfig): Promise<void> {
  await setDoc(HOUSEHOLD_DOC, data);
}

export async function saveMonthRecord(month: MonthRecord): Promise<void> {
  await setDoc(doc(MONTHS_COL, month.monthKey), month);
}

export async function addLedgerEntry(entry: Omit<LedgerEntry, 'id'>): Promise<string> {
  const ref = await addDoc(ENTRIES_COL, entry);
  return ref.id;
}

export async function updateLedgerEntry(
  entryId: string,
  fullEntry: Omit<LedgerEntry, 'id'>
): Promise<void> {
  await updateDoc(doc(ENTRIES_COL, entryId), fullEntry);
}

export async function deleteLedgerEntry(entryId: string): Promise<void> {
  await deleteDoc(doc(ENTRIES_COL, entryId));
}
