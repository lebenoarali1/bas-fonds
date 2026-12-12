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
  main --> dialog[dialog.js]
  level --> dialog
  main --> props[props.js]
  main --> propmesh[propmesh.js]
  main --> alertcost[alertcost.js]
  main --> skills[skills.js]
  main --> cinema[cinema.js]
  main --> orders[orders.js]
  main --> mission1[mission1.js]
  level --> mission1
  debug --> scenarios1[scenarios1.js]
  scenarios1 --> mission1
  scenarios1 --> level
  scenarios1 --> cinema
  cinema --> dialog
  ui --> skills
  level --> alertcost
  level --> props
  propmesh --> props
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
| Règles | `rules.js`, `species.js`, `keymap.js`, `attack.js`, `ambush.js`, `dialog.js`, `props.js`, `alertcost.js`, `skills.js`, `cinema.js`, `orders.js`, `mission1.js`, `scenarios1.js` | Pur (sauf placePrey et placeVictim). Altitude, détection, brouillard de vision, temps, catalogue des espèces, touches, chronologie d'attaque |
| Données | `level.js`, `levels-store.js`, `saves.js`, `store.js`, `chars.js` | Format et validation des niveaux, falaises, failles et zone praticable, générateur à graine, enregistrement local, sauvegardes de partie, caractéristiques et case Ennemi des personnages |
| Monde 3D | `main.js`, `creatures.js`, `propmesh.js`, `materials.js`, `textures.js`, `geom.js` | Scène, terrain, décor, créatures, shaders |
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

## Détection progressive, bruit et murs (v2)

Détection. `rules.js` porte les règles pures : `DET` (temps de remplissage 0,6 à 2,4 s, coefficients, décroissance 3 s, maintien 1,4 s, seuil d'immobilité, rayon de camouflage), `heroPace`, `fillTime(frac, allure)`, `gaugeStep({g, alert}, T, dt)` qui renvoie la jauge, l'alerte restante et `fired` au pas où l'alerte tombe, `guardState`, `camoHides`. La boucle des gardes de `main.js` mesure la vue avec `sight(e, h, wy)` (null ou fraction de portée ; `seesHero` n'en est que le test booléen), prend le T le plus court des héros vus, appelle `gaugeStep` et tire de l'état la couleur de la zone (`e.fs` : 0 orange, 1 rouge, 2 jaune) et l'arc de jauge (`gaugeSprite`, textures partagées). La vitesse d'un héros est mesurée (`h.spd`, m/s) : elle décide de l'immobilité, du camouflage de la Seiche et du bruit de la course.

Bruit. `NOISE`, `hearsNoise`, `investigateStep` et `nearestPoint` sont purs ; `emitNoise` (main.js, exposée dans `window.__sea`) pose `e.inv` sur chaque garde non alerté à portée et sans roche entre lui et la source, `stepInvestigation` l'y conduit et le fait attendre 4 s. Priorité d'un garde : alerte, puis suspicion (jauge entamée), puis enquête, puis ronde.

Murs et altitude. `level.js` : l'objet `wall` est normalisé par `normalizeLevel` (milieu et cap recalculés, mur de moins de 0,5 m écarté), `obstaclesOf` le renvoie comme capsule (`ax, az, bx, bz`, rayon `w / 2`, sommet `h`), et les fonctions qui supposaient des cercles passent par `obsDist`, `obsHitsSeg`, `segSegDist` et `pushOut`. `blocksAt(o, niveau)` (exportée) décide si un obstacle bloque une altitude, `levelFloor` donne le niveau plancher au dessus d'un obstacle (descente suspendue), `wallBlocksView` coupe la vue. `validateLevel` ajoute `wall-out` (erreur : mur hors carte ou sur le départ, l'objectif ou un départ de héros) et `wall-gap` (avertissement : porte de moins de 3 m entre deux murs ou entre un mur et la falaise) ; `reachability` traite le mur comme un obstacle du niveau 0, donc une carte aux portes toutes fermées est refusée. `makeWalk(...).route` accepte une fonction `blocked` : `orderMove` lui passe les murs qui bloquent le niveau du héros (`wallsFor`). Le rendu de `buildObjects` dessine un parallélépipède et deux cylindres par mur (catégorie `wall` de l'Affichage). Une ancienne version du jeu supprime les objets de type inconnu : une carte avec murs ne se joue pas sur un ancien build.

