// Lecture du titre, de l'artiste et de la pochette d'un fichier audio (MP3/ID3v2, FLAC, M4A).
// Ne lève jamais d'erreur : en cas de doute, on retombe sur le nom du fichier.

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|opus|flac|wav)$/i;
const MAX_TAG = 16 * 1024 * 1024;

export function isAudioFile(file) {
  return (file.type || '').startsWith('audio/') || AUDIO_EXT.test(file.name || '');
}

export function fromName(fileName) {
  const base = String(fileName || '')
    .replace(/\.[^.]+$/, '')
    .replace(/_/g, ' ')
    .replace(/^\d{1,3}[\s.\-]+/, '')
    .trim();
  const parts = base.split(/\s+-\s+/);
  if (parts.length > 1) return { artist: parts[0], title: parts.slice(1).join(' - ') };
  return { title: base, artist: '' };
}

const bytes = async (blob, start, end) => new Uint8Array(await blob.slice(start, end).arrayBuffer());
const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));
const u32 = (b, i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
const syncsafe = (b, i) => (b[i] << 21) | (b[i + 1] << 14) | (b[i + 2] << 7) | b[i + 3];
const imageType = (data, declared) =>
  /^image\//.test(declared || '') ? declared : data[0] === 0x89 ? 'image/png' : 'image/jpeg';

export async function readTags(file, fileName) {
  const guess = fromName(fileName);
  let found = {};
  try {
    const head = await bytes(file, 0, 12);
    if (ascii(head, 0, 3) === 'ID3') found = await readId3(file);
    else if (ascii(head, 0, 4) === 'fLaC') found = await readFlac(file);
    else if (ascii(head, 4, 4) === 'ftyp') found = await readMp4(file);
  } catch {
    found = {};
  }
  return {
    title: found.title || guess.title || String(fileName || ''),
    artist: found.artist || (found.title ? '' : guess.artist) || '',
    art: found.art || null,
  };
}

/* ---------- ID3v2.3 / 2.4 ---------- */
function decodeText(b, enc) {
  try {
    let label = 'iso-8859-1';
    if (enc === 1) {
      if (b[0] === 0xfe && b[1] === 0xff) { label = 'utf-16be'; b = b.subarray(2); }
      else { label = 'utf-16le'; if (b[0] === 0xff && b[1] === 0xfe) b = b.subarray(2); }
    } else if (enc === 2) label = 'utf-16be';
    else if (enc === 3) label = 'utf-8';
    return new TextDecoder(label).decode(b).replace(/\0+$/, '').replace(/\0/g, ' ').trim();
  } catch {
    return '';
  }
}

function apic(f) {
  const enc = f[0];
  let i = 1, mime = '';
  while (i < f.length && f[i]) mime += String.fromCharCode(f[i++]);
  i++;
  const type = f[i++];
  if (enc === 1 || enc === 2) { while (i + 1 < f.length && !(f[i] === 0 && f[i + 1] === 0)) i += 2; i += 2; }
  else { while (i < f.length && f[i]) i++; i++; }
  const data = f.slice(i);
  if (data.length < 100) return null;
  return { type, blob: new Blob([data], { type: imageType(data, mime) }) };
}

async function readId3(file) {
  const h = await bytes(file, 0, 10);
  const v = h[3];
  if (v < 3 || v > 4) return {};
  const end = Math.min(10 + syncsafe(h, 6), MAX_TAG);
  const b = await bytes(file, 0, end);
  let p = 10;
  if (h[5] & 0x40) p += v === 4 ? syncsafe(b, 10) : u32(b, 10) + 4;
  const out = {};
  while (p + 10 <= b.length) {
    const id = ascii(b, p, 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const size = v === 4 ? syncsafe(b, p + 4) : u32(b, p + 4);
    if (size <= 0 || p + 10 + size > b.length) break;
    const body = b.subarray(p + 10, p + 10 + size);
    if (id === 'TIT2' && !out.title) out.title = decodeText(body.subarray(1), body[0]);
    else if (id === 'TPE1' && !out.artist) out.artist = decodeText(body.subarray(1), body[0]);
    else if (id === 'APIC' && out.artType !== 3) {
      const a = apic(body);
      if (a && (!out.art || a.type === 3)) { out.art = a.blob; out.artType = a.type; }
    }
    p += 10 + size;
  }
  return out;
}

/* ---------- FLAC ---------- */
async function readFlac(file) {
  const out = {};
  let p = 4;
  for (let k = 0; k < 128 && p + 4 <= file.size; k++) {
    const h = await bytes(file, p, p + 4);
    const last = h[0] & 0x80, type = h[0] & 0x7f, len = (h[1] << 16) | (h[2] << 8) | h[3];
    p += 4;
    if (type === 4 || type === 6) {
      const b = await bytes(file, p, p + len);
      const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
      if (type === 4) readVorbis(b, dv, out);
      else if (out.artType !== 3) {
        let i = 0;
        const ptype = dv.getUint32(i); i += 4;
        const ml = dv.getUint32(i); i += 4;
        const mime = new TextDecoder().decode(b.subarray(i, i + ml)); i += ml;
        const dl = dv.getUint32(i); i += 4 + dl + 16;
        const L = dv.getUint32(i); i += 4;
        const data = b.slice(i, i + L);
        if (data.length >= 100 && (!out.art || ptype === 3)) {
          out.art = new Blob([data], { type: imageType(data, mime) });
          out.artType = ptype;
        }
      }
    }
    p += len;
    if (last) break;
  }
  return out;
}

function readVorbis(b, dv, out) {
  const td = new TextDecoder('utf-8');
  let i = 4 + dv.getUint32(0, true);
  const n = dv.getUint32(i, true); i += 4;
  for (let c = 0; c < n && i + 4 <= b.length; c++) {
    const l = dv.getUint32(i, true); i += 4;
    const s = td.decode(b.subarray(i, i + l)); i += l;
    const e = s.indexOf('=');
    if (e < 0) continue;
    const key = s.slice(0, e).toUpperCase(), val = s.slice(e + 1).trim();
    if (key === 'TITLE' && !out.title) out.title = val;
    if (key === 'ARTIST' && !out.artist) out.artist = val;
  }
}

/* ---------- MP4 / M4A ---------- */
async function readMp4(file) {
  // Parcourt les boîtes de premier niveau jusqu'à « moov » (qui peut être en fin de fichier).
  let p = 0;
  for (let k = 0; k < 64 && p + 8 <= file.size; k++) {
    const h = await bytes(file, p, p + 16);
    let size = u32(h, 0), hdr = 8;
    const type = ascii(h, 4, 4);
    if (size === 1) { size = u32(h, 8) * 2 ** 32 + u32(h, 12); hdr = 16; }
    else if (size === 0) size = file.size - p;
    if (size < hdr) break;
    if (type === 'moov') {
      if (size > MAX_TAG * 2) return {};
      const moov = await bytes(file, p, p + size);
      return readIlst(moov, hdr, moov.length);
    }
    p += size;
  }
  return {};
}

function* boxes(b, start, end) {
  let p = start;
  while (p + 8 <= end) {
    const size = u32(b, p);
    if (size < 8 || p + size > end) return;
    yield { type: ascii(b, p + 4, 4), start: p + 8, end: p + size };
    p += size;
  }
}
const child = (b, parent, type, skip = 0) => {
  for (const x of boxes(b, parent.start + skip, parent.end)) if (x.type === type) return x;
  return null;
};

function readIlst(b, start, end) {
  const root = { start, end };
  const udta = child(b, root, 'udta');
  const meta = udta && child(b, udta, 'meta');
  const ilst = meta && child(b, meta, 'ilst', 4);
  if (!ilst) return {};
  const out = {};
  for (const item of boxes(b, ilst.start, ilst.end)) {
    const data = child(b, item, 'data');
    if (!data) continue;
    const kind = u32(b, data.start) & 0xffffff;
    const payload = b.subarray(data.start + 8, data.end);
    if (item.type === '©nam') out.title = new TextDecoder().decode(payload).trim();
    else if (item.type === '©ART') out.artist = new TextDecoder().decode(payload).trim();
    else if (item.type === 'covr' && payload.length >= 100 && !out.art) {
      const mime = kind === 14 ? 'image/png' : kind === 13 ? 'image/jpeg' : imageType(payload);
      out.art = new Blob([payload.slice()], { type: mime });
    }
  }
  return out;
}
