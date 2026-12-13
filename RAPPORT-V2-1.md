# Rapport v2.1

Branche `v2.1/retours`, issue de `v2/mission-1` (c0f83f7). Version du paquet inchangée (0.9.0).

## État de départ

- main : fb828ee. v2/mission-1 : c0f83f7.
- `npm run check` : types sans erreur, 261 tests unitaires, construction 1073 Ko.
- Note : VER04 est remplacée par VER09 (B redescend d'un niveau).

### Durées des tests de bout en bout au départ (rendu logiciel, 2 coeurs, sans carte graphique)

Tous verts. Total : 2326 s.

| Fichier | Durée (s) | Tests réussis |
| --- | --- | --- |
| alertcos | 289 | 19 |
| ambus | 141 | 6 |
| attac | 24 | 8 |
| audi | 64 | 3 |
| bagne-editeu | 10 | 1 |
| captur | 78 | 11 |
| cave | 156 | 4 |
| char | 50 | 11 |
| cliff | 20 | 1 |
| detectio | 29 | 6 |
| dialo | 76 | 7 |
| edito | 313 | 19 |
| hazard | 44 | 10 |
| highligh | 13 | 8 |
| mission | 311 | 10 |
| order | 30 | 8 |
| prop | 224 | 21 |
| save | 52 | 8 |
| scenario | 14 | 1 |
| skill | 121 | 12 |
| u | 111 | 14 |
| viewe | 10 | 6 |
| visio | 57 | 12 |
| wall | 89 | 13 |

## Lignes livrées

| Ligne | Commit | Remarque |
| --- | --- | --- |
| ATE09, ANI04, TEC15 | lot 1 | Un seul commit pour les trois lignes : elles touchent les mêmes fonctions de `main.js` et `creatures.js`. Test rouge ANI04 : `attackers.e2e.mjs` échoue sur le build de départ (pas de repère de gueule, pas de `faults`). Lot 1 : attackers, robustesse, attack, chars, highlight, viewer verts. |

## Non livré

Rien à ce stade.

## Journal des décisions

- ATE09 : la raie d'ambiance est une instance de `makeRaie` à l'échelle `RAIE_AMBIANCE_SCALE` (1,5). Option écartée : garder un second modèle. La clé `manta` est ignorée au chargement des réglages.
- ANI04 : toute espèce de rôle garde ou neutre peut attaquer (`canAttack`). Le repère `mouth` est mesuré sur un modèle neuf (taille de l'atelier incluse).
- TEC15 : chaque étape de simulation est gardée (`guarded`) : l'erreur est consignée une fois, l'étape fautive est réparée (`heal`), le jeu continue.

## Hypothèses

- Le test de bout en bout des attaques réduit le décalage du cône (`ahead`) du requin et de la raie à 1,2 m sur l'instance : la portée de capture (3 m) est comptée depuis le garde, et leur sommet de cône est plus loin (3,2 et 3 m). Trou : un requin ou une raie immobile ne peut pas capturer un héros qu'il voit à moins de 3 m, il faut qu'il s'approche.

## Trous

- Voir hypothèses.

## Non vérifié

- Vraie carte graphique, voix et sons, Windows, autres navigateurs, tactile, ressenti de jeu, rendu des falaises et du toit.

## À jouer

- Cônes Étendus sur la cour, cônes 3D des globes, ronde en hauteur, toit, voix, étapes, menu Missions.

## Défaire en un point

- `VISION_HIGH_SHAPE`, cônes Standard, palette Classique, pause dialogues en option, voix Aucune.
