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
| `npm run e2e` | Construit puis pilote Chrome : parcours des menus, pause, touches, détection, fin de mission, scénarios de debug, éditeur de niveaux, contours et zones, atelier des personnages |

Pour `npm run e2e`, Chrome doit être installé. Sur une machine sans carte graphique (serveur, conteneur) : définir `E2E_SOFTWARE_GL=1`, et si besoin `CHROME_PATH` avec le chemin de Chrome. Dans ce mode les images par seconde ne veulent rien dire. `E2E_HEADED=1` affiche la fenêtre.

## Structure

```
src/main.js          moteur : scène, monde, héros, gardes, PNJ, caméra, rendu, boucle de jeu
src/rules.js         règles pures : niveaux d'altitude, cônes, sphères, difficulté, temps
src/level.js         niveau en données (JSON), générateur à graine, falaises et failles, zone praticable, validation, accessibilité
src/species.js       catalogue des espèces : rôle, taille, animations, niveau fixe, règle des ombres
src/creatures.js     modèles 3D et animations de toutes les créatures
src/materials.js     matériaux et shaders : peau texturée, caustiques, balancement, halos
src/textures.js      textures procédurales (sable, roche, écailles, rayures)
src/geom.js          déformation de formes pour les rochers et les piliers
src/highlight.js     contours lumineux des PNJ (touche H)
src/viewer.js        atelier des personnages : visionneuse sur fond noir
src/attack.js        chronologie de l'attaque des gardes (gueule, élan, déglutition, proie)
src/plan.js          plan d'une carte en image PNG (export de l'éditeur)
src/postfx.js        grain et aberration chromatique (monde et atelier)
src/editor.js        éditeur de niveaux : outils, annuler et rétablir, grille, patrouilles, fichiers
src/levels-store.js  niveaux enregistrés dans le navigateur
src/store.js         réglages enregistrés dans le navigateur (localStorage)
src/chars.js         caractéristiques des personnages réglables dans l'atelier (couleur, vitesse, taille, vision, altitude), bornes et enregistrement
src/keymap.js        actions, touches par défaut, réaffectation, libellés
src/ui.js            écrans, barre des héros, journal, menu de qualité, écran Cartes et éditeur, atelier
src/debug.js         panneau de debug et scénarios automatiques dans le jeu
src/audio.js         sons générés (Web Audio)
src/math.js          fonctions mathématiques communes
src/dom.js           création d'éléments HTML et sélecteur
src/shell.html       page, styles et conteneurs
scripts/             build.mjs (esbuild) et dev.mjs (serveur)
tests/               tests unitaires (node:test)
e2e/                 tests de bout en bout (playwright-core)
```

Les règles de détection vivent dans `rules.js` et sont utilisées à la fois par le jeu et par les tests : ce qui est testé est ce qui tourne. Le détail des modules, des dépendances et des conventions est dans `ARCHITECTURE.md`, la façon de contribuer dans `CONTRIBUTING.md`.

## Règles du jeu de test

* Chaque garde a un niveau de 0 à 4. Un niveau d'altitude vaut 8 m de hauteur : le niveau 4 est à 32 m du fond, la baleine y passe sans frôler le sol. La caméra suit en partie la hauteur du héros sélectionné.
* Niveau 0 : cône de vision qui ne voit que le niveau 0. Niveau 1 : cône qui voit les niveaux 0 et 1. Niveaux 2 à 4 : sphère de vision en 3D, dont le rayon est au moins l'altitude plus 4 pour toujours toucher le sol.
* Espace : monter d'un niveau, dans la limite du héros (Murène 4, Calamar 3, Seiche 2, Crabe 1). B : redescendre. La redescente est automatique après 8 secondes, sauf pour la Murène, seul poisson.
* La Seiche immobile est camouflée : aucun garde ne la voit.
* Les sonars (méduses) voient les niveaux 0 et 1 dans un disque.
* Les zones de vision (cônes, sphères, disque des sonars) sont masquées par défaut : clic sur un garde pour afficher la sienne, V pour toutes, et elles restent visibles dans l'éditeur. Les PNJ neutres (tortues, raies, hippocampes) ont aussi un cône, purement visuel : ils ne détectent rien.
* La baleine est un très grand garde (environ 34 m) qui reste toujours au niveau 4, avec sa sphère de détection. Elle est dans le Grand récif, dans les cartes générées à 6 gardes ou plus, et disponible dans l'éditeur.
* Toute créature plus grande que la raie (8,1 m) projette au sol une grande ombre allongée : requin, homard, baleine et manta. Cette ombre est visuelle, elle ne change aucune règle.
* Difficulté : facile réduit les champs de vision de 20 %, difficile les agrandit de 25 %.
* Objectif : amener un héros à l'épave.

## Commandes par défaut

Souris : clic pour marcher, double clic pour courir, clic sur un garde pour afficher ou masquer sa zone, glisser ou minicarte pour déplacer la vue, molette pour le zoom.

Clavier, modifiable dans Commandes : Espace monter, B redescendre, 0 pause, 1 2 3 vitesses, moins et plus zoom, V toutes les zones, H contours des PNJ (gardes en orange, PNJ neutres en cyan, plus sombres derrière le décor), Tab héros suivant, F1 à F4 héros 1 à 4, F9 debug, M son. Échap ouvre le menu de pause.

## Atelier des personnages

