# Bas Fonds

Bas Fonds est un prototype de jeu de tactique et d'infiltration en temps réel, dans l'esprit de Desperados III et Shadow Tactics, sous la mer. Dépôt : https://github.com/lebenoarali1/bas-fonds. Ce dépôt sert à tester et déboguer toutes les mécaniques avant d'écrire le moindre scénario. Rendu en 3D avec Three.js, souris et clavier, aucun fichier image ou son : tout est généré par le code.

## Prérequis

1. Node.js 20 ou plus récent (nodejs.org)
2. Google Chrome ou Edge récent
3. Visual Studio Code, avec les extensions proposées à l'ouverture du dossier (facultatif)

## Démarrer

```
npm install
npm run dev
```

Ouvrir http://localhost:5173. Le serveur reconstruit le jeu à chaque enregistrement d'un fichier de `src/` et recharge la page seul. Dans VS Code : touche F5 pour ouvrir Chrome sur le serveur, ou menu Terminal puis Exécuter la tâche.

## Commandes npm

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Serveur local avec rechargement automatique |
| `npm run build` | Produit `dist/index.html`, une page unique et autonome (environ 840 Ko) |
| `npm run typecheck` | Vérifie les types écrits en JSDoc avec TypeScript (aucun fichier à compiler, 0 erreur attendue) |
| `npm test` | Tests unitaires des règles, des touches, des réglages, des niveaux, de leur générateur et du catalogue des espèces (rapides, sans navigateur) |
| `npm run check` | Types, tests unitaires puis construction : à lancer avant chaque envoi sur GitHub |
| `npm run e2e` | Construit puis pilote Chrome : parcours des menus, pause, touches, détection, fin de mission, scénarios de debug, éditeur de niveaux, grottes, univers sonore (mesures hors ligne), contours et zones, atelier des personnages |

Pour `npm run e2e`, Chrome doit être installé. Les réglages passent par des options, valables sous Windows comme ailleurs : `npm run e2e -- caves audio` ne lance que ces deux fichiers, `npm run e2e:headed` (ou `-- --headed`) affiche la fenêtre de Chrome, `-- --software-gl` sert sur une machine sans carte graphique (serveur, conteneur : les images par seconde ne veulent alors rien dire), `-- --chrome "chemin"` désigne un Chrome précis. Les variables `E2E_SOFTWARE_GL`, `E2E_HEADED` et `CHROME_PATH` restent lues, ce qui sert à la CI.

## Structure

```
src/main.js          moteur : scène, monde, héros, gardes, PNJ, caméra, rendu, boucle de jeu
src/rules.js         règles pures : niveaux d'altitude, cônes, sphères, difficulté, temps
src/level.js         niveau en données (JSON), générateur à graine, falaises, failles et grottes à salles, zone praticable, validation, accessibilité
src/species.js       catalogue des espèces : rôle, taille, animations, niveau fixe, règle des ombres
src/creatures.js     modèles 3D et animations de toutes les créatures
src/materials.js     matériaux et shaders : peau texturée, caustiques, balancement, halos, brouillard de vision
src/textures.js      textures procédurales (sable, roche, écailles, rayures)
src/geom.js          déformation de formes pour les rochers et les piliers
src/highlight.js     contours lumineux des PNJ (touche H)
src/viewer.js        atelier des personnages : visionneuse sur fond noir
src/ambush.js        embuscade des coraux dangereux : déclenchement, point de surgissement, chronologie (plante-poisson)
src/attack.js        chronologie de l'attaque des gardes (gueule, élan, déglutition, proie) et pose du héros dévoré (tiré vers la gueule, lâché, ventre en l'air)
src/plan.js          plan d'une carte en image PNG (export de l'éditeur)
src/postfx.js        grain et aberration chromatique (monde et atelier)
src/editor.js        éditeur de niveaux : outils, annuler et rétablir, grille, patrouilles, fichiers
src/levels-store.js  niveaux enregistrés dans le navigateur
src/saves.js         sauvegardes de partie : instantané validé, dix emplacements et une sauvegarde rapide dans le navigateur
src/store.js         réglages enregistrés dans le navigateur (localStorage)
src/chars.js         caractéristiques des personnages réglables dans l'atelier (couleur, vitesse, taille, vision, altitude), bornes et enregistrement
src/keymap.js        actions, touches par défaut, réaffectation, libellés
src/ui.js            écrans, barre des héros, journal, menu de qualité, écran Cartes et éditeur, atelier
src/debug.js         panneau de debug et scénarios automatiques dans le jeu
src/audio.js         univers sonore généré (Web Audio) : ambiances de récif et de grotte, sons placés, musique de tension
src/math.js          fonctions mathématiques communes
src/dom.js           création d'éléments HTML et sélecteur
src/shell.html       page, styles et conteneurs
scripts/             build.mjs (esbuild) et dev.mjs (serveur)
tests/               tests unitaires (node:test)
e2e/                 tests de bout en bout (playwright-core)
```

