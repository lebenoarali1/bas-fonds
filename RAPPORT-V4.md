# Bas Fonds V4 — cadrage et journal

## Cible
Palette mate bleu-gris-vert, sable beige grisé, pierre patinée, végétation olive, ambre discret. Ruines et structures naturelles équilibrées, silhouettes marines non agressives. Temps réel, cinq niveaux 0/6/12/18/24 m. Aucun changement de règles, carte, collisions ou sauvegardes. Aucun achat ni publication. Prototype sur la zone de départ existante du Bagne, puis arrêt pour validation avant généralisation.

## Audit initial
Three.js ^0.187.0, Node >=20, rendu dans src/main.js (six qualités, ACES, FogExp2, éclairage hémisphérique et directionnel), matériaux/shaders dans materials.js, textures procédurales dans textures.js, modèles dans creatures.js et propmesh.js, postfx.js, UI dans ui.js/shell.html. Les règles pures sont séparées. rules.js confirme 6 m par niveau, contrairement au README historique qui indique encore 8 m : conserver le code et ne pas modifier la logique. Les marqueurs tactiques non soumis au brouillard/tone mapping sont à préserver. Le terrain utilise groundColor et des tuiles ; ne pas toucher makeHeight/makeWalk.

## Barème fixe (poids % global / prototype)
| Lot | Global | Prototype | Achèvement global / prototype |
|---|---:|---:|---:|
| Audit/cadrage | 5 | 10 | 100 / 100 |
| Eau/lumière | 15 | 25 | 30 / 30 |
| Sable/roches | 15 | 20 | 10 / 10 |
| Architecture/végétation | 15 | 15 | 0 / 0 |
| Héros/PNJ | 20 | 10 | 0 / 0 |
| Animations/pouvoirs | 10 | 5 | 0 / 0 |
| UI/son | 10 | 5 | 0 / 0 |
| Tests/optimisation | 10 | 10 | 0 / 0 |

## 2026-12-16 — premier passage
Commit 498bb871946f993ee46d1d718d6e99aeeb010f61 : huit substitutions uniques dans main.js : exposition 1.1 -> 0.94, brouillard récif/grotte moins saturé, lumières neutres et intensités réduites, sable et teintes de zones patinés. Modification globale de palette à ce stade, sans modification de géométrie ni de règles ; la zone de départ sera la cible de validation. Relecture distante identique au contenu envoyé. main et v3 vérifiés avant/après le commit. Aucun rendu ni test npm exécuté ; aucun workflow déclenché manuellement, consommation CI automatique inconnue. Les changements sont des hypothèses artistiques à valider visuellement. Global 11%, prototype 19,5% (arrondi 20%). TESTABLE PARTIELLEMENT : checkout v4, npm ci, npm run dev, ouvrir localhost:5173, choisir mission 1 ; vérifier lisibilité à chaque altitude et qualité. Ce n'est pas encore le prototype validable. Prochain passage : caustiques/bloom et textures, puis tests ciblés si environnement disponible. Ne pas généraliser les nouveaux modèles avant validation.

## 2026-12-16 — passage 3
Commit 614f6424a81f328c46dcc7a60af1e77f29c39a14 : script scripts/capture-v4.mjs utilisant le navigateur Chrome et les aides Playwright existantes. Capture du départ du Bagne, qualité Haut, caméra centrée Seiche, pause, PNG et métadonnées. Exécution locale : npm ci, npm run build, node scripts/capture-v4.mjs. Aucun rendu ni test exécuté à ce stade. Pas de workflow distant lancé tant que le quota gratuit n'est pas vérifié. Global 11%, prototype 20% (arrondis inchangés). TESTABLE PARTIELLEMENT, rendu non validé. Prochaine étape : exécuter la capture et vérifier les erreurs navigateur.

