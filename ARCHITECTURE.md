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
  main --> ambush[ambush.js]
  main --> plan[plan.js]
  main --> postfx[postfx.js]
  main --> editor[editor.js]
  main --> ui[ui.js]
  main --> debug[debug.js]
  main --> audio[audio.js]
  main --> keymap[keymap.js]
  main --> store[store.js]
  main --> lstore[levels-store.js]
  main --> saves[saves.js]
  ui --> saves
  saves --> store
  saves --> level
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
| Règles | `rules.js`, `species.js`, `keymap.js`, `attack.js`, `ambush.js` | Pur (sauf placePrey et placeVictim). Altitude, détection, brouillard de vision, temps, catalogue des espèces, touches, chronologie d'attaque |
| Données | `level.js`, `levels-store.js`, `saves.js`, `store.js`, `chars.js` | Format et validation des niveaux, falaises, failles et zone praticable, générateur à graine, enregistrement local, sauvegardes de partie, caractéristiques et case Ennemi des personnages |
| Monde 3D | `main.js`, `creatures.js`, `materials.js`, `textures.js`, `geom.js` | Scène, terrain, décor, créatures, shaders |
| Rendu | `main.js`, `postfx.js`, `highlight.js` | Qualité, post-traitement, contours des PNJ |
| Interface | `ui.js`, `editor.js`, `debug.js`, `viewer.js`, `plan.js`, `dom.js` | Écrans, éditeur, debug, atelier des personnages, plan de carte en image |
| Support | `audio.js`, `math.js` | Univers sonore synthétisé (ambiances, sons placés, musique), fonctions communes |

## Déroulement d'une image

`frame()` dans `main.js` :

