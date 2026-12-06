# Architecture

Ce document décrit comment le projet est découpé, qui dépend de qui, et les règles à respecter en y ajoutant du code. Chaque fichier de `src/` commence en plus par un bloc `@file` qui résume son rôle.

## Principes

* Aucun fichier image, son ou modèle : textures, sons et créatures sont calculés par le code.
* Un seul fichier livré : esbuild assemble `src/main.js` et ses imports (Three.js compris) dans `src/shell.html`, ce qui donne `dist/index.html` (environ 840 Ko).
* Ce qui peut être pur est pur : les règles, le format de niveau, le catalogue des espèces et les touches n'importent ni Three.js ni le navigateur. Ils sont couverts par `npm test`.
* Un niveau est une donnée (JSON, format `sls-level`, version 1) : le monde est reconstruit à partir de lui par `loadLevel` dans `main.js`.
* Le jeu ne modifie jamais un niveau : l'éditeur travaille sur une copie.

## Modules et dépendances

```mermaid
flowchart TD
  main[main.js moteur]
  main --> rules[rules.js]
  main --> level[level.js]
  main --> species[species.js]
  main --> creatures[creatures.js]
  main --> materials[materials.js]
  main --> textures[textures.js]
  main --> geom[geom.js]
  main --> highlight[highlight.js]
  main --> viewer[viewer.js]
  main --> attack[attack.js]
  main --> plan[plan.js]
  main --> postfx[postfx.js]
  main --> editor[editor.js]
  main --> ui[ui.js]
  main --> debug[debug.js]
  main --> audio[audio.js]
  main --> keymap[keymap.js]
  main --> store[store.js]
  main --> lstore[levels-store.js]
  viewer --> creatures
  viewer --> species
  viewer --> postfx
  viewer --> attack
  creatures --> attack
  plan --> species
  creatures --> materials
  creatures --> geom
  materials --> textures
  editor --> level
  editor --> species
  ui --> keymap
  ui --> level
  ui --> rules
  ui --> species
  ui --> store
  debug --> rules
  lstore --> level
  lstore --> store
  store --> level
  level --> species
  rules --> math[math.js]
  level --> math
  textures --> math
  creatures --> math
  viewer --> math
  editor --> math
  ui --> dom[dom.js]
  editor --> dom
  debug --> dom
```

Seul `main.js` connaît tous les autres. Les modules d'interface (`ui.js`, `editor.js`, `debug.js`) ne touchent pas à la scène 3D : `main.js` leur fournit des fonctions à appeler (par exemple `atelier.open`, `setQ`, `startMission`).

## Qui fait quoi

| Zone | Fichiers | Contenu |
| --- | --- | --- |
| Règles | `rules.js`, `species.js`, `keymap.js`, `attack.js` | Pur (sauf placePrey). Altitude, détection, temps, catalogue des espèces, touches, chronologie d'attaque |
| Données | `level.js`, `levels-store.js`, `store.js`, `chars.js` | Format et validation des niveaux, falaises, failles et zone praticable, générateur à graine, enregistrement local, caractéristiques des personnages |
| Monde 3D | `main.js`, `creatures.js`, `materials.js`, `textures.js`, `geom.js` | Scène, terrain, décor, créatures, shaders |
| Rendu | `main.js`, `postfx.js`, `highlight.js` | Qualité, post-traitement, contours des PNJ |
| Interface | `ui.js`, `editor.js`, `debug.js`, `viewer.js`, `plan.js`, `dom.js` | Écrans, éditeur, debug, atelier des personnages, plan de carte en image |
| Support | `audio.js`, `math.js` | Son synthétisé, fonctions communes |

## Déroulement d'une image

`frame()` dans `main.js` :

1. Calcule le temps écoulé et l'échelle de temps de l'état courant (`timeScale` de `rules.js` : pause, vitesse 1 à 3, atelier toujours à 1).
2. Dans l'état `atelier`, laisse `viewer.js` dessiner seul la scène noire puis revient.
3. Sinon : lit les entrées, déplace les héros, met à jour les gardes (patrouille, détection par `enemySees`), les PNJ neutres et la faune.
4. Met à jour la caméra, les zones de vision (`zoneShown`), les ombres au sol, les étiquettes.
5. Dessine avec le compositeur (bloom, occlusion ambiante, profondeur de champ, grain selon la qualité). Si les contours des PNJ sont actifs (touche H), `highlight.js` ajoute son passage avant la sortie.