## 2026-12-16 — passage 4
Contrôle distant : quatre commits V4, trois fichiers différents de V3. Tentative locale de git ls-remote : échec DNS github.com (Could not resolve host). Node 22, npm et Chromium présents mais dépôt non monté ; aucun rendu exécuté. Le helper accepte CHROME_PATH et E2E_SOFTWARE_GL. Aucun workflow déclenché, quota gratuit non vérifié. Avancement inchangé 11% / 19,5%. TESTABLE PARTIELLEMENT en local, non validé. Prochaine étape : obtenir les sources et dépendances dans un environnement local ou vérifier le budget Actions avant exécution. Aucun coût supplémentaire engagé volontairement.


## 17 décembre — matériaux et sable
- 7c7b8cd : palette minérale, algues olive, émissions réduites.
- Ondulations chromatiques déterministes du sable, sans changement de hauteur ni collision. Relecture distante exacte du code réussie. Rendu et jouabilité non testés.

- a371cd7404f366c6d42b15c1396d17ea90264746: arches en texture rocheuse non émissive, piliers et murs minéraux, concrétions et algues olive. Six substitutions ciblées, géométrie et collisions inchangées. Relecture distante exacte réussie; compilation et rendu non testés.

- 9a0d4554fdd903740452c62cfadf6d5f42d2b05a: déformation déterministe des arches aux trois LOD, géométrie de rendu uniquement. Relecture distante conforme ; compilation et passage visuel non validés.

- 3c5060b1dddf801c4bde03adb59dd3a739b8d78a : strates rocheuses aux trois LOD, herbiers et coraux désaturés, bloom réduit, microrelief de matériau renforcé. Relecture distante exacte ; rendu et compilation non testés.

- 768bc9da4fbadead514fe896d544f1d2aa00abb8 : quatre héros, palettes naturelles, dents et mâchoire Murène atténuées, pinces Crabe au repos, nageoires Seiche arrondies, yeux et ondulations Calamar adoucis. Relecture distante exacte ; rendu et compilation non testés.

- 0307075ae1d17c6fa25cae55bf878c0b7edcf9f7 : baudroie/Lampion, requin, homard et globe : matériaux désaturés, dents réduites, mâchoires et pinces plus fermées au repos, épines du globe moins saillantes au calme. Paramètres d’attaque et leurres conservés. Relecture distante exacte ; compilation et rendu non testés.

- 8e5ef223ffbd7f40b037bdcbb61236fc94f46e7d : assises de maçonnerie décalées, joints irréguliers, variations de blocs et patine dans le shader des murs ; collerettes des piliers aux trois LOD. Aucun changement des règles de collision. Relecture distante exacte ; shader et rendu non validés.

- cc313edb396e511f2bd4e015abf2eeb6eca37fcd : brouillard et éclairage ajustés aux six qualités, bloom réduit, plancton discret, lanternes ambrées et caustiques atténuées. Règles de détection inchangées. Relecture distante exacte ; rendu non testé.

- 578109a7f81826f450b9fcd1fa17a2e53a9ab506 : habillage CSS ardoise/bronze/ivoire, menus, cartes héros, pouvoirs, titres et focus clavier. États tactiques et commandes conservés. Relecture distante exacte ; rendu responsive et compilation non testés.

- ea4a0fb7aa9d847b0365b6f2d12c610a5532d5f8 : Fracas anneau fin ambré, expansion adoucie et rayon visuel exact ; Encre ardoise ; Mirage pulsation et oscillation sobres. Éclair non modifié. Règles des pouvoirs inchangées. Relecture distante exacte ; rendu non testé.

- Contrôle technique : syntaxe des trois JS modifiés vérifiée par construction de fonction après retrait des déclarations de module (pas une compilation). DNS github.com indisponible dans le conteneur ; aucun run push pour c4d2304. Correction fc2b28bf098e4a2b0cc86edf95ee38133aaeb878 : cache shader spécifique aux murs, maçonnerie et patine conditionnées par uSea. Relecture exacte. Build, tests et GLSL non exécutés.

- 957953d20e13ed4196ba1a7d1735c2ca0c759197 : dorsale de murène adoucie et ondulation de repos réduite ; nageoires de seiche jointives et effilées ; manteau du calamar arrondi et nageoires obliques. Syntaxe hors modules et relecture distante OK ; rendu non testé.

