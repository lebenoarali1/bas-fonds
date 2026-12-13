/**
 * @file Code mort (TEC17) : liste les exports de src/ qu'aucun autre fichier de src/, de tests/ ou d'e2e/ n'importe, et les fonctions et constantes de haut niveau jamais citées ailleurs que dans leur définition.
 *
 * Rôle : aider à retirer ce qui ne sert plus. Utilisé par : `node scripts/mort.mjs`. Comment : lecture de texte par expressions régulières, sans exécuter le code ; c'est une liste de pistes à vérifier à la main,
 * pas une preuve (un nom lu seulement par le panneau Debug ou par un test est vivant). Manipule : les fichiers de src/, tests/, e2e/ et scripts/.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** @param {string} d @returns {string[]} */
const files = (d) => readdirSync(d).filter((f) => /\.(m?js)$/.test(f)).map((f) => join(d, f));
const src = files('src'), others = [...files('tests'), ...files('e2e'), ...files('scripts')];
const text = Object.fromEntries([...src, ...others].map((f) => [f, readFileSync(f, 'utf8')]));
const esc = (/** @type {string} */ s) => s.replace(/[$]/g, '\\$&');
let nExp = 0, nLoc = 0;
console.log('Exports jamais importés ailleurs que dans leur fichier :');
for (const f of src) {
  const names = [...text[f].matchAll(/^export (?:async )?(?:function\*? |const |let |class )([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  for (const n of names) {
    const re = new RegExp('(?<![\\w$.])' + esc(n) + '(?![\\w$])');
    const used = Object.entries(text).some(([g, t]) => g !== f && re.test(t));
    if (!used) { nExp++; const inside = (text[f].match(new RegExp('(?<![\\w$.])' + esc(n) + '(?![\\w$])', 'g')) || []).length; console.log('  ' + f + ' : ' + n + (inside > 1 ? ' (utilisé dans son fichier)' : ' (jamais utilisé)')); }
  }
}
console.log('\nFonctions et constantes de haut niveau citées une seule fois (leur définition) :');
for (const f of src) {
  const names = [...text[f].matchAll(/^(?:function\*? |const |let )([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]);
  for (const n of names) {
    const re = new RegExp('(?<![\\w$.])' + esc(n) + '(?![\\w$])', 'g');
    if ((text[f].match(re) || []).length <= 1 && !Object.entries(text).some(([g, t]) => g !== f && re.test(t))) { nLoc++; console.log('  ' + f + ' : ' + n); }
  }
}
console.log('\n' + nExp + ' export(s) et ' + nLoc + ' définition(s) à examiner.');
