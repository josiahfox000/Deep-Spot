// Same-browser transport (BroadcastChannel). Used for development and automated tests.
const HEARTBEAT = 1500;
const TIMEOUT = 5000;

function pidFor(code) {
  const k = 'deepspot-local-pid';
  let id = sessionStorage.getItem(k);
  if (!id) { id = 'L' + Math.random().toString(36).slice(2, 10); sessionStorage.setItem(k, id); }
  return id;
}

export async function openHost(code) {
  const ch = new BroadcastChannel('deepspot-' + code);
  let lastPublic = null;
  const lastPrivate = {};
  const seen = {};
  const online = {};
  let onIntent = () => {}; let onPresence = () => {};
  const mark = (pid, on) => { if (online[pid] !== on) { online[pid] = on; onPresence(pid, on); } };
  ch.onmessage = ({ data: m }) => {
    if (m.kind === 'intent') { seen[m.pid] = Date.now(); mark(m.pid, true); onIntent(m.pid, m.intent); }
    else if (m.kind === 'beat' || m.kind === 'hello') {
      seen[m.pid] = Date.now(); mark(m.pid, true);
      if (m.kind === 'hello') {
        if (lastPublic) ch.postMessage({ kind: 'public', data: lastPublic });
        if (lastPrivate[m.pid]) ch.postMessage({ kind: 'private', pid: m.pid, data: lastPrivate[m.pid] });
      }
    } else if (m.kind === 'bye') mark(m.pid, false);
  };
  setInterval(() => {
    for (const pid of Object.keys(seen)) if (Date.now() - seen[pid] > TIMEOUT) mark(pid, false);
  }, 1000);
  return {
    now: () => Date.now(),
    publish(data) { lastPublic = data; ch.postMessage({ kind: 'public', data }); },
    sendPrivate(pid, data) { lastPrivate[pid] = data; ch.postMessage({ kind: 'private', pid, data }); },
    onIntent(cb) { onIntent = cb; },
    onPresence(cb) { onPresence = cb; },
  };
}

export async function openPlayer(code) {
  const pid = pidFor(code);
  const ch = new BroadcastChannel('deepspot-' + code);
  let onPublic = () => {}; let onPrivate = () => {};
  ch.onmessage = ({ data: m }) => {
    if (m.kind === 'public') onPublic(m.data);
    else if (m.kind === 'private' && m.pid === pid) onPrivate(m.data);
  };
  setInterval(() => ch.postMessage({ kind: 'beat', pid }), HEARTBEAT);
  addEventListener('pagehide', () => ch.postMessage({ kind: 'bye', pid }));
  return {
    pid,
    now: () => Date.now(),
    send(intent) { ch.postMessage({ kind: 'intent', pid, intent }); },
    onPublic(cb) { onPublic = cb; ch.postMessage({ kind: 'hello', pid }); },
    onPrivate(cb) { onPrivate = cb; ch.postMessage({ kind: 'hello', pid }); },
  };
}
