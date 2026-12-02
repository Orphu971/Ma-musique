// Affichage et interactions de « Ma musique ».
import { importFiles } from './importer.js';
import { readTags } from './tags.js';
import { coverFor } from './cover.js';
import { createPlayer } from './player.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const fmt = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
const discStyle = (s) => { const h = hue(s); return `background:conic-gradient(from ${h}deg,hsl(${h} 70% 58%),hsl(${(h + 70) % 360} 55% 45%),hsl(${(h + 140) % 360} 65% 60%),hsl(${h} 70% 58%))`; };

const getDuration = (blob) => new Promise((res) => {
  const a = new Audio(), u = URL.createObjectURL(blob);
  let done = false;
  const fin = (d) => { if (done) return; done = true; URL.revokeObjectURL(u); res(isFinite(d) ? d : 0); };
  a.preload = 'metadata';
  a.onloadedmetadata = () => fin(a.duration);
  a.onerror = () => fin(0);
  setTimeout(() => fin(0), 8000);
  a.src = u;
});

export async function startUI(store) {
  const tracks = new Map((await store.listTracks()).map((t) => [t.id, t]));
  const playlists = new Map((await store.listPlaylists()).map((p) => [p.id, p]));
  let coverMode = await store.getSetting('coverMode', 'now');
  let view = 'home', q = '', usage = '';
  const sel = new Set();
  const audio = $('#audio');

  /* ---------- pochettes ---------- */
  const artUrls = new Map();
  const artUrl = (t) => {
    if (!t || !t.art) return null;
    if (!artUrls.has(t.id)) artUrls.set(t.id, URL.createObjectURL(t.art));
    return artUrls.get(t.id);
  };
  const disc = (t, cls = '') => `<span class="disc ${cls}" style="${discStyle(t ? t.id : 'x')}"></span>`;
  const pic = (t, cls = '') => { const u = artUrl(t); return u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async">` : disc(t, cls); };

  const player = createPlayer(audio, {
    store,
    getTrack: (id) => tracks.get(id),
    getPlaylistName: (id) => playlists.get(id)?.name,
    artUrl,
    onChange: () => renderNow(),
    toast,
  });

  const sortedTracks = () => [...tracks.values()].sort((a, b) => (a.artist + a.title).localeCompare(b.artist + b.title, 'fr'));
  const sortedPlaylists = () => [...playlists.values()].sort((a, b) => a.created - b.created);

  /* ---------- affichage ---------- */
  function render() { renderMain(); renderNow(); }

  function coverHTML(p, mode) {
    const c = coverFor(p, tracks, { mode, playingId: player.currentId, queueFrom: player.from });
    if (c.kind === 'empty') return `<div class="cov m1" style="${discStyle(p.id)};opacity:.85"></div>`;
    if (c.kind === 'now') return `<div class="cov m1 playing"><span class="cell">${pic(c.track, player.paused ? '' : 'spin')}</span></div>`;
    return `<div class="cov m${c.picks.length}">${c.picks.map((t) => `<span class="cell">${pic(t)}</span>`).join('')}</div>`;
  }

  function renderHome(m) {
    const np = playlists.size, nt = tracks.size;
    m.innerHTML = `<div class="head"><h1>Mes playlists<div class="sub">${plural(np, 'playlist', 'playlists')} · ${plural(nt, 'morceau', 'morceaux')} dans la bibliothèque</div></h1><button class="primary" data-imp>Importer des morceaux</button></div>
    <div class="tiles">
      ${sortedPlaylists().map((p) => `<button class="tile" data-go="${esc(p.id)}">${coverHTML(p, coverMode)}<span class="nm">${esc(p.name)}</span><span class="ct">${plural(p.trackIds.length, 'morceau', 'morceaux')}${player.from === p.id && !player.paused ? ' · en lecture' : ''}</span></button>`).join('')}
      <button class="tile add" id="newPl"><span class="cov">+</span><span class="nm">Nouvelle playlist</span><span class="ct">&nbsp;</span></button>
      <button class="tile lib" data-go="lib"><span class="cov">♫</span><span class="nm">Bibliothèque</span><span class="ct">Tous les morceaux · ${nt}</span></button>
    </div>
    <div class="opt"><span>Case de la playlist en cours :</span><button class="${coverMode === 'mix' ? 'on' : ''}" data-cover="mix">Mosaïque</button><button class="${coverMode === 'now' ? 'on' : ''}" data-cover="now">Pochette du morceau joué</button></div>
    <div class="links"><span>${esc(usage)}</span><button id="bExport">Sauvegarder les playlists</button><button id="bImportPl">Restaurer une sauvegarde</button></div>`;
  }

  function rowHTML(t, i, mode) {
    const cur = t.id === player.currentId ? ' cur' : '';
    const lead = mode === 'pl'
      ? `<button class="handle" data-h="${i}" aria-label="Déplacer">≡</button>`
      : `<label class="chk"><input type="checkbox" data-sel="${esc(t.id)}" ${sel.has(t.id) ? 'checked' : ''} aria-label="Sélectionner"></label>`;
    const act = mode === 'pl'
      ? `<button class="icon" data-rm="${i}" aria-label="Retirer de la playlist" title="Retirer">✕</button>`
      : `<button class="icon" data-del="${esc(t.id)}" aria-label="Supprimer de la bibliothèque" title="Supprimer">🗑</button>`;
    return `<div class="row${cur}" data-i="${i}" data-id="${esc(t.id)}">${lead}<div class="main" data-play="${i}"><span class="thumb">${pic(t)}</span><div style="min-width:0"><div class="t">${esc(t.title)}</div><div class="a">${esc(t.artist || 'Artiste inconnu')}</div></div></div><span class="d">${fmt(t.duration)}</span>${act}</div>`;
  }

  const listHTML = (list) => list.map((t, i) => rowHTML(t, i, 'lib')).join('') || '<p class="sub">Aucun résultat.</p>';

  function renderMain() {
    const m = $('#main');
    const wasLib = m._lib;
    m._lib = false;
    if (view === 'home') { m._ids = []; return renderHome(m); }
    const back = `<button class="back" data-go="home">← Mes playlists</button>`;
    if (view === 'lib') {
      if (!tracks.size) {
        m.innerHTML = back + `<div class="empty"><div class="bigdisc"></div><h2>Ta bibliothèque est vide</h2><p>Importe les morceaux qui sont sur ta tablette. L'appli en garde une copie, elle marche ensuite sans internet.</p><div class="tools"><button class="primary" data-imp>Importer des morceaux</button></div></div>`;
        m._ids = [];
        return;
      }
      const needle = q.toLowerCase();
      const list = sortedTracks().filter((t) => !needle || (t.title + ' ' + t.artist).toLowerCase().includes(needle));
      const total = [...tracks.values()].reduce((s, t) => s + (t.duration || 0), 0);
      if (wasLib && document.activeElement?.id === 'q') { m._lib = true; m.querySelector('.list').innerHTML = listHTML(list); m._ids = list.map((t) => t.id); return; }
      m._lib = true;
      m.innerHTML = back + `<div class="head"><h1>Bibliothèque<div class="sub">${plural(tracks.size, 'morceau', 'morceaux')} · ${Math.round(total / 60)} min</div></h1><button class="primary" data-imp>Importer</button></div>
      <div class="tools"><input class="search" id="q" type="search" placeholder="Rechercher un titre ou un artiste" value="${esc(q)}">
      ${sel.size ? `<button class="btn" id="addSel">Ajouter ${sel.size} à une playlist</button><button class="btn" id="clrSel">Désélectionner</button>` : `<button class="btn" id="playAll">▶ Tout lire</button>`}</div>
      <div class="list">${listHTML(list)}</div>`;
      m._ids = list.map((t) => t.id);
      return;
    }
    const p = playlists.get(view);
    if (!p) { view = 'home'; return renderMain(); }
    const ts = p.trackIds.map((id) => tracks.get(id)).filter(Boolean);
    const total = ts.reduce((s, t) => s + (t.duration || 0), 0);
    m.innerHTML = back + `<div class="head"><span class="hcov">${coverHTML(p, 'mix')}</span><h1>${esc(p.name)}<div class="sub">${plural(ts.length, 'morceau', 'morceaux')} · ${Math.round(total / 60)} min</div></h1>
      <button class="primary" id="plPlay" ${ts.length ? '' : 'disabled'}>▶ Lire</button><button class="btn" id="plShuf" ${ts.length ? '' : 'disabled'}>⤨ Aléatoire</button></div>
      <div class="tools"><button class="btn" id="plAdd">+ Ajouter des morceaux</button><button class="btn" id="plRen">Renommer</button><button class="btn danger" id="plDel">Supprimer la playlist</button></div>
      <div class="list" id="plList">${ts.map((t, i) => rowHTML(t, i, 'pl')).join('') || '<p class="sub">Playlist vide. Ajoute des morceaux depuis ta bibliothèque.</p>'}</div>`;
    m._ids = ts.map((t) => t.id);
  }

  function renderSide() {
    const t = tracks.get(player.currentId);
    if (!t) {
      $('#side').innerHTML = `<div class="brand">En cours de lecture</div><div class="art"><span class="disc" style="background:var(--line)"></span></div><div class="np-a">Rien en lecture pour l'instant. Ouvre une playlist et touche ▶ Lire.</div>`;
      return;
    }
    const from = player.from && playlists.get(player.from);
    const next = player.upcoming(4).map((id) => tracks.get(id)).filter(Boolean);
    $('#side').innerHTML = `<div class="brand">En cours de lecture</div>
      <div class="art" role="button" aria-label="Afficher la pochette en grand">${pic(t, player.paused ? '' : 'spin')}</div>
      <div>${from ? `<div class="np-from">${esc(from.name)}</div>` : ''}<div class="np-t">${esc(t.title)}</div><div class="np-a">${esc(t.artist || 'Artiste inconnu')}</div></div>
      ${next.length ? `<div class="up"><h4>À suivre</h4>${next.map((n) => `<div class="it"><span class="thumb">${pic(n)}</span><span><b>${esc(n.title)}</b>${n.artist ? ' · ' + esc(n.artist) : ''}</span></div>`).join('')}</div>` : player.shuffle ? '<div class="up"><h4>Lecture aléatoire</h4></div>' : ''}`;
  }

  function fullHTML(t) {
    return `<div class="big">${pic(t, player.paused ? '' : 'spin')}</div><div class="ft">${esc(t.title)}</div><div class="fa">${esc(t.artist || '')}</div>`;
  }

  function renderNow() {
    const t = tracks.get(player.currentId);
    renderSide();
    if (view === 'home') renderMain();
    if ($('#full').classList.contains('open')) {
      if (t) $('#full').innerHTML = fullHTML(t); else $('#full').classList.remove('open');
    }
    $('#now').innerHTML = t
      ? `<span class="thumb">${pic(t)}</span><div style="min-width:0"><div class="t">${esc(t.title)}</div><div class="a">${esc(t.artist || 'Artiste inconnu')}</div></div>`
      : `<span class="thumb"></span><div class="a">Choisis une playlist</div>`;
    const paused = player.paused;
    $('#bPlay').textContent = paused ? '▶' : '⏸';
    $('#bPlay').setAttribute('aria-label', paused ? 'Lecture' : 'Pause');
    $('#bShuf').classList.toggle('on', player.shuffle);
    $('#bRep').classList.toggle('on', player.repeat !== 'off');
    $('#bRep').classList.toggle('one', player.repeat === 'one');
    document.querySelectorAll('.row').forEach((r) => r.classList.toggle('cur', r.dataset.id === player.currentId));
  }

  /* ---------- barre de lecture ---------- */
  let seeking = false;
  audio.addEventListener('timeupdate', () => {
    if (seeking) return;
    const d = isFinite(audio.duration) ? audio.duration : 0;
    $('#tCur').textContent = fmt(audio.currentTime);
    $('#tDur').textContent = fmt(d);
    $('#seek').value = d ? Math.round((audio.currentTime / d) * 1000) : 0;
  });
  $('#seek').addEventListener('input', (e) => { seeking = true; $('#tCur').textContent = fmt((audio.duration || 0) * e.target.value / 1000); });
  $('#seek').addEventListener('change', (e) => { player.seek(e.target.value / 1000); seeking = false; });
  $('#bPlay').onclick = () => {
    if (player.toggle()) return;
    const p = playlists.get(view);
    if (p && p.trackIds.length) player.playList(p.trackIds, 0, { from: p.id });
    else if (view === 'lib' && $('#main')._ids.length) player.playList($('#main')._ids, 0, {});
    else toast('Ouvre une playlist pour la lancer');
  };
  $('#bNext').onclick = () => player.next();
  $('#bPrev').onclick = () => player.prev();
  $('#bShuf').onclick = () => { player.setShuffle(!player.shuffle); toast(player.shuffle ? 'Aléatoire activé' : 'Aléatoire désactivé'); };
  $('#bRep').onclick = () => { const r = player.cycleRepeat(); toast({ off: 'Répétition désactivée', all: 'Répéter la playlist', one: 'Répéter ce morceau' }[r]); };

  /* ---------- fenêtres ---------- */
  let modalDone = null;
  function modal(html) { $('#box').innerHTML = html; $('#modal').classList.add('open'); $('#box').querySelector('input[type=text],textarea')?.focus(); return new Promise((r) => { modalDone = r; }); }
  function closeModal(v) { $('#modal').classList.remove('open'); const r = modalDone; modalDone = null; if (r) r(v); }
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal') return closeModal(null);
    const b = e.target.closest('[data-close]');
    if (!b) return;
    e.stopPropagation();
    const v = b.dataset.close;
    closeModal(v === 'ok' ? ($('#box input[type=text]')?.value ?? true) : v || null);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { $('#full').classList.remove('open'); if (modalDone) closeModal(null); }
    if (e.key === 'Enter' && modalDone && e.target.matches('.box input[type=text]')) closeModal(e.target.value);
  });
  async function askName(title, val = '') {
    const v = await modal(`<h3>${esc(title)}</h3><input type="text" maxlength="60" value="${esc(val)}" placeholder="Ex. Soirée timba"><div class="acts"><button class="btn" data-close>Annuler</button><button class="primary" data-close="ok">Valider</button></div>`);
    return typeof v === 'string' && v.trim() ? v.trim() : null;
  }
  const confirmBox = (title, text, okLabel) => modal(`<h3>${esc(title)}</h3><p>${esc(text)}</p><div class="acts"><button class="btn" data-close>Annuler</button><button class="primary" data-close="ok">${esc(okLabel)}</button></div>`);

  async function newPlaylist(ids = []) {
    const name = await askName('Nouvelle playlist');
    if (!name) return null;
    const p = { id: uid(), name, trackIds: ids, created: Date.now() };
    playlists.set(p.id, p);
    await store.savePlaylist(p);
    return p;
  }
  async function addToPlaylist(ids) {
    const v = await modal(`<h3>Ajouter ${plural(ids.length, 'morceau', 'morceaux')} à…</h3><div class="scrollbox">${sortedPlaylists().map((p) => `<button class="nav" data-close="pl:${esc(p.id)}"><span class="thumb">${coverHTML(p, 'mix')}</span>${esc(p.name)}</button>`).join('')}</div><div class="acts"><button class="btn" data-close>Annuler</button><button class="primary" data-close="new">+ Nouvelle playlist</button></div>`);
    if (!v) return;
    const p = v === 'new' ? await newPlaylist([]) : playlists.get(v.slice(3));
    if (!p) return;
    const before = p.trackIds.length;
    for (const id of ids) if (!p.trackIds.includes(id)) p.trackIds.push(id);
    await store.savePlaylist(p);
    player.syncOrder(p.id, p.trackIds);
    sel.clear();
    toast(`${plural(p.trackIds.length - before, 'morceau ajouté', 'morceaux ajoutés')} à « ${p.name} »`);
    render();
  }
  async function pickTracks(p) {
    const all = sortedTracks();
    if (!all.length) { toast("Importe d'abord des morceaux"); return; }
    const chosen = new Set();
    const draw = (f) => all.filter((t) => !f || (t.title + ' ' + t.artist).toLowerCase().includes(f))
      .map((t) => `<label class="pick"><input type="checkbox" value="${esc(t.id)}" ${chosen.has(t.id) ? 'checked' : ''}><span><b>${esc(t.title)}</b> · ${esc(t.artist || 'Artiste inconnu')}</span></label>`).join('');
    const pr = modal(`<h3>Ajouter à « ${esc(p.name)} »</h3><input type="search" id="pq" class="search" placeholder="Rechercher"><div class="scrollbox" id="pk">${draw('')}</div><div class="acts"><button class="btn" data-close>Annuler</button><button class="primary" data-close="ok">Ajouter</button></div>`);
    $('#pq').oninput = (e) => { $('#pk').innerHTML = draw(e.target.value.toLowerCase()); };
    $('#pk').onchange = (e) => { if (e.target.checked) chosen.add(e.target.value); else chosen.delete(e.target.value); };
    if (!(await pr)) return;
    let added = 0;
    for (const id of all.map((t) => t.id)) if (chosen.has(id) && !p.trackIds.includes(id)) { p.trackIds.push(id); added++; }
    await store.savePlaylist(p);
    player.syncOrder(p.id, p.trackIds);
    toast(plural(added, 'morceau ajouté', 'morceaux ajoutés'));
    render();
  }
  async function exportPlaylists() {
    const data = { app: 'ma-musique', v: 1, playlists: sortedPlaylists().map((p) => ({ name: p.name, tracks: p.trackIds.map((id) => tracks.get(id)).filter(Boolean).map((t) => ({ title: t.title, artist: t.artist, fileName: t.fileName })) })) };
    const txt = JSON.stringify(data);
    const pr = modal(`<h3>Sauvegarder les playlists</h3><p>Copie ce texte et garde-le dans une note ou un mail. Il contient la liste des playlists, pas la musique.</p><textarea readonly id="exp">${esc(txt)}</textarea><div class="acts"><button class="btn" data-close>Fermer</button><button class="primary" id="cp">Copier</button></div>`);
    $('#cp').onclick = async () => { try { await navigator.clipboard.writeText(txt); toast('Copié'); } catch { $('#exp').select(); toast('Texte sélectionné : copie-le avec un appui long'); } };
    await pr;
  }
  async function restorePlaylists() {
    const v = await modal(`<h3>Restaurer une sauvegarde</h3><p>Colle le texte d'une sauvegarde. Les morceaux sont retrouvés dans ta bibliothèque par leur nom de fichier.</p><textarea id="imp" placeholder="Colle ici…"></textarea><div class="acts"><button class="btn" data-close>Annuler</button><button class="primary" data-close="ok">Restaurer</button></div>`);
    if (!v) return;
    try {
      const data = JSON.parse($('#imp').value);
      if (!Array.isArray(data.playlists)) throw new Error('format');
      const byFile = new Map(), byTitle = new Map();
      for (const t of tracks.values()) { byFile.set(t.fileName, t.id); byTitle.set((t.title + '|' + t.artist).toLowerCase(), t.id); }
      let miss = 0;
      for (const pl of data.playlists) {
        const ids = [];
        for (const t of pl.tracks || []) {
          const id = byFile.get(t.fileName) || byTitle.get((String(t.title) + '|' + String(t.artist)).toLowerCase());
          if (id) ids.push(id); else miss++;
        }
        const p = { id: uid(), name: String(pl.name || 'Playlist').slice(0, 60), trackIds: ids, created: Date.now() };
        playlists.set(p.id, p);
        await store.savePlaylist(p);
      }
      toast(`${plural(data.playlists.length, 'playlist restaurée', 'playlists restaurées')}` + (miss ? ` · ${plural(miss, 'morceau introuvable', 'morceaux introuvables')}` : ''));
      render();
    } catch {
      toast("Ce texte n'est pas une sauvegarde valide");
    }
  }

  /* ---------- import ---------- */
  async function doImport(files) {
    try { navigator.storage?.persist?.(); } catch { /* rien */ }
    const added = [];
    let r;
    try {
      r = await importFiles(files, {
        store, readTags, getDuration, existing: [...tracks.values()],
        onProgress: (d, t) => { if (d < t) toast(`Import ${d + 1} / ${t}…`, 60000); },
      });
    } catch (err) {
      console.error(err);
      r = { added, skipped: 0, notAudio: 0, quotaFull: false, notImported: 0, failed: files.length };
    }
    for (const t of r.added) tracks.set(t.id, t);
    if (r.quotaFull) toast(`Stockage plein : ${plural(r.added.length, 'morceau importé', 'morceaux importés')}, ${r.notImported} non importé${r.notImported > 1 ? 's' : ''}`, 6000);
    else {
      const parts = [r.added.length ? plural(r.added.length, 'morceau ajouté', 'morceaux ajoutés') : 'Aucun nouveau morceau'];
      if (r.skipped) parts.push(plural(r.skipped, 'déjà présent', 'déjà présents'));
      if (r.notAudio) parts.push(plural(r.notAudio, 'fichier ignoré', 'fichiers ignorés'));
      if (r.failed) parts.push(plural(r.failed, 'fichier illisible', 'fichiers illisibles'));
      toast(parts.join(' · '), 3500);
    }
    render();
    updateUsage();
  }
  $('#file').addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) doImport(files); });

  /* ---------- glisser pour réordonner ---------- */
  let drag = null;
  const main = $('#main');
  main.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('.handle');
    if (!h) return;
    e.preventDefault();
    const row = h.closest('.row');
    drag = { row, list: row.parentElement };
    row.classList.add('drag');
    h.setPointerCapture(e.pointerId);
  });
  main.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const rows = [...drag.list.querySelectorAll('.row')].filter((r) => r !== drag.row);
    let before = null;
    for (const r of rows) { const b = r.getBoundingClientRect(); if (e.clientY < b.top + b.height / 2) { before = r; break; } }
    if (drag.row.nextElementSibling !== before) drag.list.insertBefore(drag.row, before);
    const mb = main.getBoundingClientRect();
    if (e.clientY < mb.top + 60) main.scrollTop -= 12; else if (e.clientY > mb.bottom - 60) main.scrollTop += 12;
  });
  const endDrag = async () => {
    if (!drag) return;
    drag.row.classList.remove('drag');
    const p = playlists.get(view);
    if (p) {
      p.trackIds = [...drag.list.querySelectorAll('.row')].map((r) => r.dataset.id);
      await store.savePlaylist(p);
      player.syncOrder(p.id, p.trackIds);
    }
    drag = null;
    render();
  };
  main.addEventListener('pointerup', endDrag);
  main.addEventListener('pointercancel', endDrag);

  /* ---------- clics ---------- */
  document.addEventListener('click', async (e) => {
    if (e.target.closest('#modal')) return;
    if (e.target.closest('aside .art, #now .thumb')) {
      const t = tracks.get(player.currentId);
      if (t) { $('#full').innerHTML = fullHTML(t); $('#full').classList.add('open'); }
      return;
    }
    if (e.target.closest('#full')) { $('#full').classList.remove('open'); return; }
    const cv = e.target.closest('[data-cover]');
    if (cv) { coverMode = cv.dataset.cover; renderMain(); await store.setSetting('coverMode', coverMode); return; }
    const g = e.target.closest('[data-go]');
    if (g) { view = g.dataset.go; sel.clear(); q = ''; render(); main.scrollTop = 0; return; }
    if (e.target.closest('[data-imp]')) { $('#file').click(); return; }
    const id = e.target.closest('button')?.id;
    const p = playlists.get(view);
    if (id === 'newPl') { const np = await newPlaylist(); if (np) { view = np.id; render(); } return; }
    if (id === 'bExport') return exportPlaylists();
    if (id === 'bImportPl') return restorePlaylists();
    if (id === 'addSel') return addToPlaylist([...sel]);
    if (id === 'clrSel') { sel.clear(); renderMain(); return; }
    if (id === 'playAll') return player.playList(main._ids, null, {});
    if (p && id === 'plPlay') return player.playList(p.trackIds, 0, { shuffle: false, from: p.id });
    if (p && id === 'plShuf') return player.playList(p.trackIds, null, { shuffle: true, from: p.id });
    if (p && id === 'plAdd') return pickTracks(p);
    if (p && id === 'plRen') { const n = await askName('Renommer la playlist', p.name); if (n) { p.name = n; await store.savePlaylist(p); render(); } return; }
    if (p && id === 'plDel') {
      if (await confirmBox('Supprimer la playlist ?', `« ${p.name} » sera supprimée. Les morceaux restent dans ta bibliothèque.`, 'Supprimer')) {
        playlists.delete(p.id);
        await store.deletePlaylist(p.id);
        view = 'home';
        render();
      }
      return;
    }
    const pl = e.target.closest('[data-play]');
    if (pl) {
      const ids = main._ids, i = +pl.dataset.play;
      if (player.currentId === ids[i] && player.toggle()) return;
      player.playList(ids, i, p ? { from: p.id } : {});
      return;
    }
    const rm = e.target.closest('[data-rm]');
    if (rm && p) {
      const [gone] = p.trackIds.splice(+rm.dataset.rm, 1);
      await store.savePlaylist(p);
      if (player.from === p.id) player.removeTrack(gone);
      render();
      return;
    }
    const dl = e.target.closest('[data-del]');
    if (dl) {
      const t = tracks.get(dl.dataset.del);
      if (!t) return;
      if (await confirmBox('Supprimer ce morceau ?', `« ${t.title} » sera retiré de l'appli et de toutes les playlists. Le fichier d'origine sur ta tablette n'est pas touché.`, 'Supprimer')) {
        const changed = await store.deleteTrack(t.id);
        for (const c of changed) playlists.set(c.id, c);
        tracks.delete(t.id);
        sel.delete(t.id);
        if (artUrls.has(t.id)) { URL.revokeObjectURL(artUrls.get(t.id)); artUrls.delete(t.id); }
        player.removeTrack(t.id);
        render();
        updateUsage();
      }
    }
  });
  document.addEventListener('change', (e) => {
    const s = e.target.dataset?.sel;
    if (s) { if (e.target.checked) sel.add(s); else sel.delete(s); renderMain(); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'q') return;
    q = e.target.value;
    renderMain();
  });

  /* ---------- divers ---------- */
  let toastTimer;
  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms);
  }
  async function updateUsage() {
    try { const s = await navigator.storage.estimate(); usage = `Espace utilisé : ${Math.round(s.usage / 1048576)} Mo`; } catch { usage = ''; }
    if (view === 'home') renderMain();
  }

  render();
  updateUsage();
}
