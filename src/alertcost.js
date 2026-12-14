/**
 * @file Coût de l'alerte, renforts et effets de vision : règles pures (v2, lot 6).
 *
 * Rôle : dire quand un garde qui passe en alerte appelle des renforts (deux baudroies 10 s plus tard au point d'apparition le plus proche, hors de vue,
 * au plus 4 en vie), quand ils repartent (20 s de calme), comment ils chassent (dernière position vue, recherche de 8 s), et comment un effet de vision
 * (treuil des lanternes, lampe du phare) réduit la portée de certains gardes pendant un temps.
 * Utilisé par : level.js (valeur par défaut de `alertCost`, validation des points d'apparition), main.js (épisodes, apparition, chasse, effets), tests/alertcost.test.js.
 * Comment : module pur, sans three.js ni navigateur. L'état d'un épisode est un petit objet (`createReinf`) que `reinfAlert` et `reinfStep` font avancer ;
 * le moteur lui fournit le calme mesuré, le nombre de renforts en vie, les héros et le test de ligne dégagée.
 * Manipule : des points `{x, z}`, des héros `{x, z}`, des effets de vision `{grp, f, until}`, des noms d'événements déjà émis.
 */

/**
 * Règles du coût de l'alerte, toutes à régler en jouant.
 * @type {{delay:number,count:number,max:number,minDist:number,viewR:number,calm:number,retry:number,search:number,retreatMax:number,sep:number}}
 */
export const ALERT_COST = {
  delay: 10, // secondes entre l'alerte et l'arrivée des renforts
  count: 2, // renforts par épisode
  max: 4, // renforts vivants au plus
  minDist: 14, // distance minimale entre un point d'apparition et tout héros, en mètres
  viewR: 36, // un point est « dans la vue » d'un héros s'il est plus près que cela, ligne dégagée (même rayon que le brouillard de vision)
  calm: 20, // secondes de calme avant le retrait
  retry: 1, // nouvel essai chaque seconde si aucun point d'apparition n'est valable
  search: 8, // secondes de recherche après la perte de vue
  retreatMax: 45, // un renfort qui rentre est retiré au plus tard après ce temps, même s'il n'est pas arrivé
  sep: 1.4, // écart entre deux renforts apparus au même point, en mètres
};

/** Délai propre aux casernes du Bagne : sortie des renforts trois secondes après l'alerte. */
export const CASERNE_DELAY = 3;
/** Événement qui arrête le coût de l'alerte (arrivée de Lampion). */
export const COST_OFF_EVENT = 'acte3';

/** Espèces qui portent une lanterne : seules elles subissent un effet de vision (les poissons-globes ne voient pas par la lumière). */
export const LANTERN_KINDS = ['baudroie'];

/** Nombre maximal de points d'apparition d'un niveau. */
export const SPAWN_LIMIT = 8;

/**
 * Le coût de l'alerte est-il actif sur ce niveau, avant tout événement ? Vrai par défaut pour une carte à points d'apparition, faux sinon ; le champ `alertCost` du niveau décide s'il existe.
 * @param {{alertCost?:boolean, spawns?:any[]}} L niveau
 * @returns {boolean}
 */
export const alertCostOf = (L) => (typeof L.alertCost === 'boolean' ? L.alertCost : !!(L.spawns && L.spawns.length > 0));

/**
 * Le coût de l'alerte est-il actif maintenant ? Il s'arrête à l'événement `acte3`.
 * @param {{alertCost?:boolean, spawns?:any[]}} L niveau
 * @param {{has:(n:string)=>boolean}} fired événements déjà émis
 * @returns {boolean}
 */
export const alertCostNow = (L, fired) => alertCostOf(L) && !fired.has(COST_OFF_EVENT);

/**
 * Les herses marquées alerte se ferment-elles encore ? Oui tant que l'événement `acte3` n'est pas venu et que le niveau n'a pas dit `alertCost: false`.
 * @param {{alertCost?:boolean}} L niveau
 * @param {{has:(n:string)=>boolean}} fired événements déjà émis
 * @returns {boolean}
 */
