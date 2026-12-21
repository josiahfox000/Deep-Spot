// Firebase Realtime Database transport. Room layout:
//   rooms/{code}/host            uid of the TV page that owns the room
//   rooms/{code}/public          {json} public game snapshot (host writes)
//   rooms/{code}/private/{uid}   {json} one player's private view (host writes)
//   rooms/{code}/intents/{push}  {pid, json} player actions (host reads + deletes)
//   rooms/{code}/presence/{uid}  true while connected (onDisconnect removes)
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import {
  getDatabase, ref, set, get, push, remove, onValue, onChildAdded, onChildRemoved,
  onDisconnect, serverTimestamp,
} from 'firebase/database';

let ctx;
async function init(config) {
  if (ctx) return ctx;
  const app = initializeApp(config);
  const auth = getAuth(app);
  const db = getDatabase(app);
  const user = await new Promise((resolve, reject) => {
    const off = onAuthStateChanged(auth, (u) => { if (u) { off(); resolve(u); } });
    signInAnonymously(auth).catch(reject);
  });
  let offset = 0;
  onValue(ref(db, '.info/serverTimeOffset'), (snap) => { offset = snap.val() || 0; });
  ctx = { db, uid: user.uid, now: () => Date.now() + offset };
  return ctx;
}

export async function openHost(code, config) {
  const { db, uid, now } = await init(config);
  const room = `rooms/${code}`;
  const hostSnap = await get(ref(db, `${room}/host`));
  if (hostSnap.exists() && hostSnap.val() !== uid) throw new Error('room_taken');
  await set(ref(db, `${room}/host`), uid);
  await set(ref(db, `${room}/created`), serverTimestamp());
  let onIntent = () => {}; let onPresence = () => {};
  const lastPrivate = {};
  let lastPublic = '';
  onChildAdded(ref(db, `${room}/intents`), (snap) => {
    const v = snap.val();
    remove(snap.ref);
    try { onIntent(v.pid, JSON.parse(v.json)); } catch { /* ignore bad intent */ }
  });
  onChildAdded(ref(db, `${room}/presence`), (snap) => onPresence(snap.key, true));
  onChildRemoved(ref(db, `${room}/presence`), (snap) => onPresence(snap.key, false));
  return {
    now,
    publish(data) {
      const json = JSON.stringify(data);
      if (json === lastPublic) return;
      lastPublic = json;
      set(ref(db, `${room}/public`), { json });
    },
    sendPrivate(pid, data) {
      const json = JSON.stringify(data);
      if (lastPrivate[pid] === json) return;
      lastPrivate[pid] = json;
      set(ref(db, `${room}/private/${pid}`), { json });
    },
    onIntent(cb) { onIntent = cb; },
    onPresence(cb) { onPresence = cb; },
  };
}

export async function roomExists(code, config) {
  const { db } = await init(config);
  return (await get(ref(db, `rooms/${code}/host`))).exists();
}

export async function openPlayer(code, config) {
  const { db, uid, now } = await init(config);
  const room = `rooms/${code}`;
  const pres = ref(db, `${room}/presence/${uid}`);
  onValue(ref(db, '.info/connected'), (snap) => {
    if (snap.val() === true) onDisconnect(pres).remove().then(() => set(pres, true));
  });
  return {
    pid: uid,
    now,
    send(intent) { push(ref(db, `${room}/intents`), { pid: uid, json: JSON.stringify(intent) }); },
    onPublic(cb) { onValue(ref(db, `${room}/public`), (s) => s.val() && cb(JSON.parse(s.val().json))); },
    onPrivate(cb) { onValue(ref(db, `${room}/private/${uid}`), (s) => s.val() && cb(JSON.parse(s.val().json))); },
  };
}