Les règles de détection vivent dans `rules.js` et sont utilisées à la fois par le jeu et par les tests : ce qui est testé est ce qui tourne. Le détail des modules, des dépendances et des conventions est dans `ARCHITECTURE.md`, la façon de contribuer dans `CONTRIBUTING.md`.

## Règles du jeu de test

* Chaque garde a un niveau de 0 à 4. Un niveau d'altitude vaut 8 m de hauteur : le niveau 4 est à 32 m du fond. La caméra suit en partie la hauteur du héros sélectionné.
* Niveau 0 : cône de vision qui ne voit que le niveau 0. Niveau 1 : cône qui voit les niveaux 0 et 1. Niveaux 2 à 4 : sphère de vision en 3D, dont le rayon est au moins l'altitude plus 4 pour toujours toucher le sol.
* Espace : monter d'un niveau, dans la limite du héros (Murène 4, Calamar 3, Seiche 2, Crabe 1). B : redescendre. La redescente est automatique après 8 secondes, sauf pour la Murène, seul poisson ; elle est lente et régulière (3 m par seconde, `DESCENT_SPEED`), alors que la plongée voulue reste vive.
* La Seiche immobile est camouflée : aucun garde ne la voit.
* Les sonars (méduses) voient les niveaux 0 et 1 dans un disque.
* Les zones de vision (cônes, sphères, disque des sonars) sont masquées par défaut : clic sur un garde pour afficher la sienne, V pour toutes, et elles restent visibles dans l'éditeur. Les PNJ neutres (tortues, raies, hippocampes) ont aussi un cône, purement visuel : ils ne détectent rien.
* La baleine est un très grand animal (environ 34 m) qui nage au dessus des falaises, à 60 m du fond (`SKY_Y`), hors de l'échelle des niveaux : décor vivant, elle ne détecte personne et son parcours peut survoler les falaises (il doit rester dans la carte). Elle est dans le Grand récif, dans les cartes générées à 6 gardes ou plus, et disponible dans l'éditeur.
* Mode attaque (actif par défaut, désactivable dans le panneau Debug) : un héros repéré par un garde est dévoré. Le garde vient à lui en descendant ou en montant à sa hauteur (le héros ne bouge pas en altitude), la proie se débat puis reste flottante ventre en l'air (pastille Mort, plus d'ordre possible) ; quand toute l'équipe est morte, la mission est perdue (écran Équipe dévorée). Sans ce mode, un héros repéré déclenche seulement l'alerte, comme avant. La baleine, les sonars et les gardes de démonstration n'attaquent pas.
* Brouillard de vision (actif par défaut, désactivable dans le panneau Debug) : le décor s'assombrit au delà de 36 m des héros (`FOW_R`, jusqu'à 14 % de clarté, `FOW_DARK`) et les gardes hors de vue sont cachés, sauf ceux en alerte. Il est calculé dans les shaders du décor (`installFow` de `materials.js`) et ne touche à aucune règle de détection.
* Coraux dangereux : une tête de corail peut porter une zone dangereuse (`hz`, rayon de 2 à 16 m, anneau rouge pulsé au sol). Les héros ne peuvent pas y entrer : un ordre qui la traverse est contourné (`detour` de `level.js`), un ordre vers l'intérieur s'arrête au bord, et un héros qui s'y trouve est repoussé. Les gardes ne sont pas gênés. La validation refuse un départ à moins de 3,5 m d'une zone ou un objectif dedans, et l'accessibilité de l'épave tient compte des zones. Chaque zone est gardée par une plante-poisson (mi-végétale, mi-poisson, couleurs ternes, sol vaseux et sombre) : dès qu'un héros ou un PNJ passe à moins de 0,8 m du bord, elle jaillit du sol entre la proie et le centre, mord (même chronologie que les gardes) puis rentre sous terre ; le héros est mort, le PNJ est dévoré, et la zone se repose 6 s. Les ordres des héros gardent 1,8 m de marge, donc seul un héros poussé au contact du bord est mordu. Les zones qui se recouvrent sont permises : leur contour est celui de l'ensemble.
* Relief infranchissable : une bosse peut être déclarée infranchissable (5e valeur `1` de `terrain.bumps`, seulement pour un relief en hauteur). Toute sa surface au sol devient une zone dangereuse au même régime que les coraux dangereux (contournement, repoussement, validation), et le jeu la couvre de coraux rouges décoratifs (`reliefCorals`, déterministes, jamais enregistrés dans le fichier). L'éditeur propose, dans l'outil Relief en mode Monter, le type Franchissable ou Infranchissable, modifiable ensuite sur un relief posé depuis la sélection (champ Type). Le plan exporté le dessine en rouge hachuré.
* Toute créature plus grande que la raie (8,1 m) projette au sol une grande ombre allongée : requin, homard, baleine et manta. Cette ombre est visuelle, elle ne change aucune règle.
* Difficulté : facile réduit les champs de vision de 20 %, difficile les agrandit de 25 %. Elle se règle dans le panneau Debug (F9, section Options) ; Normal par défaut.
* Objectif : amener un héros à l'épave.

