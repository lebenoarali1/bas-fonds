# Rapport de la v2 : mission 1 jouable

Branche `v2/mission-1`. Journal tenu à jour à la fin de chaque lot.

## Étape 0 (TEC10)

* Tête de `origin/main` constatée : `d68c6bb` (v12, 11 décembre). Le prompt a été écrit sur ce commit.
* Les onze lignes v13 et v14 ne sont pas sur `origin/main` : elles étaient seulement dans le dépôt de travail de Claude, en deux commits locaux jamais poussés (`74695f3` v13, `fb828ee` v14). Aucune autre branche distante n'existe (`git ls-remote --heads origin` ne montre que `main`).
* Décision : la branche `v2/mission-1` part de ce `main` local (`fb828ee`, qui contient `d68c6bb` plus les deux commits), pas de `origin/main`, parce que Benoît compte sur ces lignes (TEC13). Conséquence : le premier push de la branche publie ces deux commits sur `v2/mission-1` (pas sur `main`, pas de redéploiement de GitHub Pages). `main` n'est pas touché.
* `npm ci` puis `npm run check` : types 0 erreur, 148 tests unitaires, construction 965 Ko.
* Chrome disponible (`/usr/bin/google-chrome`), tests de bout en bout lancés en rendu logiciel.
* `LIMITS` dans `level.js` à l'étape 0 : objects 160, enemies 40, sonars 12, bumps 300, zones 60, triggers 20, npcs 30, pts 12, vents 12, reefs 24, canyon 12, faults 8, rooms 12, passages 16, mouths 4.

### Marqueurs des onze lignes v13 et v14

| Ligne | Statut | Où |
| --- | --- | --- |
| SAV01 sauvegardes | présente | `src/saves.js` (instantané, emplacements), `saveGame`, `loadGame`, `takeSnapshot` dans `main.js`, touches F6 et F7 |
| CAM06 flèches de caméra | présente | `PAN_CODES` dans `main.js` (déplacement de la vue) |
| ATE08 case Ennemi | présente | `isEnemy`, `defaultEnemy` dans `chars.js`, atelier dans `ui.js` |
| GRA03 crocs et pinces | présente | `fang`, `fangGeo` dans `creatures.js` |
| UI10 menu Cartes | présente | `renderSelect` dans `ui.js` (trois rubriques), `teamOf` dans `level.js`, Crédits retiré |
| DBG09 difficulté debug | présente | `setDifficulty` dans `main.js`, boutons dans `debug.js` |
| ANI03 proie recrachée | présente | `beurk`, `SPIT_FROM`, `preyState` dans `attack.js`, bulle dans `viewer.js`, son `beurk` dans `audio.js` |
| NIV20 rubrique Affichage | présente | `editView`, `applyEditView` dans `main.js`, panneau gauche dans `editor.js` |
| NIV21 formes de corail, Historique | présente | `CORAL`, `coralRadius` dans `level.js`, liste `#ed-hist` dans `editor.js` |
| TEC09 reconstruction rapide | présente | `rebuildObjects` dans `main.js`, `afterChange` et `baseOf` dans `editor.js` |
| NIV22 plantes-poissons | présente | `src/ambush.js`, `startAmbush`, `stepAmbush` dans `main.js`, `makeLurker` dans `creatures.js` |

## Lignes livrées

(à remplir au fil des lots)

## Lignes non livrées et cause

(aucune pour l'instant)

## Journal des décisions prises seul

1. Base de la branche : `main` local (avec v13 et v14) plutôt que `origin/main`. Option écartée : partir de `origin/main` `d68c6bb` et ne rien raccorder (TEC13 sans objet). Raison : ces lignes sont marquées Fait dans le tableur de Benoît et le prompt compte dessus.

## Hypothèses de réglage

(à remplir)

## Trous de la spécification

(à remplir)

## Non vérifié

* Rendu sur une vraie carte graphique (en rendu logiciel, les images par seconde ne veulent rien dire), sons jamais entendus, Windows, autres navigateurs, écran tactile, ressenti du jeu, durée de la mission.

## À jouer par Benoît

(à remplir)