## Dialogues et événements (v2)

`dialog.js` est pur. `SPEAKERS` donne pour chaque locuteur son nom, son initiale et sa couleur ; `cleanLine` borne une réplique à 100 caractères nom du locuteur compris ; `createDialog()` tient la file : 6 répliques en attente, plus une liste de débordement de 16 pour qu'une scène de 8 répliques ne perde rien. Le temps compté est le temps réel (jamais en pause, gelé seulement par le menu de pause).

Format. Dans `level.js`, `L.events` (liaisons `{ev, do, ...}`, 40 au plus) et `L.scenes` (24 scènes de 8 répliques au plus) sont omis quand ils sont vides, donc les cartes anciennes ne changent pas. `cleanBinding` normalise chaque action de `EVENT_DO` (`scene` et `open` : `id` ; `unlock` : `id` parmi `HERO_IDS` ; `spawn` : `n` ; `vision` : `grp`, `f`, `t` ; `cutcost` : rien). Les déclencheurs ont un champ `ev` facultatif (`emittedEvents` liste les événements émis). La validation donne `event-orphan` et `scene-orphan` en avertissement, jamais en erreur ; les événements du jeu (`SYSTEM_EVENTS`) n'ont pas besoin de liaison.

Moteur. `main.js` tient une instance `dialog`, la fait avancer à chaque image en temps réel (`stepDialog`) et dessine la réplique courante dans `#dlg`. `emitEvent(nom)` joue chaque liaison une seule fois par partie (ensemble `firedEv`, enregistré dans les sauvegardes) en appelant la table de gestionnaires `EV_DO`, où chaque lot ajoute ses actions. Éditeur : sections `buildEvents` et `buildScenes`, chaque changement passe par `commit`.

## Objets, herses et héros enfermés (v2)

