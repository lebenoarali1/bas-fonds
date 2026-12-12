# Bas Fonds : guide pour Claude Code

Prototype de jeu de tactique furtive en temps réel sous la mer (esprit Desperados III et Shadow Tactics), en 3D avec Three.js, souris et clavier. Aucun fichier image, son ou modèle : tout est généré par le code. Auteur : Benoît, qui développe sur PC Windows avec VS Code. Il travaille aussi avec Claude dans l'application de discussion, qui clone le même dépôt GitHub (https://github.com/lebenoarali1/bas-fonds). Le dépôt est la seule source de vérité : `git pull` avant de commencer, commit en fin de travail, push quand Benoît le demande, pour que l'autre côté retrouve tout.

## Commandes

| Commande | Rôle |
| --- | --- |
| `npm install` | Dépendances (une fois, et après un changement de `package.json`) |
| `npm run dev` | Serveur local http://localhost:5173, reconstruit et recharge à chaque enregistrement de `src/` |
| `npm run typecheck` | Types écrits en JSDoc, vérifiés par TypeScript (0 erreur attendue) |
| `npm test` | Tests unitaires, sans navigateur, rapides (`tests/*.test.js`) |
| `npm run check` | Types, tests unitaires, construction : à lancer avant tout commit |
| `npm run e2e` | Construit puis pilote Chrome (`e2e/*.e2e.mjs`). Options : un ou plusieurs noms (`npm run e2e -- caves audio`), `--headed` (fenêtre visible), `--software-gl` (machine sans carte graphique), `--chrome <chemin>` |

Les tests de bout en bout lisent `dist/index.html` : `npm run e2e` reconstruit seul, mais un test lancé à la main doit l'être après `npm run build`. Ils passent par `window.__sea`, l'objet que `main.js` expose (état du jeu, héros, gardes, caméra, éditeur, audio, `BUILTIN_LEVELS`). Sous Windows, ne pas écrire de variables d'environnement à la main : utiliser les options ci dessus.

## Où est quoi

Voir `README.md` (structure, règles du jeu, niveaux, éditeur, son) et `ARCHITECTURE.md` (modules, flux, grottes, univers sonore). L'essentiel :

* `src/level.js` : format de niveau `sls-level` (JSON, mètres, x et z), générateur à graine, falaises, failles, grottes (`terrain.cave`), zone praticable (`makeWalk`), validation. Pur : pas de Three.js, pas de DOM.
* `src/rules.js`, `keymap.js`, `store.js`, `species.js`, `chars.js` : modules purs, testés sous Node.
* `src/main.js` : boucle de jeu, scène 3D, entrées, mission. C'est le gros fichier : y toucher avec soin, lire avant de modifier.
* `src/editor.js`, `ui.js`, `debug.js`, `plan.js`, `viewer.js` : éditeur de niveaux, menus, panneau debug (F9), plan exporté, atelier des personnages.
* `src/dialog.js`, `props.js`, `alertcost.js`, `skills.js`, `cinema.js`, `orders.js` : règles pures de la v2 (dialogues, objets et herses, coût de l'alerte, compétences, scènes figées, ordres en pause), testées sous Node. `src/mission1.js` : la carte de la mission 1 (`bagne`, données brutes, sans dépendance) ; `src/scenarios1.js` : ses scénarios du panneau Debug (purs, lancés aussi par `tests/scenarios1.test.js`). Le détail des règles et du format de niveau est dans le README (lignes marquées v2) et `RAPPORT-V2.md` (décisions, hypothèses, trous).
* `src/audio.js` : univers sonore. Fonctions pures (`spatial`, `bedTargets`, `ambientPlan`) testées sous Node, moteur Web Audio utilisable aussi hors ligne pour mesurer.

## Conventions

* Français pour les textes affichés, les commentaires et la documentation. Ni tiret cadratin, ni points de suspension, ni tirets utilisés comme ponctuation dans les textes produits.
* Chaque fichier de `src/` commence par un bloc `@file` (rôle, utilisé par, comment, ce qu'il manipule). Chaque fonction a sa doc JSDoc avec `@param` et `@returns` typés. `npm run typecheck` doit rester à 0 erreur.
* Une règle de jeu se définit une seule fois, dans un module pur, que le moteur et les tests appellent.
* Un nouveau comportement s'accompagne d'un test : unitaire s'il est pur, de bout en bout sinon.
* Format de niveau : toute donnée venue d'un fichier ou du stockage passe par `normalizeLevel`. Une carte sans `terrain.cave` ou avec zéro salle reste un carré, et sa sortie ne doit pas changer (le test de référence figée le vérifie).
* Messages de commit : une ligne courte à l'impératif, en français, qui dit ce qui change et non comment.

## Façon de travailler avec Benoît

* Réponses courtes, en français. Dire ce qui a été fait, pas le détail des étapes.
* Quand un choix de conception est ouvert, proposer des options A, B, C avec une recommandation (trois questions au plus), plutôt que décider seul d'un choix lourd à défaire.
* Dire clairement ce qui n'a pas été vérifié : rendu sans carte graphique réelle (en rendu logiciel les images par seconde ne veulent rien dire), son jamais entendu (seules les mesures hors ligne sont automatiques), autres navigateurs, écran tactile.
* Ne pas pousser sur `main` sans l'accord de Benoît : un push sur `main` redéploie GitHub Pages (https://lebenoarali1.github.io/bas-fonds/).

## Pièges connus

* Sans carte graphique, Chrome rend en logiciel : 4 à 8 images par seconde, c'est normal, les tests vérifient le comportement et pas la vitesse.
* Les parois de grotte et de falaise montrent parfois de fines bandes sombres en qualité basse.
* `package-lock.json` est marqué binaire dans `.gitattributes` pour les différences : ne pas le modifier sans raison (un `npm install` peut le réécrire, annuler avec `git checkout package-lock.json` si rien n'a changé dans `package.json`).
* Fins de ligne : le dépôt est en LF (`.gitattributes`, `.editorconfig`). Sous Windows, ne pas forcer CRLF.
