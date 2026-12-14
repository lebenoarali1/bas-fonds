# Rapport de développement V3

## État initial

- Branche de travail : `v3`
- Base : `95ed48384fe277b56efadb015def3bb076a064ed` (tête de `main` et de `v2.1/retours) au démarrage.
- La branche `v3` est indépendante. Aucun commit n'est prévu sur `main`.
- Le dépôt est une application navigateur JavaScript / Three.js.
- Le contrôle CI du commit de base (13 décembre 2026) a réussi : TypeScript, tests unitaires et build.
- Aucun test E2E automatisé n'a été exécuté sur la base de départ dans la fenêtre de travail initiale.

## Écarts confirmés avant développement

Le rapport V2.1 classe explicitement DET17 (cône 3D) et IA06 (rondes en hauteur) comme non commencés et non livrés. Le code confirme ces absences :
- `src/rules.js` conserve un cône 2D pour les gardes des niveaux 0/1 et une sphère 3D à partir du niveau 2.
- Les gardes utilisent leur `Patrol` dans le plan horizontal. Aucune trajectoire verticale de ronde n'est présente.
- `LV_H` vaut encore 8 m.

Les lignes DET17 et IA06 ne doivent donc pas être considérées comme acquises. La refonte doit les spécifier et les développer en tant que fonctionnalités nouvelles, si les critères V3 le permettent.

## Contrôle continu

- La CI est déclenchée sur les pushes `main` et `v3`, ainsi que sur les pull requests.
- La suite E2E est déclenchée manuellement et sur les pushes `v3`.
- Les tests E2E utilisent le rendu logiciel de Chrome dans GitHub Actions.

## Cible de réalisation

Conserver le backlog V2.1b et ses décisions D13 à D26, en particulier :
- niveaux espacés de 6 m ;
- portée au sol des sphères de détection conservée ;
- murs de 28 m infranchissables, y compris au niveau 4 ;
- filets, poursuite, renforts et mort définitive cohérents et testés ;
- épreuves d'entrée narrative, rappel du dernier dialogue et tutoriels ;
- confort d'activation, contours, identité visuelle de l'Empire, herses marines et caméra éditeur.

La carte détaillée UI14 et le jet d'eau ATE14 restent hors périmètre, conformément au backlog.

## Règles de livraison

- Un commit par incrément cohérent, en français.
- Aucun push sur `main`, aucun tag, aucune fusion et aucune publication manuelle.
- La CI doit rester verte. Les E2E doivent être exécutés avant de marquer une fonctionnalité livrée.
- Les critères qui dépendent d'une observation visuelle ou d'un essai humain seront signalés comme non vérifiés si aucun résultat probant n'est disponible.

## Journal des lots

| Lot | État | Remarque |
|---|---|---|
| A - Altitudes de 6 m | En cours | LV_H à 6 m, sphères recalées, portée au sol conservée et durée de descente maintenue |
| B - Géométrie et verticalité | En cours | Murs du Bagne, piliers, toit et levier recalés ; compatibilité de sauvegarde en cours |
| C - Combat des gardes | À faire | Tir, poursuite, appel, dévoration et casernes |
| D - Pouvoirs et récit | À faire | Événements de compétence, épreuves, dialogue |
| E - Confort et graphismes | À faire | Interactions, visuel, éditeur et parchemins |
| F - Finalisation | À faire | Tests, documentation et rapport |


## Décisions et changements déjà intégrés

- D13 : le palier est désormais de 6 m. La portée au sol des sphères 3D aux niveaux 2 à 4 est conservée à l'aide de rayons calculés depuis les portées historiques.
- VER11 : la durée automatique de descente reste fixée à 2,7 s par niveau ; la vitesse verticale est calculée depuis LV_H.
- Géométrie du Bagne : murs de 9, 12 et 28 m, piliers fins de 9 m, pilier du phare de 12 m, dessous du toit de la prison à 9 m. Les murs de 28 m bloquent désormais le niveau 4.
- Les sauvegardes historiques sur un palier exact de 8 m sont recalées au niveau correspondant en 6 m. Une altitude non alignée sur l'ancien palier est conservée afin de ne pas interrompre une montée ou descente en cours. Le format de sauvegarde et le format des niveaux restent en version 1.
- E2E en cours de recalage pour les nouvelles hauteurs. Le résultat réel des workflows sera inscrit après exécution.

## Résultats de validation intermédiaires

- La première CI du recalage a détecté trois erreurs dans les tests : un mauvais alias d'import, un cas générique de mouvement déplacé à tort et un scénario Debug qui supposait que la Murène survole les murs de 28 m. Les corrections ont été ajoutées ; le prochain passage CI fait foi.

## Lot C en cours

- ATE11 : première intégration de la poursuite des gardes mobiles après détection. Les gardes vont au dernier point vu, cherchent pendant la durée configurée et reviennent à leur ronde. Les déplacements utilisent le chemin de contournement du projet, en bloquant les obstacles qui dépassent leur niveau.
- ATE10 : première intégration du tir de filet, de la visée visible, du projectile 3D, du blocage par roche/murs, de l'état entravé, du secours et de la libération automatique. Les paramètres sont centralisés dans `src/combat.js` et leurs règles pures sont testées. Validation navigateur encore à faire.

## ATE13 et SCN08 intégrés

- Le mode `devore` devient le mode par défaut pour les nouvelles parties. Les Options permettent de choisir Dévoration, Capture, Mort ou Aucun.
- La dévoration est appliquée après l'animation de morsure. Le héros passe alors à l'état mort définitif, la simulation est figée et le dialogue SCN08 nomme l'espèce du garde et le héros ; le genre grammatical est adapté.
- L'alarme scriptée de l'acte III conserve son exception : le mode Dévoration y suit la voie capture/blessure, pas la mort définitive.
- Sur les niveaux à sortie collective, une mort déclenche la défaite après le dialogue, puisque l'objectif exige que tous les héros soient libres.
- Le comportement du dialogue de mort et le nouveau mode doivent encore être validés en navigateur.

## Filet et morsure à courte portée

- Un héros pris dans le filet peut maintenant être secouru par un allié en 3 s ou se libérer seul après 10 s. Sa jauge de secours et son état sont visibles dans la barre des héros.
- Un garde en alerte qui rejoint le héros entravé à 3 m ou moins déclenche la morsure, qui suit ensuite le mode de combat choisi. En mode dévoration, la mort définitive survient après l'animation de morsure et le dialogue SCN08.
- Les règles de seuil de morsure sont testées dans `tests/combat.test.js`. Validation navigateur à venir.

## NIV30 - caméra éditeur

- La molette centrale fait maintenant tourner la caméra dans l'éditeur comme en jeu.
- Maj + molette déplace le centre de vue latéralement.
- Flèches et WASD pilotent un déplacement continu dans l'éditeur ; Maj + flèche garde la priorité pour déplacer l'objet sélectionné.
- Un test E2E couvre ces trois interactions et restaure le cadrage initial à la fin de son étape.

## NIV29 - Casernes du Bagne

- Deux casernes inertes, ouvertes au départ, sont ajoutées aux deux emplacements d'apparition de la mission.
- Le levier dédié est réservé au Crabe au niveau 1 ; il condamne définitivement les deux casernes pour la partie. Le reset de mission les rouvre.
- Lorsqu'un niveau contient des casernes, seules les casernes ouvertes constituent les emplacements de renforts. Le délai de sortie est de 3 secondes ; les autres niveaux conservent le délai générique de 10 secondes.
- Les liaisons `closes` sont normalisées, validées et éditables dans l'éditeur. La géométrie des casernes est une structure cylindrique de 6 m de diamètre et 9 m de haut.
- Les tests unitaires couvrent la règle de délai, l'inertie, l'état ouvert et la relation levier/casernes. La validation navigateur reste à exécuter.

## UI13 - Parchemins tutoriels intégrés

- Les huit sujets demandés sont placés le long du tracé praticable du Bagne : donner un ordre, file d’ordres, caméra, altitudes, vision des gardes, objets, pouvoirs, combat et secours.
- Chaque point est mesuré entre 4 et 8 m du tracé. Identifiants de six caractères au plus, titre de 30 caractères au plus, texte plafonné à 280 caractères.
- Le ramassage se fait au contact d’un héros libre ; le parchemin est retiré du monde et son événement `parchemin_<id>` est enregistré dans les événements de sauvegarde.
- Le lecteur ouvre la pause automatiquement ; Enter, Échap, le bouton Fermer ou le fond du lecteur ferment la lecture. La bibliothèque Parchemins du menu Pause permet de relire les textes ramassés. Les marqueurs de touches suivent le mapping courant.
- Le format de niveau reste en v1 ; les anciennes cartes sans parchemins ne changent pas. UI14 (carte détaillée) reste à cadrer, ATE14 (jet d’eau) reste hors périmètre.
- Validation navigateur de la collecte, de la lecture, de la restauration de vitesse et de la persistance encore à exécuter.


## État des derniers incréments graphiques et d'interaction

- ACT19 : boîtes englobantes projetées et marge de 28 px, clic héros de 24 px, infobulle, sélection automatique du héros éligible le plus proche, et ordres « utiliser » exécutables à la reprise depuis la pause. La préférence H et le choix automatique sont mémorisés dans les options.
- GRA05 : les herses sont reconstruites en corail noir ramifié et algues tubulaires ; la constante `HERSE_STYLE` permet de restaurer le modèle fer.
- GRA06 : les cinq familles de gardes reçoivent une teinte sombre commune. Le mélange est fixé à 0,75 pour garantir le contraste minimal 3:1 sur la pierre claire de référence, y compris le poisson-globe jaune. Les héros et PNJ neutres ne reçoivent pas cette teinte.
- Les tests visuels automatisés vérifient le contraste des cinq espèces, le changement de matériaux sans changement de gabarit et la géométrie des herses. Validation de rendu en navigateur et essai tactique humain encore nécessaires.

- Un parcours E2E ACT19 est ajouté : le survol montre le héros autorisé, le clic auto-sélectionne ce héros, l’ordre est numéroté « u » dans la file et l’activation démarre à la reprise.
