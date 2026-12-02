// Stockage local (IndexedDB). Les fichiers audio sont rangés à part des infos des morceaux,
// pour que l'ouverture de l'appli ne lise que les infos, jamais la musique elle-même.

const VERSION = 1;

const req = (r) => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
export const txDone = (tx) => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = (e) => reject((e && e.target && e.target.error) || tx.error);
  tx.onabort = () => reject(tx.error || new DOMException('Transaction annulée', 'AbortError'));
});

export async function openStore(dbName = 'ma-musique', idb = globalThis.indexedDB) {
  const open = idb.open(dbName, VERSION);
  open.onupgradeneeded = () => {
    const db = open.result;
    for (const name of ['tracks', 'audio', 'playlists']) {
      if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
    }
    if (!db.objectStoreNames.contains('settings')) db.createObjectStore('settings', { keyPath: 'key' });
  };
  const db = await req(open);

  const all = async (name) => req(db.transaction(name).objectStore(name).getAll());
  const put = async (name, value) => {
    const tx = db.transaction(name, 'readwrite');
    tx.objectStore(name).put(value);
    await txDone(tx);
  };

  return {
    listTracks: () => all('tracks'),

    async addTrack(meta, audio) {
      const tx = db.transaction(['tracks', 'audio'], 'readwrite');
      tx.objectStore('audio').put({ id: meta.id, blob: audio });
      tx.objectStore('tracks').put(meta);
      await txDone(tx);
    },

    async getAudio(id) {
      const row = await req(db.transaction('audio').objectStore('audio').get(id));
      return row ? row.blob : null;
    },

    async deleteTrack(id) {
      const tx = db.transaction(['tracks', 'audio', 'playlists'], 'readwrite');
      tx.objectStore('tracks').delete(id);
      tx.objectStore('audio').delete(id);
      const pls = tx.objectStore('playlists');
      const changed = [];
      const list = await req(pls.getAll());
      for (const p of list) {
        if (!p.trackIds.includes(id)) continue;
        p.trackIds = p.trackIds.filter((t) => t !== id);
        pls.put(p);
        changed.push(p);
      }
      await txDone(tx);
      return changed;
    },

    listPlaylists: () => all('playlists'),
    savePlaylist: (p) => put('playlists', p),
    async deletePlaylist(id) {
      const tx = db.transaction('playlists', 'readwrite');
      tx.objectStore('playlists').delete(id);
      await txDone(tx);
    },

    async getSetting(key, fallback) {
      const row = await req(db.transaction('settings').objectStore('settings').get(key));
      return row ? row.value : fallback;
    },
    setSetting: (key, value) => put('settings', { key, value }),
  };
}
