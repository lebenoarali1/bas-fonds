/**
 * @file Interface : écrans (titre, sélection, options, commandes, atelier, crédits, pause, fin), barre des héros, journal, menu de qualité.
 *
 * Rôle : tout le DOM autour du jeu. Le jeu lui-même reste dans main.js ; ici on ne touche qu'aux éléments de la page.
 * Utilisé par : main.js (createUI avec les actions à appeler : jouer, éditer, atelier, qualité, touches).
 * Comment : createUI construit les écrans une fois, puis les affiche par le nom d'écran (show, go). Les textes d'aide sont déduits
 * de keymap.js pour suivre les touches réaffectées. L'écran Atelier lit l'état de la visionneuse via les commandes de main.js.
 * La barre des héros porte, par puce, la pastille de compétence (skills.js) et l'anneau de secours du blessé.
 * Manipule : le DOM (classes et attributs de body), keymap.js, rules.js (difficulté), skills.js (noms des compétences), level.js (liste des niveaux), species.js (atelier).
 */

import { el, $ } from './dom.js';
import { ACTIONS, FIXED, describe, labelOf, tokenOf, rebind, defaultMap, byKeyAction } from './keymap.js';
import { DIFFICULTY, CONE_SCALE, CONE_PALETTES } from './rules.js';
import { skillOf } from './skills.js';
import { TRAITS } from './chars.js';
import { store } from './store.js';
import { describeSave, fmtTime as saveTime } from './saves.js';
import { resolveScrollKeys } from './tutorials.js';
import { genParams, SIZES, SIZE_NAMES, GEN_RANGES } from './level.js';
import { SPECIES, SPECIES_KEYS, colorOf, castsGroundShadow, speciesByRole } from './species.js';

/**
 * Durée lisible en français : minutes et secondes.
 * @param {number} s durée en secondes
 * @returns {string} par exemple « 2 min 05 s »
 */
export const fmtTime = (s) => { const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ' min ' + String(r).padStart(2, '0') + ' s'; };

const LEVELS = [
  { id: 'recif', name: 'Grand récif', desc: 'Carte de 220 par 220 : récifs, forêts d\'algues, canyon profond, sources chaudes et quatre failles dans la falaise. Objectif : atteindre l\'épave.' },
  { id: 'grotte', name: 'Grande grotte', desc: 'Une seule falaise creusée de six salles géantes qui s\'enchaînent : galerie des lanternes, sources chaudes, gouffre, grande nef où veille une baleine. Un passage étroit et gardé coupe au plus court. Objectif : atteindre l\'épave.' },
  { id: 'bagne', kind: 'mission', dur: 'environ 28 min', name: 'Mission 1 : le Bagne de la Vase', desc: 'Quatre évadés, un bagne de l\'Empire de la Spirale. Seiche est libre au départ : elle libère Murène, puis Crabe et Calamar. Cour aux lanternes, grande herse, sortie à quatre. Environ 28 minutes.' },
  { id: 'gen', name: 'Carte générée', desc: 'Une carte tirée d\'une graine : la même graine redonne toujours la même carte. Taille, densité et ennemis réglables.' },
];
const ROLE_NAMES = { hero: 'héros', guard: 'garde', sonar: 'garde sonar', neutral: 'PNJ neutre' };
const QUAL_SHORT = ['Le plus léger', 'Textures de base', 'Relief, décor complet', 'Ombres, bloom, formes lissées', 'Lanternes, relief fin', 'Tout au maximum'];

/**
 * Construit toute l'interface HTML : écrans (titre, sélection de niveau, options, commandes, crédits, atelier, pause, fin), barre des héros, journal d'évènements et menu de qualité. Ne touche que le DOM : les actions du jeu passent par api.
 * @param {any} api services de main.js : game, HEROES, QUAL, opts, audio, atelier, start, pause, setQ, openEditor, levelInfo, saved, etc.
 * @returns {{show:Function,go:Function,escape:Function,menuNote:Function,setSteps:Function,log:Function,clearLog:Function,buildHeroBar:Function,refreshHeroBar:Function,setSelected:Function,refreshHint:Function,hintHtml:Function,toggleQuality:Function,closeQuality:Function,updateQualityLabel:Function,renderEnd:Function,renderSelect:Function,fillQuality:Function,notice:Function,renderAtelier:Function,refreshSaves:Function,atelierTick:Function,openParchemin:Function,capturing:boolean}} commandes de l'interface
 */