`props.js` est pur (il n'importe que `LV_H` de `rules.js`). Il porte les genres (`PROP_KINDS`), les durées par défaut (`PROP_T`), les genres inertes (`PROP_INERT`) et allumés (`PROP_LIT`), les plafonds de niveau par héros (`HERO_LV_MAX`), les règles numériques (`PROP_RULES` : portée 2 m, mouvement de herse 3 s, réouverture 8 s, nouvel essai 1 s, distance de blocage 2 m) et les bornes du format (`PROP_LIMITS`). `canUse(p, hero, alt, fired, st)` rend `{ok, msg}` en testant dans l'ordre : objet inerte, déjà ouvert, héros non autorisé, événement préalable manquant, altitude insuffisante. `useStep` fait avancer l'action, `herseStep` le mouvement de herse, `herseTop` la hauteur bloquante (0 ouverte, 99 avec `full`), `herseToClose` choisit la herse d'alerte la plus proche, `closeDecision` reporte la fermeture tant qu'un héros est à moins de 2 m, `calmStep` et `reopenDue` comptent le retour au calme.

Format. `level.js` ajoute `L.props` (30 au plus, `cleanProp` : identifiant `evName`, genre, position bornée, herse avec `x2, z2, w, h`, `who`, `lv`, `t`, `st`, `ev`, `opens`, `alert`, `full`, `need`) et `L.heroStarts` (4 au plus, `{k, x, z, locked?, lv?}`), tous deux omis quand ils sont vides, donc les cartes anciennes sortent identiques. Les déclencheurs gagnent `all` (victoire) et `hero` (piège `hurt`). `heroStart(L, i)` et `heroLock(L, i)` lisent `heroStarts`. Validation : erreurs `prop-id-dup`, `prop-opens-unknown`, `hero-start-bad`, `locked-hero-no-key`, `win-unreachable` ; avertissements `prop-closed-forever`, `prop-lv-high`.

Moteur. `main.js` construit les objets dans `buildObjects` (`buildProps`), chaque herse ajoutant une capsule d'obstacle de type `herse` dont le sommet suit `herseTop` ; `stepProps` (avec `updateTriggers`, seulement en jeu) compte le calme, relance la fermeture chaque seconde et rouvre les herses d'alerte. Un clic passe par `propAt` puis `useProp` (contrôle `canUse`, marche vers l'objet) et `stepUse` (progression, annulation, `finishUse`). `unlockHero` est branchée sur la liaison `unlock`. `stepWinAll` et `hurtTrap` portent la victoire à quatre et le piège. Les sauvegardes gardent l'état des objets (`pr`) et des héros enfermés (`lk`, `nt`). Éditeur : outils `prop` et `hstart`, poignées `propend`, rubrique Affichage `prop`.

## Coût de l'alerte, renforts et effets de vision (v2)

`alertcost.js` est pur. Il porte `ALERT_COST` (délai 10 s, 2 renforts, 4 en vie au plus, distance minimale 14 m, rayon de vue 36 m, calme 20 s, nouvel essai 1 s, recherche 8 s, repli 45 s au plus, écart 1,4 m), `COST_OFF_EVENT` (`acte3`), `LANTERN_KINDS` (la baudroie seule) et `SPAWN_LIMIT` (8). `alertCostOf(L)` donne le coût d'un niveau (le champ `alertCost` s'il est présent, sinon vrai dès qu'il y a un point d'apparition), `alertCostNow` y ajoute l'arrêt par `acte3`, et `herseCostNow` dit si les herses d'alerte se ferment (coût non désactivé et pas d'`acte3`). `spawnUsable` et `pickSpawn` choisissent le point utilisable le plus proche du garde alerté (hors de portée de 14 m et hors de vue : `inView` combine le rayon de 36 m et le test de ligne dégagée fourni par le moteur). L'épisode est un petit automate (`createReinf`, `reinfAlert`, `reinfStep`, `reinfStop`) : `idle`, `wait` (10 s), `live` (jusqu'à 20 s de calme). `visionMul` et `pruneFx` portent les effets de vision.

Format. `level.js` ajoute `L.spawns` (8 au plus) et `L.alertCost` (gardé seulement s'il diffère de la valeur automatique), `grp` sur les gardes, les objets et les liaisons `vision`, et le PNJ `lampion` (un seul, champ `hidden`). Validation : avertissements `spawn-bad` (point dans un mur, un danger ou trop près du départ) et `alertcost-no-spawn` (coût actif sans point).

Moteur. `main.js` fait vivre l'épisode dans `stepReinforce` (une fois par image, après `stepProps`) : `detected` programme l'épisode quand un garde, hors renfort et hors sonar de démonstration, passe en alerte ; `spawnReinforcements` crée les baudroies par `spawnGuard`, marquées `hunter`, avec une enquête de 8 s vers `lastSeen` ; `retreatReinforcements` et `stepRetreat` les ramènent au point le plus proche. `stopCost` (événement `acte3`, action `cutcost`) arrête tout et fait rentrer les renforts. `addVision` ajoute un effet (`visionFx`), éteint les lanternes du groupe et `setGuardVision` recalcule cône ou sphère avec le facteur de difficulté. Rien de cela n'est enregistré : un chargement remet les effets et les renforts à zéro et restitue `acte3` depuis les événements partis. Les points d'apparition n'ont pas de représentation 3D en jeu, seulement dans l'éditeur.

## Compétences des héros (v2)

`skills.js` est pur. `SKILLS` donne à chaque héros sa compétence (nom, recharge, façon de viser : `dir`, `point` ou `self`), `SKILL_RULES` les chiffres (élan 10 m en 0,8 s, claquement à 6 m et 25 m, nuage 6 m et 8 s, leurre 10 m et 6 s, pas de sondage de l'élan 0,25 m, marge devant un obstacle 5 cm). `canCast` refuse un héros capturé, blessé, mort ou enfermé et pendant la recharge ; `cdStep` et `cdFrac` font avancer la recharge et remplissent l'anneau ; `aimPoint` calcule le point visé (distance fixe pour `dir`, ramené à 10 m pour `point`) ; `dashAdvance` donne la longueur de l'élan à chaque pas ; `inkOn` dit si un point est dans un nuage encore actif ; `pruneTimed` retire les effets finis. L'action de touche s'appelle `skill` dans `keymap.js` (E par défaut).

Moteur. `main.js` : `useSkill(i)` vérifie (`canCast`, pause) puis lance l'Encre tout de suite ou ouvre la visée (`aim`, curseur en croix) ; le clic suivant arrive dans `onTap`, qui appelle `castSkill(i, point)`, ou Échap annule (`cancelAim`). `castSkill` exécute l'effet et démarre la recharge `h.cd`, que la boucle des héros fait avancer avec le temps de jeu. L'élan est un état `h.dash` que `stepDash` fait avancer par pas de 0,25 m en s'arrêtant devant la falaise (`WALK.walk`), une zone dangereuse (`inHazard`) ou un obstacle de sa hauteur (`blocksAt`, `pushOut`) ; il n'émet aucun bruit (pas de `run`). Le Fracas appelle `emitNoise` (rayon `NOISE.loud`). Les nuages (`INK`) aveuglent : un garde dedans saute le test de vue (`sight`). Les leurres (`DECOYS`) sont testés avec `sightAt`, noyau de `sight` pour un point quelconque : un garde calme qui voit un leurre pas encore examiné reçoit une enquête marquée `src: 'mirage'`, annulée à la disparition du leurre. `stepSkills` anime et retire les effets. Rien de cela n'est enregistré : un chargement remet les recharges et les effets à zéro. `ui.js` construit la pastille de compétence de chaque puce (`.sk`, anneau en dégradé conique réglé par `--p`) et l'anneau de secours (`.rg`, réglé par `--r`) ; `updateSkillChip` les met à jour à chaque image.

## Scènes figées et mission 1 (v2)

`cinema.js` est pur. `CINEMA` donne la durée d'une carte-titre (4 s), le trajet de la caméra entre deux points (1,2 s), le séjour minimal (3 s) et le plafond de 6 points. `sceneKind` classe une scène (`card`, `cam` ou `talk`), `cinemaStart` et `cinemaStep(c, dt, skip)` font avancer une lecture et renvoient la position voulue de la caméra (trajet doux, séjour allongé quand les répliques sont longues), `createQueue` et `busy` tiennent la file. Format : `level.js` garde sur une scène `card: true` ou `cam` (6 points au plus, bornés à la carte), omis quand vides ; une zone `msg` garde `all` et `hero`.

Moteur. `playScene` envoie les scènes `talk` à la boîte de dialogue et les autres dans la file `CIN`. `cinemaTick(rdt)` tourne avant la simulation à chaque image : il démarre la scène suivante, affiche la carte (`#card`) ou pilote `camS.tx` et `camS.tz`, et rend la main à la fin. Tant qu'une scène est en cours, `dt` de la simulation vaut zéro, `cinemaDeny` refuse les ordres, les actions d'objet, les compétences et les clics, la vue ne se déplace pas, et `takeSnapshot` refuse. Entrée (action `skip`) ou un clic sur la carte passe la scène. `endMission` attend la fin de la file (`endAfter`), ce qui laisse jouer l'épilogue de la mission 1 avant l'écran de statistiques. `startMission` émet l'événement `debut`.

`mission1.js` est pur et ne dépend de rien : `bagneData()` renvoie les objets bruts (6 murs épais, piliers des murs fins posés par `pillarLine` avec leurs portes, pilier du phare, huit têtes de corail, 9 baudroies, 4 globes, 1 sonar, 5 PNJ dont Lampion caché, 16 objets interactifs, 17 zones, 22 scènes, 27 liaisons, 4 départs, 2 points d'apparition). `level.js` l'importe, le pose sur un niveau vide et le normalise (`bagne()`, entrée `bagne` de `BUILTIN_LEVELS`) ; `ui.js` le range dans le menu Cartes. Constantes : `WINDOWS` (fenêtres de traversée, hypothèses), `LIGHT_FX` (treuil et lampe), `BAGNE_ROUTE_SPEC` (tracé de l'annexe, 318 m, non praticable) et `BAGNE_ROUTE` (tracé praticable, 365 m).

`scenarios1.js` (pur) fournit les 11 scénarios Debug de la mission 1 sous forme de triplets nom, fonction, résultat attendu. `debug.js` les ajoute aux 15 d'origine et écrit le résultat attendu sous chaque réponse ; `tests/scenarios1.test.js` les lance sous Node avec des héros de test.

## Ordres en pause et lancement synchronisé (v2)

`orders.js` est pur. `ORDERS` fixe trois ordres au plus par héros dont une seule compétence ; un ordre est `{k:'move', x, z, run}` ou `{k:'skill', x, z}` (x et z nuls pour l'Encre), remis en forme par `cleanOrder`. `enqueue` met un ordre dans la file d'un héros (refus : héros inconnu, ordre invalide, file pleine, deuxième compétence), `clearHero` et `clearAll` vident, `takeNext` rend le suivant, `markers` numérote les ordres en file de 1 à 3 pour chaque héros, `launch(files, t)` retire le premier ordre de chaque file et les date tous du même instant `t`, `startGap` mesure l'écart de départ.

Moteur. `main.js` tient les files (`ORD`), les marqueurs (sprites numérotés, `refreshOrderMarkers`) et l'étiquette de pause (`updatePauseTag`). En pause (vitesse 0, partie en cours), `onTap` et `castSkill` appellent `queueOrder` au lieu de refuser ; les autres actions (monter, descendre, objets) restent refusées. `setSpeed` appelle `launchOrders` quand on quitte la pause : `launch` date tous les premiers ordres du même `T`, `startOrder` les exécute dans la même image (`orderMove`, ou `castSkill` avec le drapeau `queued`), et `lastLaunch` garde l'instant et l'écart pour les tests. `stepOrders`, après la boucle des héros, fait partir le suivant quand un héros n'a plus ni déplacement, ni élan, ni action d'objet ; un héros qui n'est plus libre perd sa file. Les touches `launch` (L) et `clearOrders` (Retour arrière) sont des actions de `keymap.js`. `resetMission` vide les files ; la sauvegarde ne les enregistre pas.

## Brouillard de vision, mode attaque, coraux dangereux

Trois mécanismes de jeu ajoutés ensemble, tous réglables dans le panneau Debug (F9, section Options) pour les deux premiers.

Brouillard de vision. Les règles pures sont dans `rules.js` : `fowLight(seers, x, z)` donne la clarté d'un point (1 près d'un héros, `FOW_DARK` au delà de `FOW_R`, dégradé entre les deux), `fowVisible` dit si un garde se voit (en alerte, toujours). Le rendu passe par les shaders : `installFow()` de `materials.js` remplace au chargement les chunks `fog_*` de Three.js (varying `vFowP` calculé dans le vertex shader, assombrissement dans le fragment shader) et branche un seul tableau d'uniformes partagé, `uFow`, dans chaque matériau qui a un brouillard. Les matériaux n'ont donc pas à être modifiés un par un, et `main.js` (`stepFow`) n'écrit que ce tableau chaque image. Les maillages sans brouillard (rayons de lumière) restent clairs : limite connue. Le brouillard ne change aucune détection.

Capture, blessure et secours (v2). Les règles pures sont dans `rules.js` : `CAPTURE` (3 m, secours 1,5 m et 3 s, défaite 1,8 s), `attackMode` (`off`, `capture`, `mort`), `isFree` (le seul test qui dit qu'un héros se sélectionne, se commande, est vu, secourt et compte pour ne pas perdre ; il remplace les `!h.dead` de `main.js`), `canCapture`, `canRescue`, `rescueStep` et `defeatStep`. Chaque héros porte `state` (`free`, `captured`, `wounded`), `rescueT` (temps de secours) et `alSeen` (vu récemment par un garde en alerte) ; `dead` ne sert plus qu'au mode Debug mort et aux plantes-poissons. Dans la boucle des gardes, un garde en alerte qui voit un héros libre appelle `startAttack` pour le plus proche à 3 m ou moins (`canCapture`). `startAttack(e, h)` de `main.js` marque le héros capturé (mort en mode mort) et lance l'attaque du garde, sauf pour la baleine, les méduses sonars et les gardes de démonstration (`game.attack` vaut `off` : tout le mode est coupé). À la fin de la boucle, `endAttack` fait du héros un blessé sur place, ou le ramène au départ (`returnToStart`, alertes retombées) s'il est le seul héros de l'équipe. `stepRescue` remplit l'anneau de secours (`rescueTex`, sprite `rescueS`) et appelle `reviveHero`. La défaite passe par `defeatStep` (suspendue pendant l'alarme scriptée, `alarmT > 0`, et tant qu'une attaque ou une embuscade court). L'option du panneau Debug s'enregistre avec les réglages (`opts.attack`, un ancien booléen est traduit : vrai donne capture, faux désactivé). `stepAttacks` fait avancer deux phases : l'approche du garde (`APPROACH_T`), pendant laquelle il rejoint la hauteur du héros (`biteHeight` de `attack.js` donne la hauteur cible, `e.dy` le décalage vertical par rapport à son niveau, qui se résorbe après la morsure ; c'est le garde qui descend ou monte, jamais le héros), puis la morsure sur la chronologie de `attack.js` (`attackPose` pour le garde, `victimState` et `placeVictim` pour le héros : tiré vers la gueule, lâché, flottant ventre en l'air, sa taille ne change jamais). Un héros mort, capturé ou blessé est ignoré partout (ordres, sélection, repérage, objectif) et sa pastille passe à Mort, Capturé ou Blessé. Quand plus aucun héros n'est libre depuis 1,8 s et qu'aucune attaque ne court, `defeat()` affiche l'écran de fin en défaite (`renderEnd` avec `won: false`, titre Équipe hors de combat, ou Équipe dévorée si un héros est mort). Sans le mode attaque, `startAttack` ne fait rien et le repérage ne déclenche que l'alerte.

Baleine au ciel. `species.js` marque la baleine `sky`. `guardY` la place à `SKY_Y` (60 m, plus haut que les falaises de 46 m) et `guardSphere` lui garde son rayon sans portée au sol : elle ne voit personne. `validateLevel` ne contrôle ses points de passage que contre les bords de la carte.

Coraux dangereux. Une tête de corail (`bommie`) peut porter `hz`, le rayon d'une zone interdite (2 à 16 m ; absent pour un corail ordinaire, ce qui garde intacte la sortie des anciens niveaux). `level.js` fournit `hazardsOf`, `inHazard`, `outOfHazards` (repousse un point au bord) et `detour` (contourne les cercles : recherche A* sur une grille de 1,5 m puis lissage en lignes droites, qui tient aussi quand plusieurs zones se touchent). `main.js` bâtit pour chaque zone un anneau et un disque qui suivent le relief, avec des matériaux pulsés partagés, repousse les héros qui s'y trouvent et passe chaque ordre de déplacement par `outOfHazards` puis `detour`. `reachability` traite les zones comme des obstacles et `validateLevel` signale `hazard-start` (départ à moins de 3,5 m) et `hazard-goal` (objectif dans une zone). `plan.js` les dessine en rouge, l'éditeur les pose depuis la palette Objets.

Plantes-poissons. `ambush.js` (pur) décrit l'embuscade : `ambushTarget(zone, proies)` choisit la proie la plus proche du centre parmi celles à moins de `AMBUSH.reach` (0,8 m) du bord, `ambushSpot` place la base de la tige à `AMBUSH.stage` (3,4 m) de la proie vers le centre, `ambushPhase(t)` donne la sortie du sol (`up`) et la progression `p` de la morsure sur la chronologie de `attack.js` (`attackPose`, `victimState`, `placeVictim`). `main.js` (`startAmbush`, `stepAmbush`, `clearAmbushes`) crée la créature `makeLurker` de `creatures.js`, tue le héros (même état que `startAttack`, avec `h.atk = {t}` pour que la boucle des héros ne le déplace pas) ou fige puis cache le PNJ (`n.amb`, `n.eaten`, rendus à `resetMission`). Les marges de contournement des ordres sont `AMBUSH.reach + 0.5`. La défaite attend la fin des embuscades en cours. Le sol de la zone est un disque sombre (mélange normal) et l'anneau rouge terni ; `hazardZone` ne dessine pas les parties recouvertes par une autre zone, ce qui donne le contour de l'union.

Variétés de corail et reconstruction rapide. `CORAL` de `level.js` décrit les six formes (`k` optionnel sur un `bommie`, absent pour la tête) et `coralRadius`. `buildObjects` de `main.js` crée une `InstancedMesh` par forme et par famille (corail ou dangereux ; `userData.cat` sert à l'affichage de l'éditeur : `editView`, `applyEditView`) et range tout ce qu'il ajoute dans `objParts`. `rebuildObjects(L)` retire seulement ces objets et les reconstruit : l'éditeur l'appelle (`afterChange` de `editor.js`) quand seuls les objets ont changé depuis la dernière reconstruction complète (`ed.baseStr`). La mini carte est reconstruite à la demande (`ensureMini`).

Relief infranchissable. Une bosse `[x, z, r, h, 1]` (5e valeur optionnelle, gardée seulement si `h > 0`, sinon le format à 4 valeurs reste identique) ajoute à `hazardsOf` un cercle `{x, z, r, o: -1, b}` couvrant tout le relief : détour, repoussement, accessibilité et validation s'appliquent sans autre code. `reliefCorals(L)` (pure, déterministe, plafonnée à `RELIEF_CORALS_MAX`) fournit les têtes de corail rouges de décor, que `main.js` ajoute aux `bommie` instanciés ; elles ne font pas partie de `L.objects` et ne sont pas enregistrées. L'éditeur règle le type par la valeur `imp` du pinceau Relief et par le champ Type d'un relief sélectionné.

Autres ajouts. Clic molette : en mission seulement (dans l'éditeur le bouton central garde son rôle de déplacement de la vue), `main.js` suit le glissé du bouton central (`rotDrag`, `ROT_PX` radians par pixel) et déplace `camS.yaw` et `camS.yawT`, en plus des boutons de 90 degrés. Redescente automatique : `stepAlt` de `rules.js` (vitesse constante `DESCENT_SPEED`, la plongée manuelle reste exponentielle). Reflets des vagues : l'uniforme `uCaus` est multiplié par l'option `caus` (0 à 1, 0,4 par défaut). PNJ dans l'éditeur : élément `npc` de `editor.js`, avec sa trajectoire visible à la sélection (`api.npcPos` donne la position vivante).

## Sauvegardes de partie et case Ennemi

`saves.js` (pur) définit l'instantané, le valide (`cleanSnapshot` : champs connus, nombres bornés, listes plafonnées, vignette limitée à 40 000 caractères ; v2 : recharge et action en cours de chaque héros, épisode de renforts `rf`, renforts en vie `hn`, effets de vision `vf`, répliques en attente `dl`, tous facultatifs, donc une sauvegarde d'avant la v2 se charge ; les cartes intégrées sont reconnues par `BUILTIN_LEVELS`) et gère les onze emplacements dans `store.js` sous la clé `saves`. `main.js` prend l'instantané (`takeSnapshot`, `saveGame`) et le rejoue (`loadGame`) : le niveau est rechargé si besoin (`ensureLevel` pour une carte fournie ou générée, `loadLevel` pour un niveau embarqué, repéré par `loadedKey === 'save'` que `toMenu` remet à zéro), puis `resetMission` repart d'un état propre sur lequel on pose héros, gardes (par ordre de création, en vérifiant l'espèce), PNJ (par rang dans le niveau), déclencheurs, alarme et caméra. La vignette est copiée du canvas à l'image suivante (`thumbFor`, `attachThumb`) parce que le canvas WebGL n'est lisible que juste après le rendu. Les touches F6 et F7 sont des actions de `keymap.js` traitées avant le filtre sur l'état de jeu.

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
| Dans le jeu | panneau Debug (F9), 26 scénarios (15 d'origine, 11 de la mission 1) | bouton Lancer les tests automatiques, ou `__sea.runTests()` |
| Bout en bout | `e2e/*.e2e.mjs` (playwright-core, Chrome installé) | `npm run e2e` |

Les tests de bout en bout utilisent l'objet `window.__sea`, qui expose l'état du jeu et quelques commandes. Sans carte graphique : `E2E_SOFTWARE_GL=1`, et les images par seconde ne veulent alors rien dire.