export const herseCostNow = (L, fired) => L.alertCost !== false && !fired.has(COST_OFF_EVENT);

/**
 * Un point est-il dans la vue d'un héros ? Plus près que `viewR`, ligne dégagée de la roche.
 * @param {{x:number,z:number}} pt point
 * @param {{x:number,z:number}[]} heroes héros libres
 * @param {(ax:number,az:number,bx:number,bz:number)=>boolean} clear ligne dégagée entre deux points
 * @returns {boolean}
 */
export function inView(pt, heroes, clear) {
  return heroes.some((h) => Math.hypot(h.x - pt.x, h.z - pt.z) < ALERT_COST.viewR && clear(pt.x, pt.z, h.x, h.z));
}

/**
 * Un point d'apparition est-il utilisable ? À plus de `minDist` de tout héros et hors de leur vue.
 * @param {{x:number,z:number}} pt point d'apparition
 * @param {{x:number,z:number}[]} heroes héros (libres ou non : un blessé compte aussi)
 * @param {(ax:number,az:number,bx:number,bz:number)=>boolean} clear ligne dégagée
 * @returns {boolean}
 */
export const spawnUsable = (pt, heroes, clear) => !heroes.some((h) => Math.hypot(h.x - pt.x, h.z - pt.z) <= ALERT_COST.minDist) && !inView(pt, heroes, clear);

/**
 * Choisit le point d'apparition utilisable le plus proche d'un garde alerté.
 * @param {{x:number,z:number}[]} spawns points d'apparition du niveau
 * @param {{x:number,z:number}} from position du garde alerté
 * @param {{x:number,z:number}[]} heroes héros
 * @param {(ax:number,az:number,bx:number,bz:number)=>boolean} clear ligne dégagée
 * @returns {{x:number,z:number,r?:number}|null} null si aucun n'est utilisable
 */
export function pickSpawn(spawns, from, heroes, clear) {
  let best = null, bd = Infinity;
  spawns.forEach((s) => { if (!spawnUsable(s, heroes, clear)) return; const d = Math.hypot(s.x - from.x, s.z - from.z); if (d < bd) { bd = d; best = s; } });
  return best;
}

/**
 * Point d'apparition le plus proche, sans condition (retour des renforts).
 * @param {{x:number,z:number}[]} spawns points d'apparition
 * @param {{x:number,z:number}} from position
 * @returns {{x:number,z:number}|null}
 */
export function nearestSpawn(spawns, from) {
  let best = null, bd = Infinity;
  spawns.forEach((s) => { const d = Math.hypot(s.x - from.x, s.z - from.z); if (d < bd) { bd = d; best = s; } });
  return best;
}

/**
 * État d'un épisode de renforts : `idle` (rien), `wait` (compte à rebours avant l'arrivée), `live` (renforts arrivés, en attente du calme).
 * @returns {{phase:'idle'|'wait'|'live', t:number, from:{x:number,z:number}|null, stopped:boolean, episodes:number}}
 */
export const createReinf = () => ({ phase: 'idle', t: 0, from: null, stopped: false, episodes: 0 });

/**
 * Un garde passe en alerte : programme l'arrivée des renforts, sauf si un épisode est déjà en cours, si le coût est inactif ou s'il n'y a aucun point d'apparition.
 * @param {ReturnType<typeof createReinf>} st épisode (modifié)
 * @param {boolean} on coût actif
 * @param {number} nSpawns nombre de points d'apparition du niveau
 * @param {{x:number,z:number}} from position du garde alerté
 * @returns {boolean} vrai si un épisode est programmé
 */
export function reinfAlert(st, on, nSpawns, from) {
  if (!on || st.stopped || nSpawns <= 0 || st.phase !== 'idle') return false;
  st.phase = 'wait'; st.t = 0; st.from = { x: from.x, z: from.z }; st.episodes++;
  return true;
}

/**
 * Arrête le coût de l'alerte : plus aucun épisode ne sera programmé, celui qui attend est annulé. Les renforts en vie rentrent (voir `reinfStep`).
 * @param {ReturnType<typeof createReinf>} st épisode (modifié)
 */