Menu, Atelier des personnages : un héros, un garde, un PNJ ou une créature d'ambiance seul sur fond noir, comme un écran de chargement. Glisser pour tourner autour, molette pour zoomer, rotation lente automatique activable, choix de l'animation (nage, repos, alerte, camouflage, attaque selon l'espèce) et bouton Pause pour figer une pose. L'attaque existe pour la baudroie, le requin, le homard, le poisson-globe et la baleine : le garde dévore un héros au choix (rangée Proie), qui est attiré vers la gueule, se débat, est avalé puis reparaît pour la boucle de 4,2 s. L'attaque est purement visuelle : aucune règle de défaite n'y est liée. Section Caractéristiques : couleur, vitesse de déplacement (héros et gardes mobiles), taille, portée de vision (gardes) et altitude maximale (héros) se règlent avec des curseurs et un sélecteur de couleur, et la visionneuse montre le résultat aussitôt. Enregistrer garde les réglages dans le navigateur (clé `sls.chars`) et le jeu les applique : aux héros tout de suite, aux gardes, sonars et PNJ au prochain chargement de la carte. Annuler revient aux valeurs enregistrées, Valeurs d'origine remet le catalogue (à enregistrer aussi). Les bornes sont dans `TRAITS` de `src/chars.js`. Les boutons de qualité de l'atelier changent le niveau de qualité du jeu (détail des modèles, textures, ombres, bloom, grain, résolution) ; la qualité d'avant est rétablie en quittant l'atelier. Les tailles du catalogue (`src/species.js`) sont mesurées sur les modèles et contrôlées par `e2e/viewer.e2e.mjs`.

## Niveaux, carte générée et éditeur

Un niveau est un fichier JSON (format `sls-level`, version 1) : taille, graine du décor, relief, canyon et sa profondeur, failles de falaise, zones de décor, obstacles posés, cheminées, ennemis avec leur patrouille et leur niveau d'altitude, sonars, personnages neutres, départ, objectif et déclencheurs. Le Grand récif est le niveau d'origine, décrit dans `defaultLevel()` de `src/level.js`.

Les bords de la carte sont des falaises infranchissables (46 m de haut) : aucun héros ne les franchit, à aucune altitude. Les failles percent la falaise : chacune est un couloir droit, de 4 à 10 m de large et 10 à 40 m de long, qui finit en chambre ronde où l'on peut se promener, avec une cheminée et un message. La zone praticable est le carré de la carte plus ces failles, et les ordres de déplacement passent par la bouche de la faille. Le canyon est plus profond au passage (2 à 14 m, réglable). Un niveau compte 8 failles au plus.

Menu, Cartes et éditeur : un seul écran pour choisir une carte (Grand récif, carte générée ou carte enregistrée), en créer une (nouvelle carte vierge, importer un fichier), la modifier (Modifier cette carte, Modifier une copie), l'exporter ou la supprimer, puis choisir l'équipe et la difficulté. La carte générée dépend d'une graine, d'une taille (140, 180 ou 220 m), de la densité d'obstacles, du nombre d'ennemis, des zones de décor, d'un canyon facultatif et de failles facultatives. La même graine et les mêmes réglages redonnent toujours la même carte. Chaque niveau est validé avant la mission : départ et objectif dans la zone, objectif atteignable à pied depuis le départ, ennemis hors des rochers.

Éditeur de niveau (boutons Nouvelle carte vierge ou Modifier de l'écran Cartes et éditeur). Souris : clic gauche pour l'outil, glisser pour déplacer, clic droit ou milieu et glisser pour déplacer la vue, molette pour le zoom. Outils 1 à 8 : sélection, relief (monter, creuser, effacer, canyon avec sa profondeur, faille), objets, zones de décor, ennemis, patrouille, départ et objectif, déclencheurs. Clavier : Ctrl Z et Ctrl Y annuler et rétablir, Ctrl D dupliquer, Suppr supprimer, R tourner, plus et moins pour la taille, G grille, Maj et flèches pour déplacer d'un pas, Alt pendant un clic pour désactiver l'aimantation, Ctrl S enregistrer, Ctrl Entrée tester. Le bouton Tester lance la mission dans la carte en cours, et le menu pause ou l'écran de fin propose Retour à l'éditeur. Un niveau avec une erreur ne se lance pas.

Fichiers : Enregistrer garde le niveau dans le navigateur (40 niveaux au plus), Importer relit un fichier JSON, un niveau seul ou un lot. Exporter les cartes propose trois boutons : Cette carte (.json), Toutes les cartes (.json, un seul fichier de format `sls-levels` qui regroupe les cartes enregistrées et l'état en cours d'édition) et Plan de la carte (.png, vue du dessus avec relief, parcours des gardes et légende). Réimporter un lot ne recrée pas les cartes déjà présentes. L'écran Cartes et éditeur a aussi un bouton Exporter toutes mes cartes. Les valeurs hors limites sont ramenées dans les bornes à la lecture, et un fichier illisible est refusé avec un message.

## Debug et tests dans le jeu

Bouton Debug (ou F9) : performances, état de la simulation, tableau des héros et des gardes proches. Outils : zones, mode invisible, alerte générale, téléportation au prochain clic, pose de gardes de test à n'importe quel niveau (baleine comprise), attaque de démonstration (le garde posé dévore le héros sélectionné, sans effet sur la partie), niveau forcé, rapport de performance. Le bouton Lancer les tests automatiques rejoue 15 scénarios (cônes par niveau, sphères, camouflage, vitesses, limites d'altitude, redescente, pause, zoom, difficulté) et affiche PASS ou FAIL, avec un bouton Copier.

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

Voir le tableau de backlog : déplacement sans recherche de chemin, obstacles qui poussent encore les héros en altitude, trajectoire d'ordre non tracée, enregistrement et rejeu non faits, écran tactile en mode de secours seulement. L'éditeur est prévu pour la souris et le clavier d'un PC. Une carte générée peut contenir des passages étroits où les héros se coincent tant que la recherche de chemin n'existe pas.