## Les espèces

`species.js` est la seule source de vérité sur chaque espèce : clé, nom, rôle (`hero`, `guard`, `sonar`, `neutral`, `ambient`), taille mesurée, animations proposées à l'atelier, couleur, niveau fixe éventuel. Les fabriques 3D correspondantes sont dans `creatures.js` (`MAKERS`, même clé). Pour ajouter une créature :

1. Écrire `makeXxx()` dans `creatures.js`, qui renvoie `{ g, update(t, mv, flag) }` (type `Creature`), puis l'ajouter à `MAKERS`.
2. L'ajouter à `SPECIES` avec sa taille (mesurable avec `__sea.measureSpecies('xxx')` dans la console, vérifiée par `e2e/viewer.e2e.mjs`).
3. S'il s'agit d'un garde : ajouter son type dans `ENEMY_KINDS` de `level.js` et sa définition (portée, angle, vitesse, hauteur, ombre) dans `ENEMY_DEF` de `main.js`. S'il s'agit d'un PNJ neutre : l'ajouter dans `NPC_KINDS` de `level.js` et dans `spawnNPCs` de `main.js`.

Les caractéristiques réglables (couleur, vitesse, taille, vision, altitude maximale) sont dans `chars.js` : bornes (`TRAITS`), nettoyage (`cleanTraits`, `cleanChars`) et enregistrement (`loadChars`, `saveChars`, clé `sls.chars`). `main.js` les applique (`applyChars`) : `styleCreature` de `creatures.js` recolore et redimensionne un modèle à partir de la couleur d'origine `base` de `species.js`, sans toucher aux blancs, noirs et matériaux lumineux. Un brouillon (`DRAFT`) montre les changements dans la visionneuse sans les enregistrer. Une espèce ajoutée a besoin d'une couleur `base` valide (testé).

## Falaises, failles et zone praticable

`level.js` décrit le relief (`makeHeight`) : mur de falaise au bord de la carte, canyon dont la profondeur varie, failles qui creusent la falaise (`terrain.faults`, chaque faille `[x, z, lacet, longueur, largeur]`). `makeWalk(L)` renvoie la zone praticable (`walk`, `clampTo`, `route`, `regionOf`) : le carré de la carte plus les couloirs et chambres des failles. `main.js` s'en sert pour borner les héros (glissement le long des murs, ordre abandonné après 0,5 s de blocage) et pour router les ordres par la bouche des failles ; l'éditeur et la validation utilisent la même fonction.

La règle des ombres s'en déduit seule : toute espèce plus grande que la raie projette une grande ombre au sol (`castsGroundShadow`).

## Typage

JavaScript avec types en JSDoc, vérifiés par `npm run typecheck` (TypeScript, `checkJs`, mode non strict). Conventions :

* `@param` et `@returns` sur chaque fonction, `@typedef` pour les structures partagées (par exemple `Creature` dans `creatures.js`).
* Pour un élément du DOM, `el(tag)` (dans `dom.js`) renvoie le type exact de la balise. Pour une conversion nécessaire, utiliser un cast JSDoc `/** @type {HTMLElement} */ (x)`.
* Les données qui viennent de l'extérieur (fichier, stockage) passent par `normalizeLevel` ou les fonctions de `store.js` avant d'être utilisées.

## Tests

| Niveau | Où | Lancer |
| --- | --- | --- |
| Unitaires, sans navigateur | `tests/*.test.js` | `npm test` |
| Dans le jeu | panneau Debug (F9), 15 scénarios | bouton Lancer les tests automatiques, ou `__sea.runTests()` |
| Bout en bout | `e2e/*.e2e.mjs` (playwright-core, Chrome installé) | `npm run e2e` |

Les tests de bout en bout utilisent l'objet `window.__sea`, qui expose l'état du jeu et quelques commandes. Sans carte graphique : `E2E_SOFTWARE_GL=1`, et les images par seconde ne veulent alors rien dire.