- e86c2a955c61a057a443bc2895bc8b1292a949ce : érosion asymétrique des roches, algues aplaties et courbées aux trois LOD, ramifications coralliennes irrégulières. Placement et collisions inchangés. Syntaxe hors modules et relecture distante OK ; rendu non testé.

- b5bd7c93b96ba606edd5084351a05087a080efde : matériaux fer/bronze patinés, herses corail olive, lanternes à armature et casernes à colliers de pierre. Modèles partagés entre niveaux ; règles et animations d'état conservées. Syntaxe hors modules et relecture exacte OK ; rendu et coût des maillages supplémentaires non testés.

- 6978ac4c716f0fec3dbe77a2aabfcdbb76d743d7 : ambiance plus sourde, nage atténuée, signatures Éclair/Fracas/Encre/Mirage retravaillées. Alertes conservées ; mécanismes non traités. Syntaxe hors modules et 36 combinaisons bedTargets (valeurs finies positives ou nulles) contrôlées ; écoute, rendu Web Audio et suite de tests non exécutés.

- 05d521baaf89f6553a7ded9fdeb44a118d3eb369, 3c80c354ead9c7e6c6eb57d155c814cf98c54263 : cycles de nage Seiche/Calamar adoucis, onde de départ Éclair à altitude du héros, réutilisation du nettoyage skillFx. Attaques non modifiées. Syntaxe hors modules et relecture exacte OK ; rendu et E2E non testés, notamment compteurs skillFx.

- Qualification locale : `node scripts/qualify-v4.mjs` (fumée) ou `node scripts/qualify-v4.mjs --full` (suite E2E complète). Chrome installé requis. Rapport et logs dans qualification-v4/. Mesure perf en rendu logiciel, pas un FPS matériel. Script relu et syntaxe hors imports vérifiée, exécution réelle non effectuée.

- Audit statique : 8cf419abacc5182552873546bc6369c3c86d658a libère les matériaux propres aux props lors du démontage, dédupliqués par Set ; matériaux partagés du décor exclus. Relecture shader vWP/cache et nettoyage skillFx ; assertion Fracas existante inspectée, pas exécutée. Syntaxe hors modules et relecture exacte OK. Pas de preuve de compilation GLSL ni de mesure mémoire.

- Optimisation statique : 6daa2ff35a3377c0bb7703058c1bd05184182326 : détail des rochers Cinéma 5→4, invalidation des matériaux seulement si flatShading change, libération de la carte d'ombres même au passage sans ombres. LOD par qualité conservé. Syntaxe hors modules et relecture exacte OK ; gains FPS et rendu non mesurés.

- Lisibilité HUD : 9971018fdac9db7c198a15de95b2017bc3ba5a30 : sélection contour plein, détection contour discontinu, chiffres altitude/recharge ivoire, disponibilité renforcée et préférence de mouvement réduit. CSS relu et relecture distante exacte ; rendu, contraste réel et zones de vision 3D non validés.

- Sons mécanismes : deux recettes synthétiques, déclenchées spatialement à l'ouverture effective des objets et fermeture des herses en jeu. Pas de modification des règles. Syntaxe hors modules et relecture exacte OK ; écoute et tests non effectués.

- Attaques : inclinaisons liées à l'élan et interpolation douce de l'ouverture des mâchoires/pinces, uniquement dans les modèles. Syntaxe hors modules et relecture exacte OK. Rendu et synchronisation non testés.

- Intégration paysagère : patine olive irrégulière et dépôts sédimentaires modulés par les bruits existants dans le shader des murs. Effet chromatique uniquement, hauteur mondiale (pas distance au terrain local), uSea conservé ; aucun ajout de végétation géométrique ni changement de carte. Syntaxe JS hors modules et relecture exacte OK, GLSL et rendu non testés.

