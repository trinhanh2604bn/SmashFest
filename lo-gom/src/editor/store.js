// Where the editor keeps drafts, versions, play-test sessions and checks. Published as an Artifact, it
// uses the page's shared database (everyone with edit access sees the same drafts); run locally or
// signed out, the same calls go to this browser's storage.
const localKey = 'smashfest.editor.v1';

function readLocal() {
  try { return JSON.parse(localStorage.getItem(localKey)) ?? {}; } catch { return {}; }
}
function writeLocal(data) {
  localStorage.setItem(localKey, JSON.stringify(data));
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(null), ms))]);
}

function createLocalStore() {
  let data = readLocal();
  const watchers = new Set();
  const rows = collection => Object.entries(data[collection] ?? {}).map(([id, value]) => ({ id, ...value }));
  const notify = collection => {
    for (const watcher of watchers) if (watcher.collection === collection) watcher.fn(rows(collection));
  };
  window.addEventListener('storage', event => {
    if (event.storageArea !== localStorage || (event.key !== localKey && event.key !== null)) return;
    const previous = data;
    data = readLocal();
    for (const collection of new Set([...watchers].map(watcher => watcher.collection))) {
      if (JSON.stringify(previous[collection]) !== JSON.stringify(data[collection])) notify(collection);
    }
  });
  const split = path => path.split('/');
  return {
    kind: 'local',
    role: 'owner',
    userId: 'local',
    canEdit: true,
    canWrite: true,
    watch(collection, fn) {
      const watcher = { collection, fn };
      watchers.add(watcher);
      setTimeout(() => fn(rows(collection)), 0);
      return () => watchers.delete(watcher);
    },
    async set(path, value) {
      const [collection, id] = split(path);
      data = readLocal();
      data[collection] = { ...(data[collection] ?? {}), [id]: value };
      writeLocal(data);
      notify(collection);
    },
    async add(collection, value) {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      await this.set(`${collection}/${id}`, value);
      return id;
    },
    async remove(path) {
      const [collection, id] = split(path);
      data = readLocal();
      if (data[collection]) delete data[collection][id];
      writeLocal(data);
      notify(collection);
    },
  };
}

async function createSharedStore() {
  if (!window.claude?.use) return null;
  const db = await withTimeout(window.claude.use('db'), 6000);
  if (!db) return null;
  const user = await withTimeout(window.claude.use('user'), 3000);
  const [isOwner, canEdit, canWrite, userId] = await Promise.all([
    user?.isOwner().catch(() => false) ?? false,
    user?.canEdit().catch(() => false) ?? false,
    user?.can('data.write').catch(() => null) ?? null,
    user?.id?.().catch(() => null) ?? null,
  ]);
  return {
    kind: 'shared',
    role: isOwner ? 'owner' : canEdit ? 'editor' : canWrite === false ? 'player' : 'contributor',
    userId: userId ?? 'someone',
    canEdit: isOwner || canEdit,
    canWrite: canWrite !== false,
    watch(collection, fn) {
      const stop = db.collection(collection).onSnapshot(
        snap => fn(snap.docs.map(doc => ({ id: doc.id, ...doc.data() }))),
        () => fn(null),
      );
      return stop;
    },
    set(path, value) { return db.doc(path).set(value); },
    async add(collection, value) { return (await db.collection(collection).add(value)).id; },
    remove(path) { return db.doc(path).delete(); },
  };
}

// Writes to one document are debounced (600 ms) and run one at a time, the last value winning.
export async function createStore() {
  const base = await createSharedStore().catch(() => null) ?? createLocalStore();
  const pending = new Map();
  function save(path, value, delay = 600) {
    const entry = pending.get(path) ?? { timer: 0, running: null, value: null };
    entry.value = value;
    clearTimeout(entry.timer);
    entry.timer = setTimeout(async function flush() {
      if (entry.running) { await entry.running.catch(() => {}); }
      const next = entry.value;
      if (next === null) return;
      entry.value = null;
      entry.running = (next === undefined ? base.remove(path) : base.set(path, next));
      try { await entry.running; } catch (error) { console.warn('Save failed', path, error); }
      entry.running = null;
      if (entry.value !== null) flush();
      else pending.delete(path);
    }, delay);
    pending.set(path, entry);
  }
  return {
    ...base,
    save,
    // Remove a document after any pending write to it.
    discard(path) { save(path, undefined, 0); },
    hasPending(path) { return pending.has(path); },
  };
}
