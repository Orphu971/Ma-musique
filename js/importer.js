// Import des fichiers choisis sur la tablette : un par un, en s'arrêtant proprement si le stockage est plein.
import { isAudioFile } from './tags.js';

const newId = () =>
  globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);

export async function importFiles(files, { store, readTags, getDuration, existing = [], onProgress }) {
  const list = [...files];
  const known = new Set(existing.map((t) => `${t.fileName}|${t.size}`));
  const result = { added: [], skipped: 0, notAudio: 0, quotaFull: false, notImported: 0, failed: 0 };

  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    onProgress?.(i, list.length);
    if (!isAudioFile(f)) { result.notAudio++; continue; }
    const key = `${f.name}|${f.size}`;
    if (known.has(key)) { result.skipped++; continue; }

    const tags = await readTags(f, f.name);
    let duration = 0;
    try { duration = (await getDuration(f)) || 0; } catch { duration = 0; }
    const meta = {
      id: newId(), fileName: f.name, size: f.size,
      title: tags.title, artist: tags.artist, duration,
      art: tags.art || null, added: Date.now(),
    };
    try {
      await store.addTrack(meta, f);
    } catch (err) {
      if (err && err.name === 'QuotaExceededError') {
        result.quotaFull = true;
        result.notImported = list.slice(i).filter(isAudioFile).length;
        break;
      }
      result.failed++;
      continue;
    }
    known.add(key);
    result.added.push(meta);
  }
  onProgress?.(list.length, list.length);
  return result;
}
