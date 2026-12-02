// Démarrage de « Ma musique ».
import { openStore } from './store.js';
import { startUI } from './ui.js';

try {
  const store = await openStore();
  await startUI(store);
} catch (e) {
  document.getElementById('main').innerHTML =
    '<div class="empty"><h2>Impossible d\'ouvrir le stockage</h2><p>Le navigateur refuse d\'enregistrer des données (navigation privée ?). Ouvre l\'appli dans une fenêtre normale de Chrome.</p></div>';
  console.error(e);
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => { /* pas encore de service worker */ });
}
