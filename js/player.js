// Lecteur : relie la file de lecture (queue.js) à l'élément <audio> et aux commandes de l'écran de verrouillage.
import { createQueue, next, prev, removeId, upcoming, markFailure, markSuccess } from './queue.js';

export const UNREADABLE = "Aucun morceau de cette playlist n'est lisible sur la tablette";

export function createPlayer(audio, { store, getTrack, getPlaylistName, artUrl, onChange, toast }) {
  let q = null;
  let url = null;
  let shuffle = false;
  let repeat = 'off';
  let token = 0;
  let retry = null;

  const currentId = () => (q ? q.ids[q.index] ?? null : null);

  function setMeta(t) {
    try {
      if (!('mediaSession' in navigator) || !t) return;
      const art = artUrl(t);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title,
        artist: t.artist || '',
        album: (q && q.from && getPlaylistName(q.from)) || 'Ma musique',
        artwork: art ? [{ src: art, sizes: '512x512', type: t.art.type || 'image/jpeg' }] : [],
      });
    } catch { /* navigateur sans Media Session */ }
  }

  function halt() {
    clearTimeout(retry);
    token++;
    audio.pause();
  }

  async function start() {
    clearTimeout(retry);
    const id = currentId();
    if (!id) { halt(); q = null; onChange(); return; }
    const mine = ++token;
    const blob = await store.getAudio(id);
    if (mine !== token) return;
    if (!blob) { failed(); return; }
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(blob);
    audio.src = url;
    setMeta(getTrack(id));
    onChange();
    try {
      await audio.play();
    } catch (e) {
      if (e && e.name === 'NotAllowedError') toast('Touche ▶ pour lancer la lecture');
    }
  }

  function advance(auto) {
    if (!q) return;
    const r = next(q, { auto });
    q = r.state;
    if (r.action === 'restart') { audio.currentTime = 0; audio.play().catch(() => {}); }
    else if (r.action === 'stop') { audio.pause(); audio.currentTime = 0; onChange(); }
    else start();
  }

  function failed() {
    if (!q) return;
    const r = markFailure(q);
    q = r.state;
    if (r.giveUp) { halt(); toast(UNREADABLE); onChange(); return; }
    toast('Format non lu par la tablette, morceau suivant');
    retry = setTimeout(() => advance(true), 800);
  }

  audio.addEventListener('ended', () => advance(true));
  audio.addEventListener('error', () => { if (q && audio.getAttribute('src')) failed(); });
  audio.addEventListener('playing', () => { if (q) q = markSuccess(q); onChange(); });
  audio.addEventListener('pause', onChange);
  audio.addEventListener('timeupdate', () => {
    try {
      const d = audio.duration;
      if (d && isFinite(d) && navigator.mediaSession?.setPositionState) {
        navigator.mediaSession.setPositionState({ duration: d, position: Math.min(audio.currentTime, d), playbackRate: 1 });
      }
    } catch { /* rien */ }
  });

  try {
    const ms = navigator.mediaSession;
    if (ms) {
      ms.setActionHandler('play', () => audio.play());
      ms.setActionHandler('pause', () => audio.pause());
      ms.setActionHandler('previoustrack', () => api.prev());
      ms.setActionHandler('nexttrack', () => api.next());
      ms.setActionHandler('seekto', (d) => { audio.currentTime = d.seekTime; });
    }
  } catch { /* rien */ }

  const api = {
    playList(ids, startAt, { shuffle: sh, from = null } = {}) {
      if (!ids.length) return;
      if (sh !== undefined) shuffle = sh;
      q = createQueue(ids, startAt, { shuffle, repeat, from });
      start();
    },
    toggle() {
      if (!q) return false;
      if (audio.paused) audio.play().catch(() => {});
      else audio.pause();
      return true;
    },
    next: () => advance(false),
    prev() {
      if (!q) return;
      const r = prev(q, audio.currentTime);
      q = r.state;
      if (r.action === 'restart') audio.currentTime = 0;
      else start();
    },
    seek(fraction) {
      if (audio.duration && isFinite(audio.duration)) audio.currentTime = audio.duration * fraction;
    },
    setShuffle(b) { shuffle = b; if (q) q = { ...q, shuffle: b }; onChange(); },
    cycleRepeat() {
      repeat = { off: 'all', all: 'one', one: 'off' }[repeat];
      if (q) q = { ...q, repeat };
      onChange();
      return repeat;
    },
    removeTrack(id) {
      if (!q) return;
      const r = removeId(q, id);
      q = r.state;
      if (!r.removedCurrent) { onChange(); return; }
      if (currentId()) start();
      else { halt(); q = null; onChange(); }
    },
    syncOrder(playlistId, ids) {
      if (!q || q.from !== playlistId) return;
      const cur = currentId();
      if (!ids.includes(cur)) return;
      q = { ...q, ids: [...ids], index: ids.indexOf(cur), history: [] };
      onChange();
    },
    upcoming: (n) => (q ? upcoming(q, n) : []),
    get currentId() { return currentId(); },
    get from() { return q ? q.from : null; },
    get paused() { return audio.paused; },
    get shuffle() { return shuffle; },
    get repeat() { return repeat; },
    get active() { return !!q; },
  };
  return api;
}