- Identité Empire : plaque rouge terre et trident bronze en relief sur le sceau des casernes, six maillages supplémentaires par caserne, masqués avec le sceau ouvert. Modèle partagé, pas de signalétique textuelle ni modification des collisions. Syntaxe hors modules et relecture exacte OK ; rendu non testé.

- Anatomie héros : reliefs nasaux Murène, articulations Crabe, animation des huit bras courts Seiche, seize reliefs de ventouses Calamar. 26 maillages supplémentaires, géométries partagées. Syntaxe hors modules et relecture exacte OK ; rendu non testé.

- Immersion : oscillation plus lente des algues et herbiers, dérive des particules avec composante de courant commune, inclinaison légère des poissons décoratifs, plancton ralenti. Pas de nouvelles lumières ni variation supplémentaire liée à la profondeur. Syntaxe hors modules et relecture exacte OK ; rendu et performances non testés.

- Paysages : strates chromatiques sur les pentes rocheuses, masque de transition sable/roche existant conservé, retrait local des flancs des rochers aux trois LOD pour suggérer une corniche. Aucun changement de hauteur terrain, placement ou règles ; pas de nouveaux surplombs jouables. Syntaxe hors modules et relecture exacte OK ; rendu non testé.

- Caméra : amortissement rotation, recentrage et altitude normalisé au temps (réponse 60 Hz conservée, pas plafonné à 100 ms), flou cinéma réduit. Calcul isolé vérifié à 30/60/120 Hz, syntaxe hors modules et relecture exacte OK. Zoom, commandes et champ de vision inchangés ; rendu et interaction non testés.

- Finitions matériaux : rugosité par défaut peau 0.76, décor 0.94 (surcharges explicites conservées), caustiques moins cyan, contraste secondaire des textures réduit en haute qualité. Aucun changement spécifique de métallisation. Syntaxe hors modules et relecture exacte OK ; GLSL, rendu et compilation non testés.

- Stabilisation : cache noDepth invalidé à la création et suppression des effets temporaires (Fracas, Éclair, Encre, Mirage), pour éviter références obsolètes et exclusions manquantes des passes cinéma. Vérifié par lecture : p.g est bien construit dans buildProps et positionné au milieu des herses ; makePropMesh marque cat=prop et crée ses matériaux localement. Syntaxe hors modules et relecture exacte OK. Aucun test navigateur, GLSL ou mémoire exécuté.

- Audit performances : instanciation par cellules, géométries LOD partagées et réglages qualité relus. Recalcul des sphères de visibilité lors du changement effectif de géométrie LOD pour éviter un culling basé sur l'ancien relief. Coût ponctuel au changement de qualité, pas de mesure FPS ni mémoire. Syntaxe hors modules et relecture exacte OK.

- Revue fonctionnelle V3/V4 : heroNearHerse, stepWinAll, alertHerse, useSkill, resetProps, syncProp, stepProps et stepDash identiques textuellement. castSkill relu : modifications visuelles, mêmes règles de recharge et événements. Correction du lot précédent : computeBoundingSphere sur InstancedMesh uniquement, sur geometry pour Mesh simple (piliers, arches, coraux). Aucun test intégré, sauvegarde ou sélection exécuté. Syntaxe hors modules et relecture exacte OK.

- Enrichissement architectural : couronnement discontinu en blocs de pierre, déterministe, un lot instancié à partir de qualité 3. Saillie maximale 0.10 m au-dessus du sommet théorique, sans modification des obstacles. Risque de recouvrement par la déformation du shader de mur ; rendu à vérifier. Syntaxe hors modules et relecture exacte OK.

- Intégration paysagère : cinq petits fragments semi-enfouis par pied de pilier ou arche, déterministes, deux lots instanciés maximum, qualité >=3. Aucun obstacle ajouté ; emprise visuelle à vérifier. Correction de rebuildObjects : retrait des anciens objets de qualityMeshes avant reconstruction, y compris les ornements de murs existants. Syntaxe hors modules et relecture exacte OK, pas de rendu ni typecheck.