export function reinfStop(st) { st.stopped = true; if (st.phase === 'wait') st.phase = 'idle'; }

/**
 * Fait avancer l'épisode. Renvoie les points où faire apparaître des renforts et si les renforts doivent rentrer.
 * `wait` : au bout de `delay`, choisit le point utilisable le plus proche du garde alerté (sinon réessaie chaque `retry`) et fait apparaître `min(count, max − vivants)` renforts.
 * `live` : quand le calme dure `calm` secondes, l'épisode se termine et les renforts rentrent (une nouvelle alerte peut alors programmer un nouvel épisode).
 * Après `reinfStop`, les renforts en vie rentrent aussitôt.
 * @param {ReturnType<typeof createReinf>} st épisode (modifié)
 * @param {number} dt durée du pas en secondes
 * @param {{calmT:number, alive:number, spawns:{x:number,z:number}[], heroes:{x:number,z:number}[], clear:(ax:number,az:number,bx:number,bz:number)=>boolean, delay?:number}} ctx contexte du moteur
 * @returns {{spawn:{x:number,z:number}|null, n:number, retreat:boolean}}
 */
export function reinfStep(st, dt, ctx) {
  const out = { spawn: null, n: 0, retreat: false };
  if (st.stopped) { if (ctx.alive > 0) out.retreat = true; st.phase = 'idle'; return out; }
  if (st.phase === 'wait') {
    st.t += dt;
    const delay = typeof ctx.delay === 'number' ? ctx.delay : ALERT_COST.delay;
    if (st.t >= delay) {
      const from = st.from || { x: 0, z: 0 }, p = pickSpawn(ctx.spawns, from, ctx.heroes, ctx.clear);
      if (!p) { st.t = delay - ALERT_COST.retry; return out; }
      out.spawn = p; out.n = Math.max(0, Math.min(ALERT_COST.count, ALERT_COST.max - ctx.alive)); st.phase = 'live'; st.t = 0;
    }
    return out;
  }
  if (st.phase === 'live' && ctx.calmT >= ALERT_COST.calm) { st.phase = 'idle'; out.retreat = true; }
  return out;
}

/**
 * Positions des renforts qui apparaissent au même point : alignés perpendiculairement à la direction de la chasse, écartés de `sep`.
 * @param {{x:number,z:number,r?:number}} p point d'apparition (rayon optionnel d'une caserne)
 * @param {number} n nombre de renforts
 * @param {number} heading cap de la chasse en radians
 * @returns {{x:number,z:number}[]}
 */
export function spawnSlots(p, n, heading) {
  const out = [], px = Math.cos(heading), pz = -Math.sin(heading);
  const origin = p.r ? { x: p.x + Math.sin(heading) * (p.r + 1.5), z: p.z + Math.cos(heading) * (p.r + 1.5) } : p;
  for (let i = 0; i < n; i++) { const o = (i - (n - 1) / 2) * ALERT_COST.sep; out.push({ x: origin.x + px * o, z: origin.z + pz * o }); }
  return out;
}

/**
 * Multiplicateur de vision d'un garde : produit des facteurs des effets actifs qui le visent (même groupe, ou effet sans groupe), seulement pour les espèces à lanterne.
 * Se combine avec le multiplicateur de difficulté (`DIFFICULTY`), qui s'applique à tous.
 * @param {{grp:string,f:number,until:number}[]} fx effets en cours
 * @param {string} grp groupe du garde ('' si aucun)
 * @param {string} kind espèce du garde
 * @param {number} now temps de jeu
 * @returns {number}
 */
export function visionMul(fx, grp, kind, now) {
  if (!LANTERN_KINDS.includes(kind)) return 1;
  let m = 1;
  fx.forEach((e) => { if (now < e.until && (!e.grp || e.grp === grp)) m *= e.f; });
  return m;
}

/**
 * Retire de la liste les effets terminés.
 * @param {{grp:string,f:number,until:number}[]} fx effets (modifié)
 * @param {number} now temps de jeu
 */
export function pruneFx(fx, now) { for (let i = fx.length - 1; i >= 0; i--) if (now >= fx[i].until) fx.splice(i, 1); }
