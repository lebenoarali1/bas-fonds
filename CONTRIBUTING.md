# Contribuer

## Mise en route

```
npm install
npm run dev
```

Ouvrir http://localhost:5173. Chaque enregistrement d'un fichier de `src/` reconstruit la page et la recharge. Node.js 20 ou plus récent.

## Avant d'envoyer des changements

```
npm run check
```

Cette commande enchaîne `npm run typecheck` (types JSDoc), `npm test` (tests unitaires) et `npm run build`. Les tests de bout en bout (`npm run e2e`) demandent Chrome et prennent plus de temps : les lancer quand on touche au rendu, aux menus, à l'éditeur, aux grottes, au son ou à l'atelier. On peut n'en lancer qu'une partie : `npm run e2e -- caves audio`. Voir `CLAUDE.md` pour travailler avec Claude Code dans VS Code.

## Conventions

* Langue : français pour les textes affichés, les commentaires et la documentation. Pas de tiret cadratin, pas de points de suspension dans les textes affichés.
* Chaque fichier de `src/` commence par un bloc `@file` : rôle, utilisé par, comment, ce qu'il manipule. Chaque fonction a sa documentation JSDoc avec `@param` et `@returns` typés. Les nouveaux fichiers suivent le même modèle.
* Garder pur ce qui peut l'être (`rules.js`, `level.js`, `species.js`, `keymap.js`, `store.js`) : pas de Three.js, pas de DOM. Ces fichiers sont testés sans navigateur.
* Une règle de jeu se définit une seule fois, dans un module pur, et le moteur comme les tests l'appellent.
* Un nouveau comportement visible ou de règle s'accompagne d'un test : unitaire s'il est pur, de bout en bout sinon.
* Pas de fichier image, son ou modèle : tout est généré par le code.

## Ajouter une touche

1. Ajouter l'action dans `ACTIONS` de `keymap.js` (identifiant, libellé, groupe, touches par défaut).
2. Traiter l'action dans le `switch` des touches de `main.js`.
3. Si une phrase d'aide cite la touche, la composer avec `describe('identifiant')` dans `ui.js`, pour qu'elle suive les réaffectations.
4. Ajouter un test dans `tests/keymap.test.js`.

## Ajouter une créature

Voir la section Les espèces de `ARCHITECTURE.md`.

## Messages de commit

Une ligne courte à l'impératif, en français, qui dit ce qui change et non comment (par exemple : Ajouter les contours des PNJ sur la touche H).
