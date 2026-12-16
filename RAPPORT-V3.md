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
| A - Altitudes de 6 m | Intégré, CI verte | Hauteurs de niveau, sphères 3D, descente, migration des sauvegardes |
| B - Géométrie et verticalité | Intégré, CI verte | Bagne, murs, toit, leviers, plafonds, outils et scénarios Debug |
| C - Combat des gardes | Intégré, validation E2E en attente | Poursuite, tir de filet, appel, morsure, dévoration, casernes |
| D - Pouvoirs et récit | Intégré, validation E2E en attente | Événements de premier usage, quatre épreuves, relecture J, dialogues |
| E - Confort et graphismes | Intégré, validation E2E en attente | ACT19, caméra éditeur, H, herses corail, teinte Empire, parchemins |
| F - Finalisation | En cours | CI verte ; exécution complète E2E et mise à jour finale du journal à achever |

## Décisions et changements déjà intégrés

- D13 : le palier est désormais de 6 m. La portée au sol des sphères 3D aux niveaux 2 à 4 est conservée à l'aide de rayons calculés depuis les portées historiques.
- VER11 : la durée automatique de descente reste fixée à 2,7 s par niveau ; la vitesse verticale est calculée depuis LV_H.
- Géométrie du Bagne : murs de 9, 12 et 28 m, piliers fins de 9 m, pilier du phare de 12 m, dessous du toit de la prison à 9 m. Les murs de 28 m bloquent désormais le niveau 4.
- Les sauvegardes historiques sur un palier exact de 8 m sont recalées au niveau correspondant en 6 m. Une altitude non alignée sur l'ancien palier est conservée afin de ne pas interrompre une montée ou descente en cours. Le format de sauvegarde et le format des niveaux restent en version 1.
- E2E en cours de recalage pour les nouvelles hauteurs. Le résultat réel des workflows sera inscrit après exécution.

## Lot C - combat des gardes

- ATE11 : poursuite des gardes mobiles vers la dernière position vue, recherche pendant 8 s, retour à la ronde, laisse de 30 m et contournement de la roche/obstacles à leur altitude.
- ATE10 : tir de filet, visée visible, projectile 3D à 9 m/s, blocage par relief/murs, état entravé, secours en 3 s et libération automatique après 10 s. Les paramètres sont centralisés dans `src/combat.js` et couverts par des tests purs.

## ATE12, ATE13 et SCN08 intégrés

- ATE12 : lors de la mise en joue, le garde émet un appel avec rayon de 25 m et recharge de 6 s. Les gardes qui entendent cet appel sont empêchés de relancer une chaîne d'appels.
- Le mode `devore` devient le mode par défaut pour les nouvelles parties. Les Options permettent de choisir Dévoration, Capture, Mort ou Aucun.
- La dévoration est appliquée après l'animation de morsure. Le héros passe alors à l'état mort définitif, la simulation est figée et le dialogue SCN08 nomme l'espèce du garde et le héros ; le genre grammatical est adapté.
- L'alarme scriptée de l'acte III conserve son exception : le mode Dévoration y suit la voie capture/blessure, pas la mort définitive.
- Sur les niveaux à sortie collective, une mort déclenche la défaite après le dialogue, puisque l'objectif exige que tous les héros soient libres.
- Le test unitaire couvre les règles de combat ; la validation navigateur du tir, de la morsure, des exceptions de l'acte III et de SCN08 est en attente de la suite E2E.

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


## Validation automatisée au dernier commit contrôlé

- Commit contrôlé : `5f223cb8f9168133de4e0518c9afc5b941764744`.
- CI GitHub Actions : réussite du typage TypeScript, de `npm test` (322 tests réussis, 0 échec) et de `npm run build`.
- La suite comprend 34 fichiers de tests unitaires et 33 parcours E2E, dont le nouveau parcours `act19.e2e.mjs`.
- E2E complet : en attente d'exécution derrière un ancien job encore actif. Le plafond de durée du workflow est passé à 120 minutes afin de couvrir le parcours Mission 1, qui possède lui-même un délai de test long.
- Aucune validation visuelle humaine n'a été effectuée dans cette session. Le contraste calculé et les structures 3D sont couverts par tests, mais le rendu final et le ressenti tactique restent à vérifier en jeu.

## Point de périmètre non résolu : DET17 et IA06

