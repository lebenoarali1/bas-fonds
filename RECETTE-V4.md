# Bas Fonds V4 — Bilan et recette
17 décembre 2026 — candidat à la recette, non validé.
## Périmètre
Branche v4 uniquement, issue de v3 9f71e4715d94187302caf15f6c5dd4531e0d9a4d. Main et v3 protégées. Les changements de matériaux et modèles sont partagés entre cartes : le Bagne est la cible de validation prioritaire, pas un périmètre d'exécution isolé.
## Bilan
Palette mate, lumière et brouillard, sable ondulé, roches et arches déformées, maçonnerie procédurale, végétation olive, quatre héros et gardes adoucis, objets patinés, HUD bronze/ivoire, sons et effets des quatre pouvoirs. Optimisations ciblées de géométrie, matériaux et ombres. Aucun changement intentionnel des règles ou cartes. Pas de preuve de non-régression.
## Recette
Tous les critères ci-dessous sont NON EXÉCUTÉS. Noter OK/KO/non applicable, qualité, carte, altitude, étapes de reproduction et résultat observé.
| ID | Contrôle | Critère d'acceptation |
|---|---|---|
| ART01 | Bagne, départ et parcours | Palette sobre, profondeur lisible, ambre localisé, pas de saturation excessive |
| ART02 | Roches, arches, murs, sable | Formes naturelles, maçonnerie crédible, pas de passage visuellement obstrué |
| ART03 | Héros et gardes | Silhouettes distinctes, repos naturel, attaque identifiable |
| ART04 | Six qualités disponibles selon matériel | Pas de shader cassé, décor lisible, transitions sans erreur |
| ART05 | Récif et grotte | Pas de régression visuelle due aux modèles partagés |
| UI01 | Sélection, détection, recharge, altitude | États distincts, texte lisible, commandes accessibles |
| UI02 | Écran étroit et large | Pas de chevauchement bloquant ; altitude accessible |
| JEU01 | Niveaux 0/6/12/18/24 m | Déplacements et obstacles conformes à V3 |
| JEU02 | Quatre pouvoirs | Portées, recharges, effets et règles conformes à V3 |
| JEU03 | Gardes et alertes | Zones de vision lisibles, comportement et alertes inchangés |
| JEU04 | Bagne complet | Objectifs, scènes, sauvetages, sortie des quatre héros |
| JEU05 | Sauvegarde/chargement, éditeur | Compatibilité et absence de perte de données |
| SON01 | Ambiance, nage, pouvoirs, alertes | Sons distincts, alertes audibles, pas de saturation |
| TEC01 | npm ci, typecheck, unitaires, build | Tous les codes de sortie à zéro |
| TEC02 | E2E complet | Aucun nouvel échec par rapport à V3 mesurée dans les mêmes conditions ; anomalies bloquantes résolues |
| TEC03 | Profil des trois cartes | Comparaison V3/V4 à matériel, qualité et scénario identiques ; seuil à convenir |
| TEC04 | Changements répétés de carte/qualité | Pas d'erreur WebGL ni croissance mémoire persistante constatée |
## Exécution
Depuis le dépôt local : git fetch origin ; git switch v4 ; git pull --ff-only origin v4 ; node scripts/qualify-v4.mjs --full. Node >=20, Chrome, accès npm. Transmettre qualification-v4/ (logs et JSON). Pour essai manuel : npm run dev, ouvrir l'adresse affichée. Aucun besoin de capture.
## Écarts et limites
La posture et les attaques ont été retouchées, les mécanismes sonorisés, les matériaux et silhouettes enrichis, la caméra amortie selon le temps. La composition spécifique du Bagne reste celle de V3 : aucune reconstruction de carte, aucun nouveau surplomb jouable. L'illustration de référence est une cible artistique, pas une capture du moteur. La ressemblance effective, la lisibilité de la détection et la qualité sonore restent à constater. Le script de qualification lui-même n'a pas été exécuté. Pas de compilation, écoute, rendu ou E2E V4 vérifié. Les anomalies V3 préexistantes restent à distinguer des régressions V4.
## Inventaire de livraison
- main.js : palette, relief, végétation, maçonnerie, particules, caméra, pouvoirs visuels, cache transparences, LOD et ombres.
- materials.js : rugosités, caustiques, contraste des textures.
- creatures.js : silhouettes, palettes, poses et animations des héros et gardes.
- propmesh.js : lanternes, patine et emblème de caserne.
- audio.js : ambiance, nage, pouvoirs et mécanismes.
- shell.html : HUD bronze/ivoire, états et accessibilité.
- scripts/qualify-v4.mjs : qualification locale et rapports ; scripts/capture-v4.mjs : ancien outil, hors recette demandée.
- RAPPORT-V4.md : historique des lots.
## Risques résiduels et priorités
P0 : installation, typecheck, build, démarrage et compilation des shaders ; P1 : collisions et lisibilité des obstacles, quatre pouvoirs, détection, mission complète, sauvegardes et éditeur ; P2 : fidélité artistique, audio, fluidité et mémoire. Ces priorités sont proposées, pas des anomalies observées. Vérifier les six qualités et les trois cartes. Comparer à V3 dans les mêmes conditions avant d'attribuer une régression.
## Premier essai manuel
```sh
git fetch origin
git switch v4
git pull --ff-only origin v4
npm ci
npm run check
npm run dev
```
Ouvrir l'adresse affichée. Ne pas écraser de modifications locales. Commencer par le Bagne en qualité moyenne, puis haute et cinéma si disponible. Observer le départ, les arches, les herses, les quatre héros, les changements d'altitude et les pouvoirs. Pour qualification complète, utiliser la commande de la section Exécution. Aucun service payant ni capture requis.
## Avancement
Estimation de réalisation maintenue à 90 % global et prototype, arrondie et indicative. Les 17 critères de recette restent non exécutés : 0/17 validés. Les contrôles statiques et calculs isolés consignés dans le journal ne remplacent pas la recette.
## Décision proposée
Figer le candidat jusqu'au retour humain. Pas de fusion, publication ou service payant. Critères de sortie : build réussi, anomalies bloquantes traitées, non-régression établie, validation artistique humaine et performances acceptées.

## Accès démo graphique V4
Depuis le titre, choisir « Démo graphique V4 ». Trois cartes existantes : Bagne, Grand récif, Grande grotte. Pour chacune : Explorer en jeu (règles normales, progression et dangers actifs), Observer dans l’éditeur (copie), ou Atelier des personnages. Le choix de carte est mémorisé comme dans le menu Missions. Ce n’est pas une nouvelle carte de démonstration ni un mode libre invulnérable. Vérifier ouverture, retour et Échap, lancement des trois cartes, copie éditeur et atelier. Les évolutions postérieures au premier dossier sont détaillées dans RAPPORT-V4.md. Aucun résultat de compilation ou recette acquis.
