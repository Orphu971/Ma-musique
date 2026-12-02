// File de lecture : fonctions pures, sans lecteur audio ni affichage.

export function createQueue(ids, start, { shuffle = false, repeat = 'off', from = null, rng = Math.random } = {}) {
  const list = [...ids];
  const index = start == null
    ? (shuffle && list.length ? Math.floor(rng() * list.length) : 0)
    : start;
  return { ids: list, index, history: [], shuffle, repeat, from, failures: 0 };
}

export function next(s, { auto, rng = Math.random }) {
  if (auto && s.repeat === 'one') return { state: s, action: 'restart' };
  const n = s.ids.length;
  const history = [...s.history, s.index];
  if (s.shuffle && n > 1) {
    let i;
    do i = Math.floor(rng() * n); while (i === s.index);
    return { state: { ...s, index: i, history }, action: 'play' };
  }
  if (s.index + 1 < n) return { state: { ...s, index: s.index + 1, history }, action: 'play' };
  if (s.repeat === 'all' || !auto) return { state: { ...s, index: 0, history }, action: 'play' };
  return { state: s, action: 'stop' };
}

export function prev(s, currentTime) {
  if (currentTime > 4) return { state: s, action: 'restart' };
  if (s.history.length) {
    const history = s.history.slice(0, -1);
    return { state: { ...s, index: s.history.at(-1), history }, action: 'play' };
  }
  return { state: { ...s, index: Math.max(0, s.index - 1) }, action: 'play' };
}

export function removeId(s, id) {
  const at = s.ids.indexOf(id);
  if (at < 0) return { state: s, removedCurrent: false };
  const ids = s.ids.filter((x) => x !== id);
  const removedCurrent = at === s.index;
  const index = at < s.index ? s.index - 1 : s.index;
  return { state: { ...s, ids, index, history: [] }, removedCurrent };
}

export function upcoming(s, n = 4) {
  if (s.shuffle) return [];
  return s.ids.slice(s.index + 1, s.index + 1 + n);
}

export function markFailure(s) {
  const failures = s.failures + 1;
  return { state: { ...s, failures }, giveUp: failures >= s.ids.length };
}

export function markSuccess(s) {
  return { ...s, failures: 0 };
}