1. Calcule le temps écoulé et l'échelle de temps de l'état courant (`timeScale` de `rules.js` : pause, vitesse 1 à 3, atelier toujours à 1).
2. Dans l'état `atelier`, laisse `viewer.js` dessiner seul la scène noire puis revient.
3. Sinon : lit les entrées, met à jour le brouillard de vision (`stepFow`), déplace les héros (altitude par `stepAlt`, zones dangereuses par `outOfHazards`), met à jour les gardes (patrouille, détection par `enemySees`, début d'attaque par `startAttack`), les attaques en cours (`stepAttacks`), les PNJ neutres et la faune.
4. Met à jour la caméra, les zones de vision (`zoneShown`), les ombres au sol, les étiquettes.
5. Dessine avec le compositeur (bloom, occlusion ambiante, profondeur de champ, grain selon la qualité). Si les contours des PNJ sont actifs (touche H), `highlight.js` ajoute son passage avant la sortie.

## Les espèces

`species.js` est la seule source de vérité sur chaque espèce : clé, nom, rôle (`hero`, `guard`, `sonar`, `neutral`, `ambient`), taille mesurée, animations proposées à l'atelier, couleur, niveau fixe éventuel. Les fabriques 3D correspondantes sont dans `creatures.js` (`MAKERS`, même clé). Pour ajouter une créature :

1. Écrire `makeXxx()` dans `creatures.js`, qui renvoie `{ g, update(t, mv, flag) }` (type `Creature`), puis l'ajouter à `MAKERS`.
2. L'ajouter à `SPECIES` avec sa taille (mesurable avec `__sea.measureSpecies('xxx')` dans la console, vérifiée par `e2e/viewer.e2e.mjs`).
3. S'il s'agit d'un garde : ajouter son type dans `ENEMY_KINDS` de `level.js` et sa définition (portée, angle, vitesse, hauteur, ombre) dans `ENEMY_DEF` de `main.js`. S'il s'agit d'un PNJ neutre : l'ajouter dans `NPC_KINDS` de `level.js` et dans `spawnNPCs` de `main.js`.

Les caractéristiques réglables (couleur, vitesse, taille, vision, altitude maximale) sont dans `chars.js` : bornes (`TRAITS`), nettoyage (`cleanTraits`, `cleanChars`) et enregistrement (`loadChars`, `saveChars`, clé `sls.chars`). `main.js` les applique (`applyChars`) : `styleCreature` de `creatures.js` recolore et redimensionne un modèle à partir de la couleur d'origine `base` de `species.js`, sans toucher aux blancs, noirs et matériaux lumineux. Un brouillon (`DRAFT`) montre les changements dans la visionneuse sans les enregistrer. Une espèce ajoutée a besoin d'une couleur `base` valide (testé).

## Grottes

Une grotte est `terrain.cave = { rooms, passages, mouths }` : salles `[x, z, rx, rz, lacet]` (ellipses), passages `[x1, z1, x2, z2, largeur]` (capsules) et bouches `[x, z, lacet, largeur]`. Une bouche est un point du bord de la carte d'où part, vers l'extérieur (direction `(sin lacet, cos lacet)`), un couloir de trois capsules de plus en plus larges (`mouthGeom`) : `edgeSD` les compte comme des passages, donc la falaise s'ouvre sur la mer. `makeWalk` borne alors la zone praticable au carré de la carte (`SDw = max(sd, max(|x|, |z|) - demi côté)`), pour que les héros et les gardes ne sortent jamais par une bouche, tandis que `sd` reste l'ouverture réelle de la roche. `mouthRoles(L)` déduit Entrée (bouche la plus proche du départ) et Sortie (la plus proche de l'objectif) sans rien enregistrer. `edgeSD(L)` renvoie une distance signée au bord de la zone ouverte (négative dedans) : pour un carré `max(|x|, |z|) - demi côté`, pour une grotte le minimum sur les salles (ellipse approchée, avec une ondulation de la paroi) et les passages (capsule exacte), avec une sortie rapide par disque englobant. `makeHeight` monte la falaise d'après cette distance, `makeWalk` en déduit `walk`, `clampTo`, `route` (ligne droite si libre, sinon A* sur une grille de 1,5 m puis lissage), `clear` (vue dégagée, échantillonnée au mètre, utilisée par les gardes, les sonars et le son) et `sd`. Le générateur (`buildCave`) enchaîne les salles en zigzag du départ à l'opposé, ajoute passages, raccourcis et alcôves, puis place gardes, PNJ, sonars et décor dans la zone ouverte seulement. Il pose une entrée sur le bord du coin de départ et une sortie sur le bord opposé, avec le départ dans le couloir de l'entrée et l'épave dans celui de la sortie. La validation vérifie que chaque salle est atteignable depuis le départ, et que chaque bouche est au bord, tournée vers le large et reliée à la grotte. Un carré garde exactement la sortie d'avant (comparée à une référence figée dans les tests).

## Univers sonore

`audio.js` sépare le calcul du son. Fonctions pures, testées sous Node : `spatial` (balance, gain, coupure de filtre et réverbération d'une source vue depuis l'écouteur, avec le cas de la roche), `bedTargets` (niveaux des couches continues selon carte, altitude, tension, mouvement), `ambientPlan` (évènements aléatoires d'une fenêtre de temps, à partir d'un générateur à graine). `createEngine` construit le graphe sur n'importe quel `BaseAudioContext` : bus ambiance, effets, musique, réverbération par convolution générée (courte pour le récif, longue pour la grotte), filtre de pause, compresseur et limiteur de sortie. Comme le même code tourne sur un `OfflineAudioContext`, `render` mesure chaque son sans haut parleur. `createAudio` est la façade du jeu : le contexte ne démarre qu'au premier geste, `main.js` donne la scène, l'écouteur (centre de la caméra), l'altitude, le mouvement et la tension (qui monte vite à l'alerte et retombe lentement), et joue les sons du monde par `sfxAt` (qui détecte la roche entre la caméra et la source avec `WALK.clear`).

## Falaises, failles et zone praticable

`level.js` décrit le relief (`makeHeight`) : mur de falaise au bord de la carte, canyon dont la profondeur varie, failles qui creusent la falaise (`terrain.faults`, chaque faille `[x, z, lacet, longueur, largeur]`). `makeWalk(L)` renvoie la zone praticable (`walk`, `clampTo`, `route`, `regionOf`) : le carré de la carte plus les couloirs et chambres des failles. `main.js` s'en sert pour borner les héros (glissement le long des murs, ordre abandonné après 0,5 s de blocage) et pour router les ordres par la bouche des failles ; l'éditeur et la validation utilisent la même fonction.

La règle des ombres s'en déduit seule : toute espèce plus grande que la raie projette une grande ombre au sol (`castsGroundShadow`).

## Brouillard de vision, mode attaque, coraux dangereux

Trois mécanismes de jeu ajoutés ensemble, tous réglables dans le panneau Debug (F9, section Options) pour les deux premiers.

Brouillard de vision. Les règles pures sont dans `rules.js` : `fowLight(seers, x, z)` donne la clarté d'un point (1 près d'un héros, `FOW_DARK` au delà de `FOW_R`, dégradé entre les deux), `fowVisible` dit si un garde se voit (en alerte, toujours). Le rendu passe par les shaders : `installFow()` de `materials.js` remplace au chargement les chunks `fog_*` de Three.js (varying `vFowP` calculé dans le vertex shader, assombrissement dans le fragment shader) et branche un seul tableau d'uniformes partagé, `uFow`, dans chaque matériau qui a un brouillard. Les matériaux n'ont donc pas à être modifiés un par un, et `main.js` (`stepFow`) n'écrit que ce tableau chaque image. Les maillages sans brouillard (rayons de lumière) restent clairs : limite connue. Le brouillard ne change aucune détection.

Mode attaque. `startAttack(e, h)` de `main.js` marque le héros mort et lance l'attaque du garde qui l'a repéré, sauf pour la baleine, les méduses sonars et les gardes de démonstration (`game.attack` coupe tout le mode). `stepAttacks` fait avancer deux phases : l'approche du garde (`APPROACH_T`), pendant laquelle il rejoint la hauteur du héros (`biteHeight` de `attack.js` donne la hauteur cible, `e.dy` le décalage vertical par rapport à son niveau, qui se résorbe après la morsure ; c'est le garde qui descend ou monte, jamais le héros), puis la morsure sur la chronologie de `attack.js` (`attackPose` pour le garde, `victimState` et `placeVictim` pour le héros : tiré vers la gueule, lâché, flottant ventre en l'air, sa taille ne change jamais). Un héros mort est ignoré partout (ordres, sélection, repérage, objectif) et sa pastille passe à Mort. Quand tous les héros actifs sont morts et qu'aucune attaque ne court, `defeat()` affiche l'écran de fin en défaite (`renderEnd` avec `won: false`). Sans le mode attaque, `startAttack` ne fait rien et le repérage ne déclenche que l'alerte.

Baleine au ciel. `species.js` marque la baleine `sky`. `guardY` la place à `SKY_Y` (60 m, plus haut que les falaises de 46 m) et `guardSphere` lui garde son rayon sans portée au sol : elle ne voit personne. `validateLevel` ne contrôle ses points de passage que contre les bords de la carte.

Coraux dangereux. Une tête de corail (`bommie`) peut porter `hz`, le rayon d'une zone interdite (2 à 16 m ; absent pour un corail ordinaire, ce qui garde intacte la sortie des anciens niveaux). `level.js` fournit `hazardsOf`, `inHazard`, `outOfHazards` (repousse un point au bord) et `detour` (contourne les cercles : recherche A* sur une grille de 1,5 m puis lissage en lignes droites, qui tient aussi quand plusieurs zones se touchent). `main.js` bâtit pour chaque zone un anneau et un disque qui suivent le relief, avec des matériaux pulsés partagés, repousse les héros qui s'y trouvent et passe chaque ordre de déplacement par `outOfHazards` puis `detour`. `reachability` traite les zones comme des obstacles et `validateLevel` signale `hazard-start` (départ à moins de 3,5 m) et `hazard-goal` (objectif dans une zone). `plan.js` les dessine en rouge, l'éditeur les pose depuis la palette Objets.

Plantes-poissons. `ambush.js` (pur) décrit l'embuscade : `ambushTarget(zone, proies)` choisit la proie la plus proche du centre parmi celles à moins de `AMBUSH.reach` (0,8 m) du bord, `ambushSpot` place la base de la tige à `AMBUSH.stage` (3,4 m) de la proie vers le centre, `ambushPhase(t)` donne la sortie du sol (`up`) et la progression `p` de la morsure sur la chronologie de `attack.js` (`attackPose`, `victimState`, `placeVictim`). `main.js` (`startAmbush`, `stepAmbush`, `clearAmbushes`) crée la créature `makeLurker` de `creatures.js`, tue le héros (même état que `startAttack`, avec `h.atk = {t}` pour que la boucle des héros ne le déplace pas) ou fige puis cache le PNJ (`n.amb`, `n.eaten`, rendus à `resetMission`). Les marges de contournement des ordres sont `AMBUSH.reach + 0.5`. La défaite attend la fin des embuscades en cours. Le sol de la zone est un disque sombre (mélange normal) et l'anneau rouge terni ; `hazardZone` ne dessine pas les parties recouvertes par une autre zone, ce qui donne le contour de l'union.

Variétés de corail et reconstruction rapide. `CORAL` de `level.js` décrit les six formes (`k` optionnel sur un `bommie`, absent pour la tête) et `coralRadius`. `buildObjects` de `main.js` crée une `InstancedMesh` par forme et par famille (corail ou dangereux ; `userData.cat` sert à l'affichage de l'éditeur : `editView`, `applyEditView`) et range tout ce qu'il ajoute dans `objParts`. `rebuildObjects(L)` retire seulement ces objets et les reconstruit : l'éditeur l'appelle (`afterChange` de `editor.js`) quand seuls les objets ont changé depuis la dernière reconstruction complète (`ed.baseStr`). La mini carte est reconstruite à la demande (`ensureMini`).

Relief infranchissable. Une bosse `[x, z, r, h, 1]` (5e valeur optionnelle, gardée seulement si `h > 0`, sinon le format à 4 valeurs reste identique) ajoute à `hazardsOf` un cercle `{x, z, r, o: -1, b}` couvrant tout le relief : détour, repoussement, accessibilité et validation s'appliquent sans autre code. `reliefCorals(L)` (pure, déterministe, plafonnée à `RELIEF_CORALS_MAX`) fournit les têtes de corail rouges de décor, que `main.js` ajoute aux `bommie` instanciés ; elles ne font pas partie de `L.objects` et ne sont pas enregistrées. L'éditeur règle le type par la valeur `imp` du pinceau Relief et par le champ Type d'un relief sélectionné.

Autres ajouts. Clic molette : en mission seulement (dans l'éditeur le bouton central garde son rôle de déplacement de la vue), `main.js` suit le glissé du bouton central (`rotDrag`, `ROT_PX` radians par pixel) et déplace `camS.yaw` et `camS.yawT`, en plus des boutons de 90 degrés. Redescente automatique : `stepAlt` de `rules.js` (vitesse constante `DESCENT_SPEED`, la plongée manuelle reste exponentielle). Reflets des vagues : l'uniforme `uCaus` est multiplié par l'option `caus` (0 à 1, 0,4 par défaut). PNJ dans l'éditeur : élément `npc` de `editor.js`, avec sa trajectoire visible à la sélection (`api.npcPos` donne la position vivante).

## Sauvegardes de partie et case Ennemi

`saves.js` (pur) définit l'instantané, le valide (`cleanSnapshot` : champs connus, nombres bornés, listes plafonnées, vignette limitée à 40 000 caractères) et gère les onze emplacements dans `store.js` sous la clé `saves`. `main.js` prend l'instantané (`takeSnapshot`, `saveGame`) et le rejoue (`loadGame`) : le niveau est rechargé si besoin (`ensureLevel` pour une carte fournie ou générée, `loadLevel` pour un niveau embarqué, repéré par `loadedKey === 'save'` que `toMenu` remet à zéro), puis `resetMission` repart d'un état propre sur lequel on pose héros, gardes (par ordre de création, en vérifiant l'espèce), PNJ (par rang dans le niveau), déclencheurs, alarme et caméra. La vignette est copiée du canvas à l'image suivante (`thumbFor`, `attachThumb`) parce que le canvas WebGL n'est lisible que juste après le rendu. Les touches F6 et F7 sont des actions de `keymap.js` traitées avant le filtre sur l'état de jeu.

La case Ennemi de l'atelier (`enemy` dans `chars.js`, `isEnemy`, `defaultEnemy`) fixe `harmless` sur le garde : un garde inoffensif ne détecte pas, ne mord pas et n'a ni cône ni zone affichés. Un PNJ neutre dont la case est cochée est créé par `spawnNPCs` comme un garde (`addEnemy`, fiche dans `ENEMY_DEF`) qui suit la trajectoire du PNJ.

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
