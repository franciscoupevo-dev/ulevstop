import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  persistentSingleTabManager,
  type Firestore,
  type FirestoreSettings,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function isBrowserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function selectLocalCache(): FirestoreSettings['localCache'] {
  if (!isBrowser()) {
    return memoryLocalCache();
  }
  try {
    if (typeof window.indexedDB === 'undefined' || !window.indexedDB) {
      return memoryLocalCache();
    }
  } catch {
    return memoryLocalCache();
  }
  try {
    const probeKey = '__ulevo_fs_tab_probe__';
    window.localStorage.setItem(probeKey, '1');
    window.localStorage.removeItem(probeKey);
    return persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    });
  } catch {
    return persistentLocalCache({
      tabManager: persistentSingleTabManager({}),
    });
  }
}

function createFirestore(): Firestore {
  const settings: FirestoreSettings = {
    localCache: selectLocalCache(),
  };
  if (isBrowser()) {
    // Auto-detect streaming vs long-polling so healthy connections avoid forced
    // 25s XHR abort cycles while restrictive proxies/VPNs/iframes still fall back.
    settings.experimentalAutoDetectLongPolling = true;
  }
  try {
    return initializeFirestore(app, settings, firebaseConfig.firestoreDatabaseId);
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestore();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const signInWithGoogle = async () => {
  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
};
export const logOut = () => signOut(auth);

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sessão necessária.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

let connectionTestScheduled = false;
let waitingForVisibility = false;
let onlineRetryTimer: number | null = null;

function waitForInitialLoad(maxWaitMs = 4000): Promise<void> {
  if (!isBrowser() || document.readyState === 'complete') {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('load', onLoad);
      resolve();
    }, maxWaitMs);
    const onLoad = () => {
      window.clearTimeout(timer);
      resolve();
    };
    window.addEventListener('load', onLoad, { once: true });
  });
}

async function testConnection() {
  if (!isBrowserOnline()) {
    connectionTestScheduled = false;
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (!isBrowserOnline()) {
      connectionTestScheduled = false;
      return;
    }
    const code = (error as { code?: string })?.code;
    if (code === 'unavailable') {
      connectionTestScheduled = false;
      return;
    }
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

function scheduleConnectionTest() {
  if (connectionTestScheduled || !isBrowser() || !isBrowserOnline()) return;
  if (document.visibilityState === 'hidden') {
    if (waitingForVisibility) return;
    waitingForVisibility = true;
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      waitingForVisibility = false;
      document.removeEventListener('visibilitychange', onVisible);
      scheduleConnectionTest();
    };
    document.addEventListener('visibilitychange', onVisible);
    return;
  }
  connectionTestScheduled = true;
  void (async () => {
    await Promise.all([waitForInitialLoad(), auth.authStateReady().catch(() => {})]);
    await testConnection();
  })();
}

if (isBrowser()) {
  if (!isBrowserOnline()) {
    void disableNetwork(db).catch(() => {});
  }
  window.addEventListener('online', () => {
    if (onlineRetryTimer !== null) {
      window.clearTimeout(onlineRetryTimer);
    }
    void enableNetwork(db)
      .catch(() => {})
      .finally(() => {
        onlineRetryTimer = window.setTimeout(() => {
          onlineRetryTimer = null;
          scheduleConnectionTest();
        }, 500);
      });
  });
  window.addEventListener('offline', () => {
    if (onlineRetryTimer !== null) {
      window.clearTimeout(onlineRetryTimer);
      onlineRetryTimer = null;
    }
    void disableNetwork(db).catch(() => {});
  });
  void getRedirectResult(auth).catch(() => {});
  scheduleConnectionTest();
}
