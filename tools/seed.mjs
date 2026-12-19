// Создаёт новый «дом» в Firestore и загружает в него расписание. Печатает код доступа.
// node tools/seed.mjs private/seed.mjs [--emu]
import { pathToFileURL } from 'node:url';
import { webcrypto as crypto } from 'node:crypto';
import { FIREBASE_CONFIG } from '../js/firebase-config.js';

const emu = process.argv.includes('--emu');
const data = await import(pathToFileURL(process.argv[2]));
const { apiKey, projectId } = emu ? { apiKey: 'demo', projectId: 'demo-raspisanie' } : FIREBASE_CONFIG;
const AUTH = emu ? 'http://localhost:9099/identitytoolkit.googleapis.com' : 'https://identitytoolkit.googleapis.com';
const STORE = emu ? 'http://localhost:8181' : 'https://firestore.googleapis.com';

const post = async (url, body, token) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) });
  const j = await r.json();
  if (!r.ok) throw new Error(JSON.stringify(j.error || j));
  return j;
};
const val = (v) => (v === null ? { nullValue: null } : typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v }
  : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(val) } } : { mapValue: { fields: fields(v) } });
const fields = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, val(v)]));

const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const code = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => ABC[b % 32]).join('');
const { idToken, localId } = await post(`${AUTH}/v1/accounts:signUp?key=${apiKey}`, { returnSecureToken: true });
const root = `projects/${projectId}/databases/(default)/documents`;
const write = (path, o) => ({ update: { name: `${root}/households/${path}`, fields: fields(o) } });
const commit = (writes) => post(`${STORE}/v1/${root}:commit`, { writes }, idToken);

await commit([write(code, { members: [localId], createdAt: Date.now(), anchors: data.anchors })]);
const docs = ['lessons', 'events', 'breaks'].flatMap((col) => data[col].map((x) => { const id = crypto.randomUUID().slice(0, 13); return write(`${code}/${col}/${id}`, { ...x, id }); }));
await commit(docs);
console.log(`Загружено записей: ${docs.length}. Код: ${code.match(/.{4}/g).join('-')}`);