Le rapport V2.1 identifie DET17 (cône de détection 3D) et IA06 (rondes avec altitude) comme non commencés/non livrés. L'introduction du prompt V2.1b peut laisser penser qu'ils seraient déjà acquis, mais ces deux cartes ne figurent pas dans le backlog V2.1b transmis et le code de départ ne les contenait pas. Pour ne pas fabriquer des critères d'acceptation, cette refonte n'en revendique pas la livraison : la détection reste hybride (cônes planaires aux niveaux 0/1, sphères 3D aux niveaux 2 à 4) et les rondes restent horizontales. Ces deux fonctionnalités constituent un sujet distinct à spécifier si elles doivent entrer dans une version ultérieure.

## Vérifications tactiques restant à effectuer

- Jouer le Bagne avec les gardes, tirs, poursuites, casernes et quatre épreuves actifs. Le parcours E2E historique de la mission neutralise encore les gardes pour vérifier la progression narrative ; il ne remplace pas un playtest d'infiltration complet.
- Ajuster après essais réels les hypothèses regroupées dans `src/combat.js` et dans les épreuves (durées, portées, vitesses et fenêtres), ainsi que les tailles de ciblage ACT19 et l'apparence de la teinte/ des herses.
- UI14 (carte détaillée) et ATE14 (jet d'eau/onde de choc) restent hors périmètre conformément au backlog transmis.

## État du dépôt

- Toutes les modifications de cette refonte sont poussées sur `v3`.
- `main` est restée inchangée ; aucun merge, tag ou publication n'a été effectué.
- Ce rapport décrit la branche de travail, pas une version publiée.

## Suivi de validation — 14 décembre 2026

- E2E n°47 : 228 réussites, 35 échecs et un fichier en dépassement de délai.
- E2E n°48 (commit `c654e4a`) : 232 réussites, 32 échecs, 23 fichiers sur 33 réussis, aucun dépassement de délai. CI n°68 réussie. [Journal E2E](https://github.com/lebenoarali1/bas-fonds/actions/runs/49372920469).
- Échecs restants au n°48 : ACT19 (1), alertcost (7), bagne-editeur (1), capture (6), caves (1), dialog (2), lot4 (3), mission1 (5), props (2), vision (4). Les comptes incluent les tests parents.
- Deux attentes historiques recalées après lecture des journaux : hauteurs des six murs (9, 12, 28 m) et inventaire de la copie éditeur (27 objets interactifs contre 16 en V2). Les assertions exactes restent actives. Nouvelle validation nécessaire.
- Les échecs de progression narrative, combat, ciblage et brouillard restent ouverts ; aucun résultat positif anticipé. Parcours intégré avec gardes actifs et validation humaine non réalisés.


### 15 décembre — corrections unitaires
- CI n°76 réussie ; E2E n°56 en échec (run 49533510987). Capture : 8 réussites, 4 échecs comptabilisés, dont le test parent ; le test des ordres résiduels passe.
- b9342cf : scénario de capture isolé de la poursuite précédente, garde recréé et précondition héros libre explicite. Assertions historiques conservées. Hypothèse de contamination inter-scénarios à valider, pas de validation acquise.
- Validation humaine et parcours tactiques intégrés toujours à compléter.

- ea3dd43 : E2E n°56, secours sous surveillance : jauge à zéro mais secoureur `netted` au lieu de `free`. Le filet V3 est autorisé entre 3 et 14 m (SHOT.maxRange), contrairement à la morsure. Le test exige désormais l'entrave par projectile, aucune morsure et aucune mort, sans changer les assertions de jauge. Validation CI/E2E du correctif en attente.

- CI n°80 réussie ; E2E n°60 : 231 réussites, 32 échecs (parents inclus), 1 fichier en dépassement de délai (attackers). [Journaux](https://github.com/lebenoarali1/bas-fonds/actions/runs/49554601980). Alertcost : 17 réussites, 2 échecs dont le parent ; capture : 4 réussites, 8 échecs, régression à analyser.
- 505610f : le scénario treuil positionnait la Murène au niveau 3 à 24 m (3 × 8), soit le niveau 4 V3. Le placement utilise désormais 6 m par palier, conformément à D13 ; refus et assertions inchangés. Validation en attente. Parcours tactiques intégrés et recette humaine non réalisés.

- CI n°82 réussie ; E2E n°62 : 239 réussites, 26 échecs (parents inclus), aucun dépassement de délai. Alertcost 19/19, attackers 10/10. Capture : premier échec à 3,1 m après 1,5 s, puis six échecs dépendants. Le moteur poursuit les héros détectés ; le test de frontière mesure désormais un pas court avec distance > 3 m vérifiée, et redémarre la mission avant le cas 2,9 m. Préparation en pause pour éviter une capture avant les assertions. Aucun seuil métier changé. Correctifs dd2e64d et cded89a ; validation en attente. Parcours tactiques intégrés et recette humaine non réalisés.

- CI n°85 réussie ; E2E n°65 : 248 réussites, 17 échecs (parents inclus), capture 12/12. [Journaux](https://github.com/lebenoarali1/bas-fonds/actions/runs/49580050147).
- 2b21cd6 : le parcours narratif historique refusait le râtelier faute de trial_seiche. Les quatre épreuves sont désormais jouées par castSkill et contrôlées par leurs événements avant les interactions dépendantes et la cour. Assertions historiques conservées ; validation en attente. Ce scénario utilise encore le mode god et des placements directs : il ne constitue pas un parcours tactique intégré. Recette humaine non réalisée.

- 15 décembre, E2E n°67 (49593944018, job 152722627415) : refus `celMurene` à la ligne 116 de mission1.e2e.mjs. Le moteur refuse notamment pendant une scène, si le héros est indisponible ou si la dépendance manque. Commit `1f25705` : avance explicite du temps de scène après Entrée, assertion de fin de toutes les scènes, diagnostic des préconditions de useProp. Aucun seuil ni assertion historique supprimé. Hypothèse de synchronisation à confirmer ; cause exacte du refus non démontrée. Parcours tactiques intégrés et recette humaine toujours non réalisés.

- CI n°89 réussie ; E2E n°69 (49620041856) : 248 réussites, 17 échecs (parents inclus), aucun dépassement. Capture 12/12, alertcost 19/19, ordres 8/8. La cellule Murène est franchie ; le parcours narratif bloque désormais sur calamar_libre. Correctif 372a6f4 : le test de refus individuel des objets désactive explicitement la délégation ACT19, conserve les assertions de refus et ajoute un contrôle de sélection du Crabe éligible après réactivation. Validation en attente. Parcours tactiques intégrés et recette humaine non réalisés.

- 15 décembre, E2E n°71 (49631551816) : 248 réussites, 17 échecs (parents inclus). ACT19 échoue sur le texte Crabe de l’infobulle (ligne 53), après résolution correcte du héros. Commit `8e8fb51` : recentrage de la caméra sur le levier, avance du rendu avant projection, assertions supplémentaires sur le canevas, le résultat de propAt et la visibilité de l’infobulle. Hypothèse de cadrage/survol à confirmer ; aucun changement moteur ni suppression d’assertion. Parcours tactiques intégrés et validation humaine non réalisés.

- 15 décembre, CI n°93 réussie ; E2E n°73 : 252 réussites, 13 échecs (parents inclus). [Journaux](https://github.com/lebenoarali1/bas-fonds/actions/runs/49655477291). ACT19 ne figure plus parmi les échecs. Lot4 : le panneau initial affiche les trois étapes de tutoriel V3, conformément aux données de mission et à panelSteps (trois lignes, ordre inverse). `b3880a2` ajoute les assertions de ces trois lignes puis émet les événements du tutoriel avant les assertions historiques, conservées. Ce test vérifie le panneau, non les pouvoirs. Validation du correctif en attente. Blocages : dialogues (2), lot4 (2), mission1 (5), vision (4). Parcours tactiques avec gardes actifs et recette humaine non réalisés.

- 16 décembre : CI du commit 55d536f réussie (49788651243), E2E ciblé 49788651372 en échec. Trace : annulation à T=11,2336, distance 3,041 m, canUse ok, altitude 18 m, aucune trace obstacle/danger/terrain. Le code de castSkill initialise une charge dash, stepWorld la poursuit même sans target ; le scénario attendait l’événement trial_murene mais pas la fin de la charge avant le placement artificiel. Commit 8df4665 : attendre explicitement la fin de dash, assertion supplémentaire et trace dash. Hypothèse causale à confirmer par le test ciblé ; aucune règle moteur modifiée. [Journaux](https://github.com/lebenoarali1/bas-fonds/actions/runs/49788651372/job/153390223523). Parcours tactiques gardes actifs et recette humaine non réalisés.

- 16 décembre : validation ciblée du commit 8df4665, run 49800298061, job 153430396042 : 8 réussites, 2 échecs (parent inclus). Calamar libéré, cage ouverte, distance stable 0,707 m, dash nul, altitude 18 m ; libérations, sauvegarde et sortie à quatre avec épilogue réussies. CI 49800298087 réussie ; E2E complet 49800298069 annulé. Le parcours automatique sans garde échoue sur blesse après 600 s. Commit 85dfd3b : diagnostic final borné des positions, ordres, événements, scènes et herses, sans changer les assertions ni le délai. Cause du nouveau blocage à établir. Parcours tactiques gardes actifs et recette humaine non réalisés.