## Travailler sur PC avec Claude

Deux façons de travailler avec Claude sur le même dépôt, qui se complètent : Claude Code dans VS Code, sur le PC, et Claude dans l'application de discussion, qui clone le dépôt GitHub. Le dépôt est la seule source de vérité : toujours `git pull` avant de commencer, commit à la fin, push quand on est content, et l'autre côté retrouve le travail.

1. Cloner le dépôt, puis `npm install` (une fois) et `npm run dev` : le jeu s'ouvre sur http://localhost:5173 et se recharge à chaque enregistrement.
2. Ouvrir le dossier dans VS Code et accepter les extensions proposées, dont Claude Code. Se connecter avec son compte Claude, puis ouvrir le panneau Claude Code (icône en haut à droite, ou la commande Claude Code dans la palette).
3. Claude Code lit seul `CLAUDE.md` à la racine : commandes, conventions, pièges connus, façon de travailler. Les réglages de `.claude/settings.json` lui évitent de redemander l'accord pour les commandes `npm run` et la lecture de l'état git, et bloquent `git push --force` et `git reset --hard`.
4. Tâches VS Code (menu Terminal, Exécuter la tâche) : serveur de développement, construction, types, tests, vérification complète, tests de bout en bout avec fenêtre visible.
5. Avant un commit : `npm run check`. Quand on touche au rendu, aux menus, à l'éditeur ou au son : `npm run e2e -- <nom>` sur le fichier concerné, par exemple `caves`, `editor`, `audio`.

Ce qu'un PC apporte et que le serveur de test n'a pas : une vraie carte graphique (les images par seconde du coin de l'écran deviennent vraies) et des haut parleurs (le son se juge enfin à l'oreille, panneau Debug F9, section Sons).

## Commandes par défaut

