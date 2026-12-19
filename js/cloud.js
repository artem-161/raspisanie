// Синхронизация: общий «дом» в Firestore.
// households/{КОД} — участники и опорные недели; внутри коллекции lessons, events, breaks.
// Вход анонимный, без паролей: доступ даёт код из 12 знаков.
import { FIREBASE_CONFIG } from './firebase-config.js';

export const COLS = ['lessons', 'events', 'breaks'];
export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

const EMU = location.hostname === 'localhost' && localStorage['rasp.emu'] === '1';
let fb, auth, fs, code = null, offs = [];

async function init() {
  if (fs) return;
  const config = EMU ? { apiKey: 'demo', projectId: 'demo-raspisanie' } : FIREBASE_CONFIG;
  if (!config) throw new Error('Облако ещё не подключено');
  fb = await import('../vendor/firebase.js');
  const app = fb.initializeApp(config);
  auth = fb.initializeAuth(app, { persistence: [fb.indexedDBLocalPersistence, fb.browserLocalPersistence] });
  fs = fb.initializeFirestore(app, {
    localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }),
    ignoreUndefinedProperties: true,
  });
  if (EMU) {
    fb.connectAuthEmulator(auth, 'http://localhost:9099', { disableWarnings: true });
    fb.connectFirestoreEmulator(fs, 'localhost', 8181);
  }
}

const user = () => new Promise((resolve, reject) => {
  const off = fb.onAuthStateChanged(auth, (u) => {
    off();
    if (u) resolve(u); else fb.signInAnonymously(auth).then((c) => resolve(c.user), reject);
  });
});

/** Войти в общий дом по коду. Возвращает очищенный код. */
export async function join(raw) {
  const c = cleanCode(raw);
  if (c.length !== 12) throw new Error('В коде должно быть 12 букв и цифр');
  await init();
  const u = await user();
  const ref = fb.doc(fs, 'households', c);
  const snap = await fb.getDoc(ref);
  if (!snap.exists()) throw new Error('Такого кода нет. Проверьте буквы и цифры');
  if (!snap.data().members.includes(u.uid)) await fb.updateDoc(ref, { members: fb.arrayUnion(u.uid) });
  return c;
}

/** Подписка: onData(часть данных) при любом изменении с любого телефона. */
export async function connect(c, onData, onStatus) {
  await init();
  await user();
  code = c;
  offs.forEach((f) => f());
  const fail = (e) => { console.error(e); onStatus(e.code === 'permission-denied' ? 'denied' : 'offline'); };
  offs = [
    fb.onSnapshot(fb.doc(fs, 'households', c), { includeMetadataChanges: true }, (s) => {
      onStatus(s.metadata.fromCache ? 'offline' : 'online');
      if (s.exists()) onData({ anchors: s.data().anchors || [] });
    }, fail),
    ...COLS.map((col) => {
      let seen = false;
      return fb.onSnapshot(fb.collection(fs, 'households', c, col), (s) => {
        // пустой кэш при первом запуске без сети — ещё не повод стирать сохранённое
        if (!seen && s.empty && s.metadata.fromCache) return;
        seen = true;
        onData({ [col]: s.docs.map((d) => ({ ...d.data(), id: d.id })) });
      }, fail);
    }),
  ];
}

// Запись не ждёт сети: Firestore сразу показывает изменение и отправит его, когда появится связь.
const ready = () => { if (!code) throw new Error('Нет связи с облаком, попробуйте через пару секунд'); };
export const put = (col, item, onError) => { ready(); fb.setDoc(fb.doc(fs, 'households', code, col, item.id), item).catch(onError); };
export const remove = (col, id, onError) => { ready(); fb.deleteDoc(fb.doc(fs, 'households', code, col, id)).catch(onError); };
export const setAnchors = (anchors, onError) => { ready(); fb.updateDoc(fb.doc(fs, 'households', code), { anchors }).catch(onError); };
export function leave() { offs.forEach((f) => f()); offs = []; code = null; }