export function createUI(api) {
  const { game, HEROES, QUAL, opts, audio } = api;
  const layer = $('#layer'), chipsEl = $('#chips'), logEl = $('#log'), qpop = $('#qpop');
  const scr = {};
  let capture = null; // { id, btn }
  /** @type {any} */ let keysMsg = null;
  /** @type {HTMLElement|null} */ let foot = null;
  /** @type {ReturnType<typeof setTimeout>|0} */ let footT = 0;
  const footTxt = 'Prévu pour PC : souris et clavier. L\'écran tactile fonctionne en mode de secours.';

  /**
   * Crée un écran plein cadre dans la couche d'interface et le mémorise sous son identifiant.
   * @param {string} id identifiant, préfixé s- dans le DOM
   * @param {string} [cls] classes CSS supplémentaires
   * @returns {HTMLElement}
   */
  function screen(id, cls = '') { const s = el('section', 'scr ' + cls); s.id = 's-' + id; layer.appendChild(s); scr[id] = s; return s; }
  /**
   * Bouton de menu avec une légende facultative.
   * @param {string} label texte
   * @param {string} [cls] classes CSS
   * @param {(() => void)|null} [fn] action au clic
   * @param {string} [sub] légende en petit sous le texte
   * @returns {HTMLButtonElement}
   */
  const btn = (label, cls, fn, sub) => { const b = el('button', 'mb ' + (cls || ''), label + (sub ? '<i>' + sub + '</i>' : '')); if (fn) b.addEventListener('click', fn); return b; };
  /**
   * Carte de contenu avec un titre.
   * @param {string} title titre
   * @param {boolean} [wide] vrai pour une carte large
   * @returns {HTMLElement}
   */
  const panel = (title, wide) => { const p = el('div', 'pn' + (wide ? ' wide' : ''), '<h2>' + title + '</h2>'); return p; };
  /**
   * Enregistre les réglages dans le navigateur.
   */
  const saveOpts = () => { store.set('opts', opts); };

  /* ---------- titre */
  /** @type {HTMLButtonElement|null} */ let contBtn = null;
  const sMenu = screen('menu');
  {
    const inn = el('div', 'in');
    inn.appendChild(el('div', 'brand', '<small>Tactique furtive</small><h1>Bas Fonds</h1><p>Stealth tactique en temps réel. Version de test 0.9 : cartes générées, éditeur de niveaux avec export, atelier des personnages et attaques des gardes.</p>'));
    const list = el('div', 'mlist');
    list.appendChild(btn('Jouer', 'big', () => api.start()));
    list.appendChild(btn('Démo graphique V4', '', () => go('demoV4'), 'trois environnements et atelier'));
    contBtn = btn('Continuer', '', () => { const l = api.saves.latest(); if (l) api.saves.load(l.id); }, 'aucune sauvegarde'); contBtn.disabled = true; list.appendChild(contBtn);
    list.appendChild(btn('Charger une partie', '', () => go('saves'), 'dix emplacements, sauvegarde rapide'));
    list.appendChild(btn('Missions', '', () => go('missions'), 'les missions du jeu'));
    list.appendChild(btn('Cartes et éditeur', '', () => go('select'), 'choisir, créer, modifier'));
    list.appendChild(btn('Atelier des personnages', '', () => api.atelier.open()));
    list.appendChild(btn('Options', '', () => go('options')));
    list.appendChild(btn('Commandes', '', () => go('keys')));
    list.appendChild(btn('Plein écran', '', () => api.fullscreen()));
    inn.appendChild(list);
    foot = el('div', 'foot', footTxt); inn.appendChild(foot);
    sMenu.appendChild(inn);
  }

  /* ---------- accès direct aux environnements de démonstration V4 */
  const sDemo = screen('demoV4', 'dim');
  const demoBox = panel('Démo graphique V4', true); sDemo.appendChild(demoBox);
  demoBox.appendChild(el('div', 'note', 'Les cartes existantes utilisent le nouveau rendu. Choisissez un environnement jouable ou examinez les personnages dans l’atelier. Les règles normales du jeu restent actives.'));
  for (const id of ['bagne', 'recif', 'grotte']) {
    const lv = LEVELS.find(l => l.id === id);
    if (!lv) continue;
    const card = el('div', 'lc', '<b>' + lv.name + '</b>' + lv.desc);
    const acts = el('div', 'acts');
    acts.append(btn('Explorer en jeu', 'big', () => { game.sel.level = id; api.saveSel(); api.levelChanged(); api.start(); }),
      btn('Observer dans l’éditeur', '', () => { game.sel.level = id; api.saveSel(); api.levelChanged(); api.openEditor('copy'); }));
    card.appendChild(acts); demoBox.appendChild(card);
  }
  demoBox.appendChild(btn('Atelier des personnages', '', () => api.atelier.open(), 'observer les modèles et animations'));
  demoBox.appendChild(btn('Retour', '', () => go('menu')));

  /* ---------- missions (UI11) */
  const sMis = screen('missions', 'dim');
  const misBox = panel('Missions', true); sMis.appendChild(misBox);
  const misList = el('div', 'cards'); misBox.appendChild(misList);
  /** Reconstruit la liste des missions livrées : description, héros, durée, difficulté choisie, et les deux boutons. */
  function renderMissions() {
    misList.innerHTML = '';
    LEVELS.filter((lv) => lv.kind === 'mission').forEach((lv) => {
      const card = el('div', 'lc mission', '<b>' + lv.name + '</b>' + lv.desc), meta = el('div', 'note');
      const dif = /** @type {any} */ (DIFFICULTY)[game.sel.diff];
      meta.textContent = 'Héros : Seiche, Murène, Crabe, Calamar. Durée ' + (lv.dur || 'non indiquée') + '. Difficulté : ' + (dif ? dif.label : game.sel.diff) + '.';
      const acts = el('div', 'acts');
      acts.append(btn('Jouer la mission', 'big', () => { game.sel.level = lv.id; api.saveSel(); api.levelChanged(); api.start(); }), btn('Ouvrir une copie dans l\'éditeur', '', () => { game.sel.level = lv.id; api.saveSel(); api.levelChanged(); api.openEditor('copy'); }));
      card.append(meta, acts); misList.appendChild(card);
    });
  }
  misBox.appendChild(btn('Retour', '', () => go('menu')));

  /* ---------- sélection */
  const sSel = screen('select', 'dim');
  const selBox = panel('Cartes et éditeur', true); sSel.appendChild(selBox);
  const selLevels = el('div', 'cards'), selGen = el('div', 'genbox'), selTools = el('div', 'acts'), selNote = el('div', 'note'), selRecap = el('div', 'lvinfo');
  const pvCv = el('canvas', 'pv'); pvCv.width = pvCv.height = 180;
  const selFile = el('input'); selFile.type = 'file'; selFile.accept = '.json,application/json'; selFile.style.display = 'none';
  const selMid = el('div', 'selmid'); const selRight = el('div', 'selright'); selRight.append(selRecap, selTools); selMid.append(el('div', 'selpv', ''), selRight); selMid.firstChild.appendChild(pvCv);
  // trois rubriques : Cartes (choisir, modifier ou copier), Génération (carte tirée d'une graine), Importer et exporter
  const selTabs = el('div', 'seg'), selIo = el('div', 'acts'), selPlay = el('div', 'acts');
  /** @type {'maps'|'gen'|'io'} */ let selTab = 'maps';
  selBox.append(selTabs, selLevels, selGen, selIo, selMid, selNote, selFile);
  const selActs = el('div', 'acts'); selActs.append(btn('Retour', '', () => go('menu')), btn('Jouer cette carte', 'big', () => api.start()));
  selBox.appendChild(selActs);
  /**
   * Affiche un message dans la sélection de niveau et au bas du menu titre.
   * @param {string} m texte
   */
  const notice = (m) => { selNote.textContent = m; if (foot) { foot.textContent = m; clearTimeout(footT); footT = setTimeout(() => { foot.textContent = footTxt; }, 6000); } };
  /** Met une date en forme courte en français (jour, mois, heure) ; chaîne vide si la date est invalide. */
  const when = (t) => { try { return new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
  /**
   * Choisit un niveau dans la sélection, enregistre le choix et le charge.
   * @param {string} id 'recif', 'grotte', 'gen' ou 'slot:identifiant'
   */
  function changeLevel(id) { selTab = id === 'gen' ? 'gen' : 'maps'; game.sel.level = id; api.saveSel(); api.levelChanged(); selNote.textContent = ''; renderSelect(); }
  /**
   * Dessine l'aperçu du niveau choisi : relief, gardes colorés par espèce, objectif et départ.
   */
  function drawPreview() {
    const g = pvCv.getContext('2d'), S = pvCv.width, geo = api.levelGeom(), P = (x, z) => [(x / geo.mw * 0.5 + 0.5) * S, (z / geo.mw * 0.5 + 0.5) * S];
    g.clearRect(0, 0, S, S); try { g.drawImage(api.previewCanvas(), 0, 0, S, S); } catch (e) { /* aperçu indisponible */ }
    geo.enemies.forEach((e) => { const [x, y] = P(e.x, e.z); g.fillStyle = colorOf(e.kind); g.beginPath(); g.arc(x, y, 3, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(0,0,0,.6)'; g.lineWidth = 1; g.stroke(); });
    const [gx, gy] = P(geo.goal.x, geo.goal.z); g.fillStyle = '#ffd25a'; g.beginPath(); g.moveTo(gx, gy - 7); g.lineTo(gx + 6, gy); g.lineTo(gx, gy + 7); g.lineTo(gx - 6, gy); g.closePath(); g.fill(); g.strokeStyle = '#4a3200'; g.stroke();
    const [sx, sy] = P(geo.start.x, geo.start.z); g.fillStyle = '#7dffb0'; g.fillRect(sx - 5, sy - 5, 10, 10); g.strokeStyle = '#06331a'; g.strokeRect(sx - 5, sy - 5, 10, 10);
  }
  /**
   * Affiche ou masque les réglages de la carte générée (graine, taille, densité, ennemis, zones, canyon).
   */
  function renderGen() {
    selGen.innerHTML = ''; selGen.style.display = selTab === 'gen' ? '' : 'none'; if (selTab !== 'gen') return;
    const g = genParams(game.sel.gen), upd = (patch) => { game.sel.gen = genParams({ ...game.sel.gen, ...patch }); api.saveSel(); api.levelChanged(); renderSelect(); };
    /** Construit une ligne de réglage : libellé, contrôle et valeur affichée facultative. */
    const row = (label, ctl, val) => { const r = el('div', 'r2'); r.appendChild(el('span', 'lb', label)); const w = el('div', 'gc'); w.appendChild(ctl); if (val != null) w.appendChild(el('span', 'gv', val)); r.appendChild(w); return r; };
    const seed = el('input'); seed.type = 'number'; seed.min = '0'; seed.max = '4294967295'; seed.value = String(g.seed); seed.className = 'num'; seed.setAttribute('aria-label', 'Graine');
    seed.addEventListener('change', () => upd({ seed: seed.value === '' ? 1 : +seed.value }));
    const rnd = el('button', 'sb', 'Au hasard'); rnd.addEventListener('click', () => upd({ seed: 1 + Math.floor(Math.random() * 999999) }));
    const sw = el('div', 'gc'); sw.append(seed, rnd);
    const r0 = el('div', 'r2'); r0.append(el('span', 'lb', 'Graine'), sw);
    const size = el('div', 'seg2'); Object.keys(SIZES).forEach((k) => { const b = el('button', 'tb' + (g.size === k ? ' on' : ''), SIZE_NAMES[k] + ' <i>' + SIZES[k] * 2 + ' m</i>'); b.addEventListener('click', () => upd({ size: k })); size.appendChild(b); });
    /** Construit un curseur du générateur lié à la clé key ; la valeur est appliquée au relâchement. */
    const rng = (key, min, max, step, fmt) => { const i = el('input'); i.type = 'range'; i.min = min; i.max = max; i.step = step; i.value = g[key]; i.setAttribute('aria-label', key); const v = el('span', 'gv', fmt(g[key])); i.addEventListener('input', () => { v.textContent = fmt(+i.value); }); i.addEventListener('change', () => upd({ [key]: +i.value })); const w = el('div', 'gc'); w.append(i, v); return w; };
    /** Construit une ligne libellé et contrôle sans valeur affichée. */
    const r = (lab, w) => { const x = el('div', 'r2'); x.append(el('span', 'lb', lab), w); return x; };
    const can = el('button', 'tg' + (g.canyon ? ' on' : ''), g.canyon ? 'Oui' : 'Non'); can.addEventListener('click', () => upd({ canyon: !g.canyon }));
    const fau = el('button', 'tg' + (g.faults ? ' on' : ''), g.faults ? 'Oui' : 'Non'); fau.addEventListener('click', () => upd({ faults: !g.faults }));
    const shape = el('div', 'seg2'); [['square', 'Carré'], ['cave', 'Grotte à salles']].forEach(([k, n]) => { const b = el('button', 'tb' + (g.shape === k ? ' on' : ''), n); b.addEventListener('click', () => upd({ shape: k })); shape.appendChild(b); });
    selGen.append(r0, r('Taille', size), r('Obstacles', rng('density', GEN_RANGES.density[0], GEN_RANGES.density[1], 0.1, (v) => Math.round(v * 100) + ' %')), r('Ennemis', rng('enemies', GEN_RANGES.enemies[0], GEN_RANGES.enemies[1], 1, (v) => String(v))), r('Zones de décor', rng('zones', GEN_RANGES.zones[0], GEN_RANGES.zones[1], 0.1, (v) => Math.round(v * 100) + ' %')), r('Canyon', can), ...(g.shape === 'cave' ? [r('Salles', rng('rooms', GEN_RANGES.rooms[0], GEN_RANGES.rooms[1], 1, (v) => String(v)))] : [r('Failles de falaise', fau)]));
    selGen.insertBefore(r('Forme de la carte', shape), selGen.children[2]);
  }
  /**
   * Ajoute à la grille les cartes enregistrées dans le navigateur, remplit les boutons de la carte choisie (modifier, exporter, supprimer) et ceux de création et d'import.
   */
  function renderSaved() {
    const list = api.saved.list(), cur = game.sel.level;
    list.forEach((e) => {
      const id = 'slot:' + e.id, on = cur === id, d = e.data, card = el('div', 'lc sv' + (on ? ' on' : '')), tx = el('button', 'svn', '<em>Ma carte</em><b></b><span></span>');
      tx.querySelector('b').textContent = e.name; /** @type {HTMLElement} */ (tx.lastChild).textContent = (d.half * 2) + ' m, ' + (d.enemies.filter((x) => !x.test).length + d.sonars.length) + ' ennemis, ' + d.objects.length + ' objets, ' + when(e.t);
      tx.addEventListener('click', () => changeLevel(id)); card.appendChild(tx); selLevels.appendChild(card);
    });
    // actions sur la carte choisie : une carte enregistrée se modifie sur place, une carte d'origine ou générée s'ouvre en copie
    selTools.innerHTML = '';
    const slot = cur.startsWith('slot:') ? list.find((x) => 'slot:' + x.id === cur) : null;
    selTools.appendChild(btn(slot ? 'Modifier cette carte' : 'Modifier une copie', '', () => api.openEditor('copy')));
    if (selTab === 'maps') selTools.appendChild(btn('Nouvelle carte vierge', '', () => api.openEditor('blank')));
    if (slot) {
      const rm = btn('Supprimer', '', null); let armed = false;
      rm.addEventListener('click', () => {
        if (!armed) { armed = true; rm.textContent = 'Confirmer'; rm.classList.add('on'); setTimeout(() => { armed = false; rm.textContent = 'Supprimer'; rm.classList.remove('on'); }, 3000); return; }
        api.saved.remove(slot.id); game.sel.level = 'recif'; api.saveSel(); api.levelChanged(); renderSelect();
      });
      selTools.appendChild(rm);
    }
    selIo.innerHTML = '';
    const expOne = btn('Exporter la carte choisie', '', () => { const ok = slot ? api.saved.exportOne(slot.id) : api.saved.exportCurrent(); if (!ok) notice('Export impossible dans ce navigateur.'); });
    selIo.append(btn('Importer un fichier', '', () => selFile.click()), expOne, btn('Exporter toutes mes cartes', '', () => { const n = api.saved.exportAll(); notice(n ? n + ' carte(s) exportée(s) dans un seul fichier.' : 'Aucune carte enregistrée à exporter, ou export impossible dans ce navigateur.'); }));
    selIo.style.display = selTab === 'io' ? '' : 'none';
  }
  selFile.addEventListener('change', async () => {
    const f = selFile.files && selFile.files[0]; selFile.value = ''; if (!f) return;
    try { const r = api.saved.importText(await f.text()); if (r.ok) { notice((r.count + (r.dup || 0) > 1 ? r.count + ' carte(s) importée(s)' + (r.dup ? ', ' + r.dup + ' déjà présente(s)' : '') + (r.skipped ? ' (' + r.skipped + ' ignorée(s))' : '') + ', la première est choisie : « ' + r.name + ' »' : 'Niveau « ' + r.name + ' » importé') + (r.errors ? ', avec ' + r.errors + ' erreur(s) à corriger dans l\'éditeur.' : '.')); renderSelect(); } else notice(r.error); } catch (e) { notice('Lecture du fichier impossible.'); }
  });
  /**
   * Reconstruit l'écran de sélection : niveaux, réglages de la carte générée, niveaux enregistrés, héros, difficulté et informations du niveau.
   */
  function renderSelect() {
    const sel = game.sel;
    selTabs.innerHTML = '';
    [['maps', 'Cartes'], ['gen', 'Génération'], ['io', 'Importer et exporter']].forEach(([k, n]) => {
      const b = el('button', 'tb' + (selTab === k ? ' on' : ''), n); b.dataset.tab = k; b.style.minWidth = '110px';
      b.addEventListener('click', () => { selTab = /** @type {any} */ (k); if (k === 'gen' && sel.level !== 'gen') changeLevel('gen'); else { if (k !== 'gen' && sel.level === 'gen') { changeLevel('recif'); return; } renderSelect(); } });
      selTabs.appendChild(b);
    });
    selLevels.innerHTML = ''; selLevels.style.display = selTab === 'maps' ? '' : 'none';
    LEVELS.filter((lv) => lv.id !== 'gen' && lv.kind !== 'mission').forEach((lv) => {
      const b = el('button', 'lc' + (sel.level === lv.id ? ' on' : ''), '<b>' + lv.name + '</b>' + lv.desc);
      b.addEventListener('click', () => changeLevel(lv.id));
      selLevels.appendChild(b);
    });
    renderGen(); renderSaved();
    const c = api.levelInfo();
    selRecap.innerHTML = '<b></b><span>' + c.half * 2 + ' m par ' + c.half * 2 + ' m. ' + c.guards + ' ennemis : ' + c.cones + ' à cône de vision, ' + c.spheres + ' à sphère, ' + c.sonars + ' sonars. ' + c.objects + ' obstacles posés. Distance départ objectif : ' + c.distance + ' m.</span><em class="' + (c.errors ? 'bad' : c.warns ? 'mid' : 'good') + '"></em>';
    selRecap.firstChild.textContent = c.name;
    selRecap.lastChild.textContent = c.errors ? c.errors + ' erreur(s) : ' + c.issues.find((i) => i.sev === 'error').msg : c.warns ? 'Valide, ' + c.warns + ' avertissement(s) : ' + c.issues.find((i) => i.sev === 'warn').msg : 'Niveau valide : l\'objectif est atteignable.';
    drawPreview();
  }

  /* ---------- options */
  const sOpt = screen('options', 'dim');
  const optBox = panel('Options'); sOpt.appendChild(optBox);
  const optBody = el('div'); optBody.style.cssText = 'display:flex;flex-direction:column;gap:10px';
  optBox.appendChild(optBody);
  const optBack = btn('Retour', '', () => go(backTarget())); optBox.appendChild(optBack);
  /**
   * Ligne avec un interrupteur Oui ou Non.
   * @param {string} label libellé
   * @param {()=>boolean} get lit la valeur
   * @param {(v:boolean)=>void} set écrit la valeur
   * @returns {HTMLElement}
   */
  function tgl(label, get, set) {
    const r = el('div', 'r2'); r.appendChild(el('span', 'lb', label));
    const b = el('button', 'tg' + (get() ? ' on' : ''), get() ? 'Oui' : 'Non');
    b.addEventListener('click', () => { set(!get()); b.classList.toggle('on', get()); b.textContent = get() ? 'Oui' : 'Non'; saveOpts(); });
    r.appendChild(b); return r;
  }
  /**
   * Reconstruit l'écran des options : son, affichage, qualité graphique, commandes.
   */
  function renderOptions() {
    optBody.innerHTML = '';
    optBody.appendChild(el('h3', '', 'Son'));
    const rv = el('div', 'r2'); rv.appendChild(el('label', '', 'Volume'));
    const rng = el('input'); rng.type = 'range'; rng.min = '0'; rng.max = '100'; rng.value = String(Math.round(opts.volume * 100)); rng.setAttribute('aria-label', 'Volume');
    rng.addEventListener('input', () => { opts.volume = +rng.value / 100; audio.setVolume(opts.volume); saveOpts(); });
    rng.addEventListener('change', () => audio.play('click'));
    rv.appendChild(rng); optBody.appendChild(rv);
    [['vAmb', 'Ambiance', 'amb'], ['vFx', 'Effets', 'fx'], ['vMusic', 'Musique', 'music']].forEach(([key, label, bus]) => {
      const r = el('div', 'r2'); r.appendChild(el('label', '', label));
      const g = el('input'); g.type = 'range'; g.min = '0'; g.max = '100'; g.value = String(Math.round(opts[key] * 100)); g.setAttribute('aria-label', label);
      g.addEventListener('input', () => { opts[key] = +g.value / 100; audio.setBus(bus, opts[key]); saveOpts(); });
      g.addEventListener('change', () => audio.play('click'));
      r.appendChild(g); optBody.appendChild(r);
    });
    optBody.appendChild(tgl('Couper le son', () => opts.muted, (v) => { opts.muted = v; audio.setMuted(v); }));
    optBody.appendChild(el('h3', '', 'Combat'));
    const ra = el('div', 'r2'); ra.appendChild(el('span', 'lb', 'Mode des gardes'));
    const ag = el('div', 'seg'); ag.id = 'optAttack';
    const modes = [['devore', 'Dévoration'], ['capture', 'Capture'], ['mort', 'Mort'], ['off', 'Aucun']];
    modes.forEach(([key, label]) => {
      const b = el('button', 'tg' + ((opts.attack || 'devore') === key ? ' on' : ''), label);
      b.dataset.k = key;
      b.title = key === 'devore' ? 'Mort définitive après morsure et dialogue de défaite'
        : key === 'capture' ? 'Capture avec possibilité de sauvetage'
          : key === 'mort' ? 'Mort immédiate, sans scène dédiée' : 'Les gardes n’attaquent pas';
      b.addEventListener('click', () => {
        api.setAttackMode(key);
        saveOpts();
        ag.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      });
      ag.appendChild(b);
    });
    ra.appendChild(ag); optBody.appendChild(ra);
    optBody.appendChild(el('h3', '', 'Interactions'));
    optBody.appendChild(tgl('Choix automatique du héros pour les objets', () => opts.autoHero !== false, (v) => { opts.autoHero = v; }));
    optBody.appendChild(tgl('Mémoriser les contours des PNJ (H)', () => opts.hl, (v) => { opts.hl = v; api.setHighlightPref(v); }));
    optBody.appendChild(el('h3', '', 'Affichage'));
    const rb = el('div', 'r2'), brLabel = el('label', '', 'Luminosité');
    const br = el('input'); br.type = 'range'; br.min = '65'; br.max = '180'; br.step = '5'; br.value = String(Math.round(opts.brightness * 100)); br.id = 'optBrightness'; brLabel.htmlFor = br.id;
    const brVal = el('span', '', br.value + ' %');
    br.addEventListener('input', () => { api.setBrightness(+br.value / 100); brVal.textContent = br.value + ' %'; saveOpts(); });
    rb.append(brLabel, br, brVal); optBody.appendChild(rb);
    optBody.appendChild(tgl('Afficher les images par seconde', () => opts.fps, (v) => { opts.fps = v; document.body.classList.toggle('nofps', !v); }));
    optBody.appendChild(tgl('Afficher l\'aide de départ', () => opts.hint, (v) => { opts.hint = v; }));
    optBody.appendChild(tgl('Pause pendant les dialogues', () => opts.pauseDialog, (v) => { opts.pauseDialog = v; }));
    const rc = el('div', 'r2'); rc.appendChild(el('span', 'lb', 'Cônes de vision'));
    const cg = el('div', 'seg'); cg.id = 'optCones';
    Object.entries(CONE_SCALE).forEach(([key, c]) => {
      const b = el('button', 'tg' + (opts.cones === key ? ' on' : ''), c.label); b.dataset.k = key;
      b.title = 'Portée x ' + c.range + ', ouverture x ' + c.fov;
      b.addEventListener('click', () => { api.setCones(key); saveOpts(); cg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
      cg.appendChild(b);
    });
    rc.appendChild(cg); optBody.appendChild(rc);
    const rp = el('div', 'r2'); rp.appendChild(el('span', 'lb', 'Couleurs des cônes'));
    const pg = el('div', 'seg'); pg.id = 'optPalette';
    Object.entries(CONE_PALETTES).forEach(([key, p]) => {
      const b = el('button', 'tg' + (opts.palette === key ? ' on' : ''), p.label); b.dataset.k = key;
      b.addEventListener('click', () => { api.setPalette(key); saveOpts(); pg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); });
      pg.appendChild(b);
    });
    rp.appendChild(pg); optBody.appendChild(rp);
    optBody.appendChild(el('h3', '', 'Qualité graphique'));
    const qb = el('div'); qb.style.cssText = 'display:flex;flex-direction:column;gap:6px'; fillQuality(qb, false); optBody.appendChild(qb);
    optBody.appendChild(el('h3', '', 'Commandes'));
    optBody.appendChild(btn('Voir et modifier les touches', '', () => go('keys', true)));
  }

  /* ---------- commandes */
  const sKeys = screen('keys', 'dim');
  const keyBox = panel('Commandes'); sKeys.appendChild(keyBox);
  const keyBody = el('div', 'kg'), keyMsg = el('div', 'msg');
  const keyActs = el('div', 'acts'); keyActs.append(btn('Retour', '', () => go(backTarget())), btn('Touches par défaut', '', () => { api.setKeymap(defaultMap()); keysMsg = 'Touches par défaut rétablies.'; renderKeys(); }));
  keyBox.append(el('p', '', 'Cliquez sur une touche puis appuyez sur la nouvelle. Échap annule. Une action modifiée n\'a plus qu\'une seule touche.'), keyMsg, keyBody, keyActs);
  /**
   * Reconstruit l'écran des commandes : touches modifiables par action, commandes fixes de la souris.
   */
  function renderKeys() {
    keyBody.innerHTML = ''; keyMsg.textContent = keysMsg || ''; keysMsg = null;
    const groups = [...new Set(ACTIONS.map((a) => a.group))];
    groups.forEach((g) => {
      keyBody.appendChild(el('h3', '', g));
      ACTIONS.filter((a) => a.group === g).forEach((a) => {
        const r = el('div', 'kr'); r.appendChild(el('span', '', a.label));
        const b = el('button', 'kb', describe(api.keymap(), a.id)); b.dataset.id = a.id;
        b.addEventListener('click', () => startCapture(a.id, b)); r.appendChild(b); keyBody.appendChild(r);
      });
    });
    keyBody.appendChild(el('h3', '', 'Souris (fixes)'));
    const f = el('div', 'kfix'); FIXED.forEach(([a, b]) => { f.appendChild(el('span', '', a)); f.appendChild(el('span', '', b)); }); keyBody.appendChild(f);
  }
  /**
   * Attend la prochaine touche pour l'affecter à une action.
   * @param {string} id identifiant d'action
   * @param {HTMLElement} b bouton qui affiche l'attente
   */
  function startCapture(id, b) {
    if (capture) capture.btn.classList.remove('wait');
    capture = { id, btn: b }; b.classList.add('wait'); b.textContent = 'Appuyez sur une touche'; keyMsg.textContent = '';
  }
  window.addEventListener('keydown', (e) => {
    if (!capture) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock'].includes(e.key)) return;
    const c = capture; capture = null; c.btn.classList.remove('wait');
    if (e.code === 'Escape') { c.btn.textContent = describe(api.keymap(), c.id); return; }
    const token = tokenOf(e, byKeyAction(c.id));
    const r = rebind(api.keymap(), c.id, token);
    api.setKeymap(r.map);
    keysMsg = r.displaced.length ? labelOf(token) + ' retirée de : ' + r.displaced.map((id) => ACTIONS.find((a) => a.id === id).label).join(', ') + '.' : null;
    renderKeys();
  }, true);

  /* ---------- pause */
  /* ---------- atelier des personnages */
  const sAt = screen('atelier', 'atelier');
  /** @type {[string, string[]][]} */
  const AT_GROUPS = [['Héros', ['hero']], ['PNJ, gardes et faune', ['guard', 'sonar', 'neutral']]];
  let atInfo = null;
  /** Reconstruit le panneau de l'atelier : espèces, animations, qualité, rotation. */
  function renderAtelier() {
    const A = api.atelier, st = A.state(), sp = SPECIES[st.key];
    sAt.innerHTML = '';
    const p = panel('Atelier des personnages');
    // bouton Retour bien visible : pleine largeur, en haut du panneau, qui reste en place quand on fait défiler
    const back = el('button', 'atb back', '\u2190 Retour au menu'); back.id = 'atBack'; back.addEventListener('click', () => A.close());
    p.insertBefore(back, p.firstChild);
    AT_GROUPS.forEach(([title, roles]) => {
      p.appendChild(el('h3', '', title));
      const row = el('div', 'atrow');
      SPECIES_KEYS.map((k) => SPECIES[k]).filter((s) => roles.includes(s.role)).forEach((s) => {
        const b = el('button', 'atb' + (s.key === st.key ? ' on' : ''), s.label); b.dataset.k = s.key;
        b.addEventListener('click', () => { A.select(s.key); renderAtelier(); }); row.appendChild(b);
      });
      p.appendChild(row);
    });
    p.appendChild(el('h3', '', 'Animation'));
    const ar = el('div', 'atrow');
    sp.anims.forEach((a) => { const b = el('button', 'atb' + (a.id === st.anim ? ' on' : ''), a.label); b.dataset.a = a.id; b.addEventListener('click', () => { A.anim(a.id); renderAtelier(); }); ar.appendChild(b); });
    const spin = el('button', 'atb' + (st.spin ? ' on' : ''), 'Rotation'); spin.id = 'atSpin'; spin.addEventListener('click', () => { A.spin(!st.spin); renderAtelier(); }); ar.appendChild(spin);
    const pz = el('button', 'atb' + (st.paused ? ' on' : ''), 'Pause'); pz.id = 'atPause'; pz.addEventListener('click', () => { A.pause(!st.paused); renderAtelier(); }); ar.appendChild(pz);
    p.appendChild(ar);
    if (sp.anims.some((a) => a.id === st.anim && a.attack)) {
      p.appendChild(el('h3', '', 'Proie'));
      const pr = el('div', 'atrow'); pr.id = 'atPrey';
      speciesByRole('hero').forEach((h) => { const b = el('button', 'atb' + (h.key === st.prey ? ' on' : ''), h.label); b.dataset.p = h.key; b.addEventListener('click', () => { A.prey(h.key); renderAtelier(); }); pr.appendChild(b); });
      p.appendChild(pr);
    }
    // caractéristiques modifiables : couleur, vitesse, taille, vision, altitude maximale ; enregistrées dans le navigateur
    p.appendChild(el('h3', '', 'Caractéristiques'));
    const form = el('div', 'atform'); form.id = 'atTraits'; const stat = el('div', 'atstat'); stat.id = 'atStat';
    const bSave = el('button', 'atb', 'Enregistrer'), bRev = el('button', 'atb', 'Annuler'), bRes = el('button', 'atb', 'Valeurs d\'origine');
    bSave.id = 'atSave'; bRes.id = 'atReset'; bRev.id = 'atRevert';
    /** Valeur d'une caractéristique avec son unité, virgule décimale. */
    const fmtT = (/** @type {string} */ t, /** @type {number} */ v) => String(v).replace('.', ',') + TRAITS[t].unit;
    /** Met à jour l'état (d'origine, personnalisé, modifié) et l'activation des boutons. */
    const refreshT = () => {
      const s = A.traits(st.key); stat.textContent = s.dirty ? 'Modifié, pas encore enregistré' : s.saved ? 'Personnalisé, enregistré' : 'Valeurs d\'origine'; stat.className = 'atstat' + (s.dirty ? ' dirty' : '');
      bSave.disabled = !s.dirty; bRev.disabled = !s.dirty; bRes.disabled = !s.custom;
    };
    const tv = A.traits(st.key);
    tv.list.forEach((t) => {
      const row = el('div', 'atr'), lab = el('label', '', t === 'color' ? 'Couleur' : t === 'enemy' ? 'Ennemi' : TRAITS[t].label), inp = el('input');
      if (t === 'enemy') {
        inp.type = 'checkbox'; inp.checked = !!tv.val.enemy; inp.id = 'atEnemy'; inp.dataset.t = 'enemy';
        inp.addEventListener('change', () => { A.setTrait(st.key, 'enemy', inp.checked); refreshT(); renderEnemyNote(); });
        row.append(lab, inp, el('span', 'gv', ''));
      } else if (t === 'color') {
        inp.type = 'color'; inp.value = tv.val.color; inp.id = 'atColor'; inp.addEventListener('input', () => { A.setTrait(st.key, 'color', inp.value); refreshT(); });
        row.append(lab, inp, el('span', 'gv', ''));
      } else {
        const r = TRAITS[t], val = el('span', 'gv', fmtT(t, tv.val[t]));
        inp.type = 'range'; inp.min = String(r.min); inp.max = String(r.max); inp.step = String(r.step); inp.value = String(tv.val[t]); inp.dataset.t = t;
        inp.addEventListener('input', () => { val.textContent = fmtT(t, +inp.value); A.setTrait(st.key, t, +inp.value); refreshT(); });
        row.append(lab, inp, val);
      }
      form.appendChild(row);
    });
    /** Explication de la case Ennemi, selon l'espèce et son état actuel. */
    const enemyNote = el('div', 'atstat'); enemyNote.id = 'atEnemyNote';
    const renderEnemyNote = () => {
      if (!tv.list.includes('enemy')) { enemyNote.textContent = ''; return; }
      const on = (/** @type {HTMLInputElement|null} */ (form.querySelector('#atEnemy')) || { checked: false }).checked;
      enemyNote.textContent = on ? (sp.role === 'neutral' ? 'Ennemi : sur son parcours, détecte les héros et les attaque' : 'Ennemi : détecte les héros et les attaque') : 'Pas ennemi : ignore les héros, ni détection ni attaque';
    };
    bSave.addEventListener('click', () => { A.save(st.key); renderAtelier(); });
    bRev.addEventListener('click', () => { A.revert(st.key); renderAtelier(); });
    bRes.addEventListener('click', () => { A.reset(st.key); renderAtelier(); });
    const tb = el('div', 'atrow'); tb.append(bSave, bRev, bRes);
    p.append(form, enemyNote, stat, tb); refreshT(); renderEnemyNote();
    p.appendChild(el('h3', '', 'Qualité du rendu'));
    const qr = el('div', 'atrow');
    QUAL.forEach((qq, i) => { const b = el('button', 'atb' + (A.quality() === i ? ' on' : ''), qq.name); b.dataset.q = String(i); b.title = qq.desc; b.addEventListener('click', () => { A.setQuality(i); renderAtelier(); }); if (i < api.nq()) qr.appendChild(b); });
    p.appendChild(qr);
    atInfo = el('div', 'atinfo'); atInfo.id = 'atInfo'; p.appendChild(atInfo);
    sAt.appendChild(p); atelierTick();
  }
  /** Met à jour le texte d'information : taille, ombre au sol, triangles, description de la qualité. */
  function atelierTick() {
    if (!atInfo) return;
    const A = api.atelier, st = A.state(), sp = SPECIES[st.key], m = A.measure(), q = QUAL[A.quality()];
    atInfo.innerHTML = '<b>' + sp.label + '</b> : ' + ROLE_NAMES[sp.role] + ', taille ' + m.size.toFixed(1) + ' m' + (sp.fixedLevel != null ? ', toujours au niveau ' + sp.fixedLevel : '') + '<br>Ombre au sol étendue : ' + (castsGroundShadow(sp.key) ? 'oui' : 'non') + '<br>' + Math.round(m.triangles / 100) / 10 + ' k triangles<br><span>' + q.desc + '</span>';
  }

  const sPause = screen('pause', 'dim center');
  const pBox = panel('Pause'); pBox.style.width = 'min(380px,100%)'; sPause.appendChild(pBox);
  const pl = el('div', 'mlist');
  const pEd = btn('Retour à l\'éditeur', '', () => api.backToEditor());
  const scrollLibraryBtn = btn('Parchemins', '', () => go('scrolls'), 'Relire les textes ramassés');
  pl.append(btn('Reprendre', 'big', () => api.resume()), pEd, btn('Sauvegarder et charger', '', () => go('saves'), 'F6 sauvegarde rapide, F7 chargement rapide'), scrollLibraryBtn, btn('Options', '', () => go('options')), btn('Commandes', '', () => go('keys')), btn('Recommencer la mission', '', () => api.restart()), btn('Menu principal', '', () => api.toMenu()));
  pBox.appendChild(pl);

  /* ---------- parchemins tutoriels (UI13) */
  const sScrolls = screen('scrolls', 'dim');
  const scrollBox = panel('Parchemins', true), scrollList = el('div', 'mlist');
  scrollBox.append(scrollList, btn('Retour à la pause', '', () => go('pause')));
  sScrolls.appendChild(scrollBox);
  const sScrollRead = screen('scrollRead', 'dim center');
  const scrollReadBox = panel('Parchemin', true), scrollTitle = el('h3', ''), scrollBody = el('div', 'note');
  scrollTitle.style.margin = '4px 0 12px'; scrollBody.style.whiteSpace = 'pre-wrap'; scrollBody.style.textAlign = 'left'; scrollBody.style.maxHeight = '58vh'; scrollBody.style.overflowY = 'auto'; scrollBody.style.lineHeight = '1.55';
  const scrollCloseBtn = btn('Fermer', 'big');
  scrollReadBox.append(scrollTitle, scrollBody, scrollCloseBtn); sScrollRead.appendChild(scrollReadBox);
  let scrollOnClose = null;
  function closeParchemin() {
    if (game.screen !== 'scrollRead') return;
    const close = scrollOnClose || (() => go('pause'));
    scrollOnClose = null; close();
  }
  function openParchemin(data, onClose = () => go('pause')) {
    if (!data || !data.text) return false;
    scrollTitle.textContent = data.title || 'Sans titre';
    scrollBody.textContent = resolveScrollKeys(data.text, api.keymap(), describe);
    scrollOnClose = onClose;
    go('scrollRead');
    return true;
  }
  function renderScrolls() {
    scrollList.innerHTML = '';
    const items = api.scrolls ? api.scrolls.list() : [];
    scrollLibraryBtn.disabled = !items.length;
    if (!items.length) { scrollList.appendChild(el('div', 'note', 'Aucun parchemin ramassé pour le moment.')); return; }
    items.forEach((item, index) => {
      const b = btn((index + 1) + '. ' + item.title, '', () => {
        const data = api.scrolls.get(item.id);
        if (data) openParchemin(data, () => go('scrolls'));
      });
      scrollList.appendChild(b);
    });
  }
  scrollCloseBtn.addEventListener('click', closeParchemin);
  sScrollRead.addEventListener('click', (event) => { if (event.target === sScrollRead) closeParchemin(); });
  window.addEventListener('keydown', (event) => {
    if (game.screen !== 'scrollRead' || (event.code !== 'Escape' && event.code !== 'Enter' && event.code !== 'NumpadEnter')) return;
    event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); closeParchemin();
  }, true);

  /* ---------- sauvegardes */
  const sSaves = screen('saves', 'dim');
  const svBox = panel('Sauvegardes', true); sSaves.appendChild(svBox);
  const svNote = el('div', 'note'), svList = el('div', 'svlist'), svMsg = el('div', 'note svmsg');
  svBox.append(svNote, svList, svMsg, btn('Retour', '', () => go(backTarget())));
  /** Action en attente de confirmation (écraser ou supprimer) : { id, kind } ou null. */
  let svPending = null;
  /**
   * Date courte d'une sauvegarde.
   * @param {number} t date en millisecondes
   * @returns {string}
   */
  const svDate = (t) => new Date(t).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  /**
   * Met à jour le bouton Continuer du titre : la sauvegarde la plus récente, ou grisé s'il n'y en a pas.
   */
  function refreshContinue() {
    if (!contBtn) return;
    const l = api.saves.latest(), sub = contBtn.querySelector('i');
    contBtn.disabled = !l; if (sub) sub.textContent = l ? describeSave(l.snap).title + ', ' + saveTime(l.snap.time) + ', ' + svDate(l.snap.t) : 'aucune sauvegarde';
  }
  /**
   * Reconstruit la liste des onze emplacements : sauvegarde rapide, puis 1 à 10, avec vignette, résumé et boutons.
   */
  function renderSaves() {
    const inGame = game.state === 'paused' || game.state === 'play', why = inGame ? api.saves.why() : 'Lancez une partie pour pouvoir sauvegarder';
    svNote.textContent = 'F6 sauvegarde rapide, F7 chargement rapide. Sauvegarder se fait depuis le menu de pause ou avec F6, charger depuis le titre ou la pause.';
    svMsg.textContent = why; svMsg.style.display = why ? '' : 'none';
    svList.innerHTML = '';
    api.saves.list().forEach((e) => {
      const q = e.id === 'q', r = el('div', 'svrow' + (e.snap ? '' : ' empty')); r.dataset.slot = e.id;
      const th = e.snap && e.snap.thumb ? el('img', 'svth') : el('div', 'svth none');
      if (th instanceof HTMLImageElement) { th.src = e.snap.thumb; th.alt = ''; }
      const d = e.snap ? describeSave(e.snap) : null;
      const tx = el('div', 'svtx', '<b>' + (q ? 'Sauvegarde rapide' : 'Emplacement ' + e.id) + '</b>' + (d ? '<span>' + d.title + ', ' + svDate(e.snap.t) + '</span><i>' + d.detail + '</i>' : '<span>Vide</span>'));
      const bt = el('div', 'svbt');
      const pend = (k) => !!svPending && svPending.id === e.id && svPending.kind === k;
      const bs = btn(pend('save') ? 'Écraser ?' : 'Sauvegarder', 'svSave', () => {
        if (e.snap && !pend('save')) { svPending = { id: e.id, kind: 'save' }; renderSaves(); return; }
        svPending = null; const w = api.saves.save(e.id); if (!w.ok) svMsg.textContent = w.error || ''; renderSaves();
      }); bs.disabled = !!why;
      const bl = btn('Charger', 'svLoad', () => { svPending = null; api.saves.load(e.id); }); bl.disabled = !e.snap;
      const bd = btn(pend('del') ? 'Confirmer ?' : 'Supprimer', 'svDel', () => {
        if (!pend('del')) { svPending = { id: e.id, kind: 'del' }; renderSaves(); return; }
        svPending = null; api.saves.remove(e.id); renderSaves(); refreshContinue();
      }); bd.disabled = !e.snap;
      bt.append(bs, bl, bd); r.append(th, tx, bt); svList.appendChild(r);
    });
  }
  /**
   * Redessine l'écran des sauvegardes s'il est affiché (une vignette vient d'arriver) et le bouton Continuer.
   */
  function refreshSaves() { if (game.screen === 'saves') renderSaves(); refreshContinue(); }

  /* ---------- fin de mission */
  const sEnd = screen('end', 'dim center');
  const endBox = panel('Mission accomplie'); endBox.style.width = 'min(420px,100%)'; sEnd.appendChild(endBox);
  const endStats = el('div', 'stats'), endActs = el('div', 'acts');
  const eEd = btn('Retour à l\'éditeur', '', () => api.backToEditor());
  const eCont = btn('Continuer à jouer', '', () => api.continuePlay()), endOk = el('div', 'okt', 'Épave atteinte'), endH = /** @type {HTMLElement} */ (endBox.querySelector('h2'));
  endActs.append(btn('Rejouer', 'big', () => api.restart()), eEd, eCont, btn('Menu principal', '', () => api.toMenu()));
  endBox.prepend(endOk);
  endBox.append(endStats, endActs);
  /**
   * Remplit l'écran de fin de mission : durée, alertes, captures, héros, altitude maximale, difficulté, héros arrivé. Une défaite (équipe hors de combat ou dévorée) change les titres et retire « Continuer à jouer ».
   * @param {{won?:boolean,time:number,alerts:number,captures?:number,dead?:boolean,heroes:number,maxLvl:number,diff:string,by:string}} st statistiques de la partie (won vaut vrai par défaut)
   */
  function renderEnd(st) {
    /** Construit une ligne de l'écran de fin : un libellé et sa valeur (durée, alertes, etc.). */
    const row = (a, b) => '<span>' + a + '</span><span>' + b + '</span>';
    const won = st.won !== false;
    endOk.textContent = won ? 'Épave atteinte' : st.dead ? 'Équipe dévorée' : 'Équipe hors de combat'; endH.textContent = won ? 'Mission accomplie' : 'Mission échouée'; eCont.style.display = won ? '' : 'none';
    eEd.style.display = game.fromEditor ? '' : 'none';
    endStats.innerHTML = row('Durée', fmtTime(st.time)) + row('Alertes', st.alerts) + row('Captures', st.captures || 0) + row('Héros dans l\'équipe', st.heroes) + row('Altitude maximale atteinte', 'niveau ' + st.maxLvl) + row('Difficulté', DIFFICULTY[st.diff].label) + (won ? row('Atteint par', st.by) : '');
  }

  /**
   * Écran où revenir depuis les options ou les commandes : la pause en cours de partie, sinon le menu.
   * @returns {string}
   */
  const backTarget = () => (game.state === 'paused' ? 'pause' : 'menu');
  /**
   * Affiche un écran et masque les autres ; prépare son contenu si besoin.
   * @param {string|null} name identifiant d'écran, ou null pour n'en montrer aucun
   */
  function show(name) {
    Object.values(scr).forEach((s) => s.classList.remove('on'));
    document.body.dataset.screen = name || '';
    if (name === 'pause') { pEd.style.display = game.fromEditor ? '' : 'none'; renderScrolls(); }
    if (name === 'select') { api.levelChanged(); selTab = game.sel.level === 'gen' ? 'gen' : 'maps'; renderSelect(); }
    if (name === 'missions') renderMissions();
    if (name === 'options') renderOptions();
    if (name === 'keys') renderKeys();
    if (name === 'saves') renderSaves();
    if (name === 'scrolls') renderScrolls();
    if (name === 'menu') refreshContinue();
    if (name === 'atelier') renderAtelier();
    if (name && scr[name]) scr[name].classList.add('on');
    closeQuality();
  }
  /**
   * Change d'écran en mémorisant le choix dans game.screen.
   * @param {string} name identifiant d'écran
   * @param {boolean} [_retour] réservé, sans effet
   */
  function go(name, _retour) { game.screen = name; show(name); }

  /**
   * Touche Échap : pause en partie, retour d'un écran à l'autre, fermeture de l'atelier.
   */
  function escape() {
    const s = game.screen;
    if (capture) return;
    if (!s) { if (game.state === 'play') api.pause(); return; }
    if (s === 'pause') api.resume();
    else if (s === 'select' || s === 'demoV4') go('menu');
    else if (s === 'scrollRead') closeParchemin();
    else if (s === 'scrolls') go('pause');
    else if (s === 'options' || s === 'keys' || s === 'saves') go(backTarget());
    else if (s === 'atelier') api.atelier.close();
  }

  /**
   * Résultats du dernier test de performance enregistrés dans le navigateur.
   * @returns {{name:string,avg:number,low:number}[]}
   */
  function benchRes() { const b = store.get('bench', null); return b && Array.isArray(b.res) ? b.res : []; }
  /**
   * Remplit une boîte avec les choix de qualité : Auto, puis chaque niveau avec ses images par seconde mesurées.
   * @param {HTMLElement} box conteneur
   * @param {boolean} popover vrai pour la version en bulle du bandeau
   */
  function fillQuality(box, popover) {
    box.innerHTML = '';
    const res = benchRes(), n = api.nq();
    const auto = el('button', 'qr' + (opts.quality === 'auto' ? ' on' : ''), '<b>Auto</b><span>Test de ' + n * 7 + ' s, puis choix du meilleur niveau à 50 images par seconde ou plus' + (opts.quality === 'auto' && opts.autoQ != null ? ' (actuel : ' + QUAL[opts.autoQ].name + ')' : '') + '</span>');
    auto.addEventListener('click', () => { closeQuality(); api.runBench(true); });
    box.appendChild(auto);
    for (let i = 0; i < n; i++) {
      const sel = opts.quality !== 'auto' && api.qi() === i;
      const r = res.find((x) => x.name === QUAL[i].name);
      const b = el('button', 'qr' + (sel ? ' on' : ''), '<b>' + QUAL[i].name + '</b><span title="' + QUAL[i].desc + '">' + QUAL_SHORT[i] + '</span>' + (r ? '<i>' + Math.round(r.avg) + ' img/s</i>' : ''));
      b.addEventListener('click', () => { opts.quality = i; saveOpts(); api.setQ(i); fillQuality(box, popover); if (popover) closeQuality(); });
      box.appendChild(b);
    }
    if (popover) {
      box.appendChild(el('div', 'sub', res.length ? 'Les valeurs affichées viennent du dernier test sur cet appareil.' : 'Aucun test effectué sur cet appareil.'));
      const rep = el('button', 'sb', 'Rapport de performance'); rep.addEventListener('click', () => { closeQuality(); api.report(); }); box.appendChild(rep);
    }
  }
  /**
   * Ouvre ou ferme la bulle de choix de qualité.
   */
  function toggleQuality() { if (qpop.classList.contains('on')) closeQuality(); else { fillQuality(qpop, true); qpop.classList.add('on'); $('#qBtn').setAttribute('aria-expanded', 'true'); } }
  /**
   * Ferme la bulle de choix de qualité.
   */
  function closeQuality() { qpop.classList.remove('on'); $('#qBtn').setAttribute('aria-expanded', 'false'); }
  document.addEventListener('pointerdown', (e) => { const t = /** @type {HTMLElement} */ (e.target); if (qpop.classList.contains('on') && !t.closest('#qpop') && !t.closest('#qBtn')) closeQuality(); });
  /**
   * Met à jour le texte du bouton de qualité du bandeau.
   */
  function updateQualityLabel() { $('#qBtn').textContent = 'Qualité : ' + (opts.quality === 'auto' ? 'Auto, ' : '') + QUAL[api.qi()].name; }

  /**
   * Construit la barre des héros : portrait, nom, touche, niveau d'altitude et état de chaque héros.
   */
  function buildHeroBar() {
    chipsEl.innerHTML = '';
    HEROES.forEach((h, i) => {
      const sk = skillOf(h.id);
      const b = el('button', 'chip', '<img class="pt" alt="" src="' + (h.portrait || '') + '"><i class="rg"></i><div class="nm"><b>' + h.name + '</b><em>' + describe(api.keymap(), 'hero' + (i + 1)) + '</em></div><span class="lv">N0</span><span class="st">' + h.role + '</span><u><s></s></u>'
        + (sk ? '<span class="sk rdy" role="button" aria-label="' + sk.name + '"><kbd>' + describe(api.keymap(), 'skill') + '</kbd><i>' + sk.name + '</i><b></b></span>' : ''));
      b.style.setProperty('--c', h.css);
      b.title = 'Altitude maximale : niveau ' + h.lvMax + (h.fish ? ' (reste en altitude sans limite de durée)' : '');
      b.addEventListener('click', (ev) => { if (sk && /** @type {HTMLElement} */ (ev.target).closest('.sk')) api.useSkill(i); else api.pickHero(i); });
      h.chip = b; h.chipSpan = b.querySelector('.st'); h.chipBar = b.querySelector('s'); h.chipLv = b.querySelector('.lv'); h.chipEm = b.querySelector('em'); h.chipImg = b.querySelector('img'); h.chipTxt = h.role; h.chipLvTxt = 'N0';
      h.rg = b.querySelector('.rg'); h.rgP = -1; h.sk = b.querySelector('.sk'); h.skNum = b.querySelector('.sk b'); h.skKey = b.querySelector('.sk kbd'); h.skTxt = ''; h.skCls = ''; h.skP = -1;
      chipsEl.appendChild(b);
    });
    refreshHeroBar();
  }
  /**
   * Met à jour la barre des héros : visibilité, touches et portraits.
   */
  function refreshHeroBar() { HEROES.forEach((h, i) => { h.chip.style.display = h.active ? '' : 'none'; h.chipEm.textContent = describe(api.keymap(), 'hero' + (i + 1)); if (h.skKey) { h.skKey.textContent = describe(api.keymap(), 'skill'); h.skCls = ''; } if (h.portrait) h.chipImg.src = h.portrait; }); }
  /**
   * Met en évidence la carte du héros sélectionné.
   * @param {number} i index du héros
   */
  function setSelected(i) { HEROES.forEach((h, k) => h.chip.classList.toggle('on', k === i)); }
  /**
   * Texte HTML de l'aide de départ, avec les touches actuelles.
   * @returns {string}
   */
  function hintHtml() {
    const k = api.keymap(), d = (id) => '<b>' + labelOf((k[id] || [])[0] || 'key:?') + '</b>';
    return '<b>Clic</b> : marcher. <b>Double clic</b> : courir. ' + d('climb') + ' : monter. ' + d('dive') + ' : redescendre.<br>Zoom : ' + d('zoomOut') + ' et ' + d('zoomIn') + '. ' + d('pause') + ' : pause. ' + d('speed1') + ' ' + d('speed2') + ' ' + d('speed3') + ' : vitesse. <b>Clic molette</b> et glisser : pivoter.<br>Clic sur un garde : sa zone. ' + d('zones') + ' : toutes les zones. ' + d('highlight') + ' : contours des PNJ. <b>Échap</b> : menu.';
  }
  /**
   * Met à jour l'aide de départ.
   */
  function refreshHint() { $('#hint').innerHTML = hintHtml(); }

  /**
   * Affiche le panneau « Étapes » (vide : masqué).
   * @param {{text:string,done:boolean}[]} rows lignes à afficher, barrées si faites
   */
  function setSteps(rows) {
    const box = document.getElementById('steps'); if (!box) return;
    box.classList.toggle('on', rows.length > 0); box.innerHTML = '';
    if (!rows.length) return;
    box.appendChild(el('b', '', 'Étapes'));
    rows.forEach((r) => { const d = el('div', r.done ? 'done' : ''); d.textContent = r.text; box.appendChild(d); });
  }
 /**
   * Ajoute une ligne au journal d'évènements ; elle s'efface seule après quelques secondes.
   * @param {string} msg texte
   * @param {string} [kind] style : alert ou info
   */
  function log(msg, kind) {
    const li = el('div', 'ev' + (kind ? ' ' + kind : '')); li.textContent = msg; logEl.appendChild(li);
    while (logEl.children.length > 4) logEl.firstChild.remove();
    setTimeout(() => li.classList.add('old'), 6200); setTimeout(() => li.remove(), 7400);
  }
  /**
   * Vide le journal d'évènements.
   */
  const clearLog = () => { logEl.innerHTML = ''; };

  /**
   * Affiche un message temporaire au pied du menu titre.
   * @param {string} msg texte
   */
  function menuNote(msg) { if (!foot) return; foot.textContent = msg; clearTimeout(footT); footT = setTimeout(() => { foot.textContent = footTxt; }, 4000); }

  return {
    show, go, escape, menuNote, setSteps, log, clearLog, buildHeroBar, refreshHeroBar, setSelected, refreshHint, hintHtml, toggleQuality, closeQuality, updateQualityLabel, openParchemin,
    renderEnd, renderSelect, fillQuality, notice, renderAtelier, atelierTick, refreshSaves,
    get capturing() { return !!capture; },
  };
}
