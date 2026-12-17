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
Attaques non retravaillées, sons des mécanismes non traités, composition spécifique du Bagne et intégration végétation/ruines non approfondies, contraste et vision 3D non validés. Le script de qualification lui-même n'a pas été exécuté. Pas de compilation, écoute, rendu ou E2E V4 vérifié. Les anomalies V3 préexistantes restent à distinguer des régressions V4.
## Avancement
Estimations de réalisation par lot (pas des taux de tests réussis) : audit 100, eau 85, sable 75, architecture 90, héros 70, animations 80, UI/son 90, tests/optimisation 35. Avec le barème fixe du journal : global 77 %, prototype 78,75 % (79 % arrondi). Correction du précédent chiffre prototype 81 %, qui ne correspondait pas au barème. Aucune progression de validation par création de ce document.
## Décision
Suspendre les changements artistiques jusqu'à une première recette réelle. Pas de fusion, publication ou service payant. Critères de sortie : build réussi, anomalies bloquantes traitées, non-régression établie, validation artistique humaine et performances acceptées.