Souris : clic pour marcher, double clic pour courir, clic sur un garde pour afficher ou masquer sa zone, glisser, flèches du clavier ou minicarte pour déplacer la vue (les flèches suivent l'orientation de la caméra, plus vite quand elle est loin, et ne font rien en pause ni dans l'éditeur), molette pour le zoom, clic molette (bouton central) et glisser pour pivoter la caméra en mission, en plus des deux boutons de rotation de 90 degrés (dans l'éditeur, le bouton central déplace toujours la vue).

Clavier, modifiable dans Commandes : Espace monter, B redescendre, 0 pause, 1 2 3 vitesses, moins et plus zoom, V toutes les zones, H contours des PNJ (gardes en orange, PNJ neutres en cyan, plus sombres derrière le décor), Tab héros suivant, F1 à F4 héros 1 à 4, F6 sauvegarde rapide, F7 chargement rapide, F9 debug, M son. Échap ouvre le menu de pause.

## Sauvegardes

Dix emplacements numérotés plus une sauvegarde rapide (F6 pour écrire, F7 pour recharger, en jeu comme en pause ; F7 marche aussi depuis le titre). Le menu de pause propose Sauvegarder et charger : chaque emplacement montre une vignette, la carte, la date, le temps de jeu, les héros vivants, les alertes et la difficulté ; écraser et supprimer demandent une seconde confirmation. Le titre propose Continuer (la sauvegarde la plus récente) et Charger une partie. Une sauvegarde garde le niveau (carte fournie, carte générée par sa graine, ou niveau complet pour une carte de l'éditeur ou enregistrée), la difficulté, la vitesse, le temps, les alertes, les héros (position, ordres en cours, altitude, morts), les gardes (position, parcours, alerte), les PNJ, les zones de déclenchement, l'alarme et la caméra. Elle est refusée pendant une attaque, après la fin de mission et quand plus aucun héros n'est vivant. Les données sont dans le navigateur (clé `sls.saves`, un seul objet), validées à chaque lecture : un instantané abîmé devient un emplacement vide. Si les réglages de l'atelier ont changé depuis (case Ennemi, par exemple), les personnages qui ne correspondent plus repartent de leur point de départ et le journal l'indique.

## Atelier des personnages

Quand la proie est recrachée, une bulle verte « Beurk ! » apparaît au dessus de la gueule et le son `beurk` se joue.

Menu, Atelier des personnages : un héros, un garde, un PNJ ou une créature d'ambiance seul sur fond noir, comme un écran de chargement. Glisser pour tourner autour, molette pour zoomer, rotation lente automatique activable, choix de l'animation (nage, repos, alerte, camouflage, attaque selon l'espèce) et bouton Pause pour figer une pose. L'attaque existe pour la baudroie, le requin, le homard, le poisson-globe et la baleine : le garde dévore un héros au choix (rangée Proie), qui est attiré vers la gueule, se débat, est avalé puis reparaît pour la boucle de 4,2 s. Dans l'atelier l'attaque est purement visuelle ; en jeu, elle s'enclenche quand un héros est repéré (mode attaque, voir les règles). Les personnages se rangent en deux groupes : Héros, puis PNJ, gardes et faune. Le bouton Retour au menu est en tête du panneau, en bleu et toujours visible. Pour les gardes, les sonars et les PNJ neutres, la case Ennemi décide s'ils s'en prennent aux héros : décochée, la créature ignore les héros (ni détection ni morsure, pas de cône) ; cochée sur un PNJ, il devient un garde qui suit sa trajectoire, détecte et attaque (par défaut cochée pour les gardes et les sonars, décochée pour les PNJ). Le réglage vaut pour toutes les cartes et s'applique au chargement de la carte. Section Caractéristiques : couleur, vitesse de déplacement (héros et gardes mobiles), taille, portée de vision (gardes) et altitude maximale (héros) se règlent avec des curseurs et un sélecteur de couleur, et la visionneuse montre le résultat aussitôt. Enregistrer garde les réglages dans le navigateur (clé `sls.chars`) et le jeu les applique : aux héros tout de suite, aux gardes, sonars et PNJ au prochain chargement de la carte. Annuler revient aux valeurs enregistrées, Valeurs d'origine remet le catalogue (à enregistrer aussi). Les bornes sont dans `TRAITS` de `src/chars.js`. Les boutons de qualité de l'atelier changent le niveau de qualité du jeu (détail des modèles, textures, ombres, bloom, grain, résolution) ; la qualité d'avant est rétablie en quittant l'atelier. Les tailles du catalogue (`src/species.js`) sont mesurées sur les modèles et contrôlées par `e2e/viewer.e2e.mjs`.

## Niveaux, carte générée et éditeur

Un niveau est un fichier JSON (format `sls-level`, version 1) : taille, graine du décor, relief, canyon et sa profondeur, failles de falaise, zones de décor, obstacles posés, cheminées, ennemis avec leur patrouille et leur niveau d'altitude, sonars, personnages neutres, départ, objectif et déclencheurs. Le Grand récif est le niveau d'origine, décrit dans `defaultLevel()` de `src/level.js`.

Les bords de la carte sont des falaises infranchissables (46 m de haut) : aucun héros ne les franchit, à aucune altitude. Les failles percent la falaise : chacune est un couloir droit, de 4 à 10 m de large et 10 à 40 m de long, qui finit en chambre ronde où l'on peut se promener, avec une cheminée et un message. La zone praticable est le carré de la carte plus ces failles, et les ordres de déplacement passent par la bouche de la faille. Le canyon est plus profond au passage (2 à 14 m, réglable). Un niveau compte 8 failles au plus.

Grottes : la falaise n'est plus forcément un carré. Un niveau peut décrire une grotte faite de salles ovales reliées par des passages (`terrain.cave`, format ci dessous), et le carré disparaît : la zone praticable est l'union des salles et des passages, tout le reste est roche. Une salle est `[x, z, rayon le long, rayon en travers, lacet]` (rayons de 10 à 60 m), un passage est `[x1, z1, x2, z2, largeur]` (6 à 18 m). Une grotte peut s'ouvrir sur la mer par des bouches (`terrain.cave.mouths`, `[x, z, lacet, largeur]`, 8 à 30 m) : une bouche est posée sur un bord de la carte, la falaise s'y ouvre sur un couloir qui s'évase vers le large, et un passage ordinaire la relie à la grotte. Les héros vont jusqu'au bord de la carte mais pas au delà. La bouche la plus proche du départ est l'Entrée, celle la plus proche de l'épave est la Sortie (rôles déduits, non enregistrés), et atteindre l'épave à la sortie finit la mission. Un niveau compte 12 salles, 16 passages et 4 bouches au plus. Les gardes ne voient pas à travers la roche, les ordres de déplacement suivent les passages, les sons se tamisent derrière la roche, et l'ambiance (lumière plus sombre, brouillard plus serré, faune dans les salles) change avec la carte. Un niveau sans salle reste un carré, comme avant. La Grande grotte est la carte intégrée qui illustre le format : huit salles, dix passages dont un raccourci étroit gardé par un requin, une entrée à l'ouest où l'équipe démarre et une sortie au sud où repose l'épave, un canyon dans la grande nef, seize gardes, trois sonars. Les cartes générées en grotte reçoivent aussi une entrée et une sortie, sur deux bords opposés.

Menu, Cartes et éditeur : trois rubriques. Cartes : choisir Grand récif, Grande grotte ou une carte enregistrée (aperçu et bilan de validation), puis Jouer cette carte, Modifier cette carte (une carte enregistrée se modifie sur place) ou Modifier une copie (une carte d'origine ou générée s'ouvre en copie), Nouvelle carte vierge, Supprimer. Génération : une carte tirée d'une graine, d'une taille (140, 180 ou 220 m), de la densité d'obstacles, du nombre d'ennemis, des zones de décor, du canyon, des failles, et de sa forme (carré ou grotte à salles). Importer et exporter : importer un fichier (carte seule ou lot), exporter la carte choisie, exporter toutes les cartes. L'équipe de départ se règle dans l'éditeur (panneau Niveau, quatre cases, au moins un héros ; champ `team` du niveau, absent quand les quatre héros sont là) et la difficulté dans le panneau Debug.

Éditeur de niveau (boutons Nouvelle carte vierge ou Modifier de l'écran Cartes et éditeur). Souris : clic gauche pour l'outil, glisser pour déplacer, clic droit ou milieu et glisser pour déplacer la vue, molette pour le zoom. Outils 1 à 8 : sélection, relief (monter en franchissable ou infranchissable, creuser, effacer, canyon avec sa profondeur, faille, salle, passage, bouche), objets (pilier, corail, corail dangereux avec son rayon de zone, arche, cheminée), zones de décor, ennemis et PNJ, patrouille, départ et objectif, déclencheurs. Les PNJ neutres (tortue, raie, hippocampe) se posent avec l'outil Ennemis et PNJ : en mode Sélection, un clic sur un PNJ affiche sa trajectoire, dont chaque point se déplace (Maj et glisser pour déplacer toute la trajectoire), et l'outil Patrouille ajoute des points. Clavier : Ctrl Z et Ctrl Y annuler et rétablir, Ctrl D dupliquer, Suppr supprimer, R tourner, plus et moins pour la taille, G grille, Maj et flèches pour déplacer d'un pas, Alt pendant un clic pour désactiver l'aimantation, Ctrl S enregistrer, Ctrl Entrée tester. Le bouton Tester lance la mission dans la carte en cours, et le menu pause ou l'écran de fin propose Retour à l'éditeur. Un niveau avec une erreur ne se lance pas. Grottes dans l'éditeur : le panneau Niveau bascule la carte entre Carré et Grotte à salles (passer en grotte crée trois salles reliées, annulable). En relief, le mode Salle pose une salle ovale d'un clic, le mode Passage relie deux salles en deux clics, le mode Bouche perce une ouverture sur la mer d'un clic près d'un bord, avec son passage vers la salle la plus proche ; la sélection règle les rayons, la direction et la largeur (une bouche se règle en position le long du bord et en largeur, passer en grotte crée une entrée à gauche et une sortie à droite). Déplacer une salle entraîne les passages attachés à son centre, la supprimer supprime aussi ses passages.

Affichage de l'éditeur (panneau de gauche) : calques Patrouilles, Zones de décor, Relief et canyon, Déclencheurs ; cases Héros, PNJ, Gardes, Coraux, Coraux dangereux, Piliers, Arches pour alléger la vue ; niveau de qualité. Corail : six formes (tête, branchu, table, cerveau, éventail, orgue), tirées au hasard par défaut (Varié) ou fixées dans l'outil Objets, réglables dans les propriétés ; les objets peuvent se superposer. Annuler et rétablir (Ctrl + Z, Ctrl + Y, boutons de la barre du haut) et une liste Historique pour revenir à n'importe quelle étape : un trait de pinceau ou un glissement compte pour une seule étape. Poser, déplacer ou supprimer un objet ne reconstruit que les objets (quelques millisecondes, `rebuildObjects` de `main.js`) au lieu de tout le monde.

Fichiers : Enregistrer garde le niveau dans le navigateur (40 niveaux au plus), Importer relit un fichier JSON, un niveau seul ou un lot. Exporter la carte propose deux boutons dans l'éditeur : Cette carte (.json) et Plan de la carte (.png, vue du dessus avec relief, zones dangereuses, parcours des gardes et légende). L'export de toutes les cartes en un seul fichier (format `sls-levels`) se fait depuis la rubrique Importer et exporter de l'écran Cartes et éditeur, bouton Exporter toutes mes cartes ; réimporter un lot ne recrée pas les cartes déjà présentes. Les valeurs hors limites sont ramenées dans les bornes à la lecture, et un fichier illisible est refusé avec un message.

## Univers sonore

Tout est synthétisé par Web Audio, aucun fichier audio. Trois couches : les ambiances (récif : eau claire, scintillement, crépitements de crevettes, bulles, chant lointain de baleine ; grotte : eau sourde, grondement grave, gouttes avec écho, craquements de roche, réverbération longue), les sons du monde (cri de chaque type de garde à sa position, ping des sonars, dévorage), placés à gauche ou à droite de la caméra, plus faibles et plus sourds au loin et étouffés derrière la roche, et une musique : un nappé lent par carte, des notes éparses au calme, puis des battements de plus en plus rapides et une note dissonante quand un garde alerte. Monter vers la surface éclaircit le son, la pause l'étouffe. Options : volume général, Ambiance, Effets, Musique, couper le son.

Pour juger à l'oreille : panneau Debug (F9), section Sons (banc d'essai) : choisir l'ambiance, la position (centre, gauche, droite, loin, derrière la roche) et la tension, puis cliquer chaque son. Le bouton Mesurer tous les sons rend chaque son hors ligne et affiche crête et niveau efficace en dB, avec SATURÉ ou MUET en cas de problème. Les tests de bout en bout font la même mesure : ils garantissent qu'aucun son n'est muet ni saturé, pas qu'il sonne bien.

## Debug et tests dans le jeu

Bouton Debug (ou F9) : performances, état de la simulation, tableau des héros et des gardes proches. Outils : zones, mode invisible, alerte générale, téléportation au prochain clic, pose de gardes de test à n'importe quel niveau (baleine comprise), attaque de démonstration (le garde posé dévore le héros sélectionné, sans effet sur la partie), niveau forcé, rapport de performance. Section Options : brouillard de vision, mode attaque, son coupé, gardes figés et curseur Reflets des vagues (opacité des reflets d'eau sur le sol, 40 % par défaut) ; les trois premières options et les reflets sont enregistrés avec les réglages. Le bouton Lancer les tests automatiques rejoue 15 scénarios (cônes par niveau, sphères, camouflage, vitesses, limites d'altitude, redescente, pause, zoom, difficulté) et affiche PASS ou FAIL, avec un bouton Copier.

## Mesurer les performances

Menu Qualité puis Auto, ou Options. Le test passe les 6 niveaux (environ 40 secondes), ne pas toucher l'écran. À la fin, copier le rapport affiché et le renvoyer. Lancer le test deux fois et garder le second passage, le premier compile les shaders.

## Typage et documentation

Le code est en JavaScript. Les types sont écrits en JSDoc (`@param`, `@returns`, `@typedef`) et vérifiés par TypeScript sans compiler quoi que ce soit : `npm run typecheck`. Chaque fichier de `src/` commence par un bloc `@file` qui dit à quoi il sert, par qui il est utilisé, comment il fonctionne et ce qu'il manipule, et chaque fonction a sa documentation. Dans VS Code, passer la souris sur un nom affiche ces explications.

## Envoyer sur GitHub

```
git init
git add .
git commit -m "Bas Fonds v0.9"
git branch -M main
git remote add origin https://github.com/lebenoarali1/bas-fonds.git
git push -u origin main
```

Le dossier `dist/` et `node_modules/` sont ignorés par Git, ainsi que les captures d'écran locales (`shots*/`). Trois workflows sont fournis dans `.github/workflows/` : `pages.yml` (publication sur GitHub Pages), `ci.yml` (types, tests unitaires, construction, à chaque envoi et chaque demande de fusion) et `e2e.yml` (tests de bout en bout, à lancer à la main dans l'onglet Actions). Ils n'ont pas encore tourné sur GitHub. Pour publier une page jouable, envoyer le contenu de `dist/index.html` (par exemple avec GitHub Pages). Aucune licence n'est choisie : en ajouter une avant de rendre le dépôt public.

## Publier en ligne avec GitHub Pages

Le jeu tient dans un seul fichier, `dist/index.html`, sans aucune ressource externe : il se publie tel quel.

1. Envoyer le code sur la branche `main` (section précédente).
2. Sur GitHub : Settings, Pages, Source : choisir GitHub Actions (une seule fois).
3. Le workflow `.github/workflows/pages.yml` se lance à chaque envoi sur `main` : types, tests, construction, puis publication. Suivre l'avancement dans l'onglet Actions ; il peut aussi se lancer à la main.
4. Le jeu est alors en ligne sur https://lebenoarali1.github.io/bas-fonds/ (une à deux minutes après la première publication).

Pages sert le jeu en HTTPS : l'export de cartes, le stockage des cartes et des réglages dans le navigateur y fonctionnent comme en local. Les cartes enregistrées restent dans le navigateur de chaque visiteur.

## Limites connues

Voir le tableau de backlog : déplacement sans recherche de chemin globale (les ordres suivent les passages et contournent les zones dangereuses, mais pas les obstacles en détail), obstacles qui poussent encore les héros en altitude, trajectoire d'ordre non tracée, enregistrement et rejeu non faits, écran tactile en mode de secours seulement. L'éditeur est prévu pour la souris et le clavier d'un PC. Les salles de grotte sont des ellipses, les passages des capsules : pas de contour libre dessiné à la main. Le son n'a été vérifié que par mesure (silence, saturation, niveaux, balance), pas à l'oreille. Le rendu a été testé sans carte graphique : les performances sur une vraie machine restent à mesurer.
