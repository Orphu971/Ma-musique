// Ce qu'affiche la case d'une playlist : rien, la pochette du morceau joué, ou une mosaïque.

export function coverFor(playlist, tracksById, { mode, playingId, queueFrom }) {
  const tracks = playlist.trackIds.map((id) => tracksById.get(id)).filter(Boolean);
  if (!tracks.length) return { kind: 'empty' };
  if (mode === 'now' && queueFrom === playlist.id && playingId) {
    const track = tracks.find((t) => t.id === playingId);
    if (track) return { kind: 'now', track };
  }
  const seen = new Set();
  const picks = [];
  for (const t of tracks) {
    const key = t.art ? `art:${t.art.size}:${t.art.type}` : `id:${t.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    picks.push(t);
    if (picks.length === 4) break;
  }
  return { kind: 'mosaic', picks };
}