- Paysage : dépôts sédimentaires colorés sans hauteur supplémentaire, variantes de roches aplaties, massifs d'algues de largeur variable, galets bas instanciés en qualité >=3 (base 72 modulée par densité et qualité). Les galets consomment des tirages aléatoires supplémentaires en fin de buildDecor ; effet sur les tirages ultérieurs à vérifier. Aucun obstacle ajouté. Syntaxe hors modules et relecture exacte OK, pas de rendu/typecheck.

- Identité héros : onze volumes ventraux de Murène, bord de carapace Crabe, relief dorsal Seiche avec matériau de camouflage partagé, bord de manteau Calamar. 14 maillages supplémentaires, matériaux existants, aucune règle modifiée. Visibilité des détails, intersections et coût de rendu à vérifier. Syntaxe hors modules et relecture exacte OK.

- Éclairage : faisceaux désaturés, opacité animée 0.014–0.026 contre 0.035–0.060, facteur 0.35 en grotte, oscillations ralenties, lumière hémisphérique plus neutre et sol plus chaud, halos des cheminées atténués. Aucun ajout de source lumineuse ni changement de détection. Syntaxe hors modules et relecture exacte OK. Rendu et lisibilité non vérifiés.

- Matériaux : textures procédurales roche, écailles, rayures et bois ajustées pour réduire les contrastes répétitifs et les dominantes artificielles. Dimensions, nombre de textures et nombre d'échantillonnages inchangés. Métaux non modifiés dans ce lot. Syntaxe hors modules et relecture exacte OK ; rendu non vérifié.

- Accessoires : bronze commun moins saturé et plus rugueux, bague de levier, deux cerclages de cage et verrou solidaire de la porte, deux supports de treuil. Six maillages supplémentaires par ensemble des trois types, matériaux existants, aucune modification des règles ou points de visée. Herses et coffres non modifiés. Syntaxe hors modules et relecture exacte OK ; rendu et animation à vérifier.

- Interface : encadrements des portraits existants, typographie des noms, bordures internes des pouvoirs, dialogues et cartes-titres harmonisés bronze/ivoire/vert sombre. CSS uniquement ; pas de nouveaux portraits, ni modification de grille, événements ou objectifs. Relecture distante exacte OK ; rendu, contraste effectif et responsive non testés.

- Lisibilité tactique : anneaux de sélection et destination plus fins visuellement en segmentation, mélange alpha normal au lieu d'additif, hors tone mapping, pulsation de sélection réduite, destination légèrement élargie et disparition progressive sur durée inchangée. Couleurs des héros, positions, détection et règles conservées. Altitude et objets non modifiés dans ce lot. Syntaxe hors modules et relecture exacte OK ; contraste réel non testé.

- Verticalité : opacité des lignes de projection des héros différenciée (0.88 sélectionné, 0.46 autres, auparavant 0.55). Aucun nouveau maillage, niveaux et règles inchangés. Pas de graduation ni modification des ennemis. Syntaxe hors modules et relecture exacte OK ; lisibilité réelle non testée.

- Identité des lieux : palettes distinctes de lumière principale, ciel et sol pour récif et grotte, appliquées dans le réglage qualité existant. Brouillard de grotte légèrement neutralisé. Intensités et règles inchangées, aucune nouvelle lumière. Pas de troisième ambiance Empire locale dans ce lot. Syntaxe hors modules et relecture exacte OK ; rendu et transition de carte non testés.

- Livraison : menu Démo graphique V4, accès jeu et copie éditeur pour les trois cartes existantes, atelier et retour Échap. Syntaxe ui.js hors modules et relecture exacte OK. Pas de nouvelle carte, pas de mode libre, pas de recette exécutée. Le périmètre des retouches est figé comme candidat à la recette ; fidélité artistique et qualification non établies.

- Recette utilisateur : npm ci OK (15 packages, 0 vulnérabilité signalée). Typecheck bloqué par quatre TS2339 dans capture-v4.mjs. Script retiré car captures abandonnées ; les anciennes instructions de capture sont obsolètes. Nouveau contrôle utilisateur attendu.
