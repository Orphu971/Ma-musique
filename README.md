# Ma musique

Appli de playlists pour tablette, à utiliser à la maison avec une enceinte portable.

- Importe les morceaux qui sont sur la tablette (MP3, FLAC, M4A…) : titre, artiste et pochette sont lus automatiquement.
- Crée tes playlists, réordonne-les en glissant, lance-les sur l'enceinte (Bluetooth ou Wi-Fi, géré par Android).
- Écran « Mes playlists » en cases avec les pochettes, fenêtre « En cours de lecture » à droite, pochette en plein écran d'un appui.
- Marche sans internet une fois ouverte une première fois. Les morceaux sont copiés dans l'appli : le fichier d'origine sur la tablette n'est jamais modifié.

## Installer sur la tablette

1. Sur la Galaxy Tab, ouvre **Chrome** et va sur : https://orphu971.github.io/Ma-musique/
2. Touche le menu **⋮** en haut à droite, puis **« Installer l'application »** (ou **« Ajouter à l'écran d'accueil »**).
3. L'icône « Musique » apparaît sur l'écran d'accueil : ouvre l'appli depuis cette icône.
4. Touche **« Importer des morceaux »** et choisis tes fichiers musique (sélection multiple possible).

## Bon à savoir

- **Sauvegarder les playlists** (en bas de l'écran « Mes playlists ») donne un texte à garder dans une note : il permet de recréer les playlists si tu réinstalles l'appli. La musique elle-même n'est pas dedans.
- Supprimer un morceau dans l'appli ne supprime pas le fichier sur la tablette.
- Si la musique s'arrête quand l'écran se met en veille, vérifie dans les réglages Android que l'économie de batterie ne bloque pas Chrome.

## Pour développer

```sh
npm install
npm test          # tests unitaires
npm run e2e       # parcours complet dans Chrome (Playwright)
tests/fixtures/make-fixtures.sh   # régénère les fichiers audio de test (ffmpeg)
```

Lors d'une modification de l'appli, augmente `VERSION` dans `sw.js` pour que la nouvelle version soit installée.
