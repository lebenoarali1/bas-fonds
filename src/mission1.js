/**
 * @file Mission 1 : le Bagne de la Vase. Données de la carte (annexe A de la spécification v2), dialogues (annexe B) et constantes de mesure.
 *
 * Rôle : construit le niveau intégré `bagne` : trois grands murs en six segments, murs fins en piliers, huit têtes de corail, neuf baudroies, quatre poissons-globes,
 * une méduse sonar, quatre PNJ neutres et Lampion caché, vingt-sept objets interactifs dont huit parchemins, dix-sept zones de déclenchement, vingt-deux scènes, les liaisons d'événements,
 * le départ séparé des quatre héros et les deux points d'apparition des renforts.
 * Utilisé par : level.js (BUILTIN_LEVELS.bagne), tests/mission1.test.js, e2e/mission1.e2e.mjs, debug.js (scénarios).
 * Comment : module pur, sans DOM ni Three.js, qui ne dépend d'aucun autre module (level.js l'importe, pas l'inverse). `bagneData()` renvoie un objet brut que
 * level.js pose sur un niveau vide puis fait passer par `normalizeLevel`. Les positions sont des ordres de grandeur à ajuster dans l'éditeur.
 * Manipule : des objets de niveau bruts (murs, piliers, corail, gardes, PNJ, props, zones, scènes, liaisons), jamais d'état de partie.
 */

// Palier de référence de la mission (synchronisé avec LV_H dans rules.js).
// Cette carte reste un module de données autonome : ne pas importer le moteur ici.
const BAGNE_LEVEL_H = 6;

/** Rayon des piliers des murs fins, en mètres. */
export const PILLAR_R = 2;
/** Espacement des piliers d'un mur fin, en mètres (moins que le diamètre : le mur est continu). */
export const PILLAR_STEP = 3.4;
/** Hauteur des piliers des murs fins : un niveau et demi. */
export const PILLAR_H = 1.5 * BAGNE_LEVEL_H;
/** Hauteurs des murs de l'enceinte, en mètres. */
export const WALL_NORTH_H = 1.5 * BAGNE_LEVEL_H;
export const WALL_SOUTH_H = 2 * BAGNE_LEVEL_H;
export const WALL_BIG_H = 28;
/** Hauteur du pilier du phare, en mètres. */
export const LIGHTHOUSE_PILLAR_H = 2 * BAGNE_LEVEL_H;
/** Dessous du toit de la prison : un niveau et demi. */
export const PRISON_ROOF_Y = 1.5 * BAGNE_LEVEL_H;
/** Épaisseur des grands murs, en mètres. */
export const BIG_WALL_W = 8;
/**
 * Fenêtres de patrouille mesurées en jeu (hypothèse de départ de la spécification, à confirmer par Benoît) : secondes de traversée gardée de la cour et de la herse.
 */
export const WINDOWS = { crabe: 14, seiche: 11 };
/**
 * Effets de vision des deux objets de la voie haute (ACT14). Le treuil éteint les lanternes de la cour : les baudroies du groupe cour voient à moitié portée pendant 20 s.
 * La lampe du phare réduit la portée de toutes les baudroies d'un facteur 0,75 pendant 20 s (ampleur à cadrer, valeur par défaut retenue). Les globes ne sont pas touchés.
 */
export const LIGHT_FX = { treuil: { grp: 'cour', f: 0.5, t: 20 }, lampe: { grp: '', f: 0.75, t: 20 } };

/**
 * Épreuves d'entrée du Bagne : le bon héros doit utiliser son pouvoir dans la zone, à une altitude
 * ne dépassant pas son plafond, sans être détecté. Ces positions sont une proposition de cadrage,
 * à ajuster après une vraie traversée de mission.
 */
export const BAGNE_TRIALS = Object.freeze([
  { hero: 'seiche', x: -83, z: 56, r: 4, lv: 2, skills: ['mirage', 'camo'], event: 'trial_seiche', label: 'Mirage ou camouflage' },
  { hero: 'murene', x: -70, z: 50, r: 6, lv: 4, skills: ['eclair'], event: 'trial_murene', label: 'Éclair' },
  { hero: 'crabe', x: -30, z: 46, r: 6, lv: 1, skills: ['fracas'], event: 'trial_crabe', label: 'Fracas' },
  { hero: 'calamar', x: 10, z: -42, r: 6, lv: 3, skills: ['encre'], event: 'trial_calamar', label: 'Encre' },
]);
/**
 * Tracé de référence de l'annexe A (318 m). Il coupe les bouts arrondis de trois murs (les portes ne laissent que 6 m libres, centrées en z = 46, -30 et 40) :
 * il n'est pas praticable tel quel, il reste ici comme référence de longueur et de zigzag.
 */
export const BAGNE_ROUTE_SPEC = [[-82.5, 67.5], [-79.5, 58.5], [-78, 57], [-28.5, 42], [-24, 37.5], [-21, 28.5], [6, 4.5], [19.5, -13.5], [22.5, -21], [27, -22.5], [31.5, -18], [54, 33], [58.5, 36], [63, 33], [66, -61.5]];
/**
 * Tracé praticable du départ à la sortie : même zigzag (porte de la cellule, porte est des cachots, porte nord de l'enceinte, zone du phare, porte sud du mur de la cour,
 * remontée de la cour, porte de la grande herse, course vers l'épave), mais chaque porte est traversée en ligne droite par son centre. Marge de 1 m au moins avec tout obstacle.
 */
export const BAGNE_ROUTE = [[-82.5, 67.5], [-81, 58.5], [-78, 55], [-58, 52], [-50, 52], [-36, 46], [-24, 46], [-14, 36], [6, 6], [20, -8], [20, -22], [18, -30], [32, -30], [50, 40], [66, 40], [66, -61.5]];
/** Longueur du tracé de référence de l'annexe A, en mètres (le tracé praticable est plus long : voir `pathLength(BAGNE_ROUTE)`). */
export const BAGNE_LENGTH = 318;

/** 
 * Huit parchemins tutoriels de la mission (UI13). Chaque point reste à 4–8 m du tracé praticable de référence.
 * Les identifiants sont limités à six caractères pour tenir dans l'événement `parchemin_<id>`.
 */
export const BAGNE_SCROLLS = [
  { id: 'ordres', title: 'Donner un ordre', text: 'Clique sur le sol pour déplacer le héros sélectionné. Un double clic le fait courir. Sélectionne un autre héros avec sa vignette. Tu peux modifier ou annuler un ordre avant son exécution.', x: -87, z: 64 },
  { id: 'file', title: 'File d’ordres', text: 'En pause, donne un ordre à plusieurs héros : ils attendent dans une file. Lance-les avec {touche:launch} ou efface la file avec {touche:clearOrders}. Les touches {touche:speed1}, {touche:speed2} et {touche:speed3} règlent la vitesse.', x: -74, z: 48 },
  { id: 'camera', title: 'Caméra', text: 'Dans l’éditeur, la molette fait pivoter la caméra. Maj + molette déplace le centre de vue. Les flèches ou WASD déplacent la caméra en continu. En jeu, la molette règle le zoom.', x: -42, z: 42 },
  { id: 'alt', title: 'Altitudes', text: 'Monte avec {touche:climb} et redescends d’un niveau avec {touche:dive}. Chaque palier est séparé de 6 m. Les murs et les plafonds peuvent bloquer une altitude : observe leur hauteur avant de contourner un obstacle.', x: -18, z: 48 },
  { id: 'zones', title: 'Voir les gardes', text: 'Les cônes indiquent la vision des gardes. Une jauge qui se remplit signale qu’un héros est repéré. Affiche toutes les zones avec {touche:zones} et les contours des PNJ avec {touche:highlight}.', x: 13, z: 8 },
  { id: 'objets', title: 'Objets', text: 'Les objets s’activent à portée. Le nom du héros autorisé, l’altitude minimale et les prérequis sont indiqués. Approche avec le bon personnage ; une action commencée peut être interrompue si une condition n’est plus remplie.', x: 39, z: -23 },
  { id: 'skill', title: 'Pouvoirs', text: 'Utilise le pouvoir du héros choisi avec {touche:skill}. Chaque compétence a un effet et un délai de récupération. Certaines épreuves demandent un pouvoir précis dans une zone donnée : entre dans la zone puis déclenche-le.', x: -88, z: 56 },
  { id: 'combat', title: 'Combat et secours', text: 'Un garde alerté peut viser et lancer un filet. Un héros pris au piège peut se libérer seul ou être secouru par un allié proche. Le mode de combat et les sauvegardes se règlent depuis le menu Pause.', x: 50, z: 47 },
];

/**
 * Longueur d'une ligne brisée.
 * @param {number[][]} pts points [x, z]
 * @returns {number} mètres
 */
export function pathLength(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return d; }

/**
 * Piliers d'un mur fin : un pilier tous les `PILLAR_STEP` mètres de `a` à `b`, sauf dans les portes. Une porte de largeur `d` centrée en `c` (abscisse le long du mur)
 * laisse `d` mètres libres entre les surfaces des piliers : les piliers de part et d'autre sont posés en `c ± (d / 2 + PILLAR_R)`.
 * @param {number[]} a début [x, z]
 * @param {number[]} b fin [x, z]
 * @param {{c:number, d:number}[]} [doors] portes : centre le long du mur (z si le mur est vertical, x sinon) et largeur libre
 * @returns {{t:string, x:number, z:number, r:number, h:number}[]}
 */
export function pillarLine(a, b, doors = []) {
  const vertical = Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1]), k = vertical ? 1 : 0, a0 = a[k], b0 = b[k], dir = Math.sign(b0 - a0), len = Math.abs(b0 - a0);
  const lo = Math.min(a0, b0), hi = Math.max(a0, b0), gaps = doors.map((g) => [g.c - g.d / 2 - PILLAR_R, g.c + g.d / 2 + PILLAR_R]);
  // piliers de porte : deux par porte, collés au bord ; deux piliers voisins de deux portes proches fusionnent en un seul, à mi-chemin
  const jambs = gaps.flat().filter((v) => v >= lo - 1e-6 && v <= hi + 1e-6).sort((p, q) => p - q);
  const merged = /** @type {number[]} */ ([]);
  jambs.forEach((v) => { const last = merged.length - 1; if (last >= 0 && v - merged[last] < 2.5) merged[last] = (merged[last] + v) / 2; else merged.push(v); });
  const n = Math.max(1, Math.ceil(len / PILLAR_STEP));
  const regular = Array.from({ length: n + 1 }, (_, i) => a0 + (dir * len * i) / n).filter((v) => !gaps.some((q) => v > q[0] + 1e-6 && v < q[1] - 1e-6) && !merged.some((m) => Math.abs(m - v) < 1.5));
  const r2 = (/** @type {number} */ v) => Math.round(v * 100) / 100;
  return [...regular, ...merged].sort((p, q) => p - q).map((v) => ({ t: 'pillar', x: vertical ? a[0] : r2(v), z: vertical ? r2(v) : a[1], r: PILLAR_R, h: PILLAR_H }));
}

/**
 * Une réplique.
 * @param {string} who locuteur
 * @param {string} text texte (79 caractères au plus)
 * @returns {{who:string, text:string}}
 */
const L = (who, text) => ({ who, text });

/**
 * Scènes de la mission 1 (annexe B). `card` : carte-titre ; `cam` : points de la caméra guidée.
 * @returns {any[]}
 */
function scenes() {
  return [
    { id: 'P0', card: true, lines: [L('avis', 'AVIS IMPÉRIAL N° 4112 : la nage en désordre est punie de vase. Nagez droit.')] },
    { id: 'P1', lines: [
      L('calamar', 'Quelqu\'un aurait un crayon ? Je rédige ma réclamation.'), L('murene', 'On ne réclame pas en prison, Calamar. On y médite.'),
      L('calamar', 'Alors je médite par écrit. C\'est pareil, en plus long.'), L('crabe', 'Moins fort, mon petit. Je gratte le mur et il me faut du silence.'),
      L('garde', 'Trois détenus. Le compte est bon.'), L('seiche', 'Trois ? On m\'oublie déjà. Vexant, mais utile.')] },
    { id: 'A1a', lines: [L('seiche', 'Les faisceaux des gardes ? Je me glisse entre, c\'est tout un art.')] },
    { id: 'A1b', lines: [L('seiche', 'Invisible. Rien de tel pour être oubliée avec élégance.')] },
    { id: 'A1c', lines: [L('seiche', 'Une clé de moins au râtelier. Lampion compte les clés, pas les seiches.')] },
    { id: 'A1d', lines: [L('seiche', 'La sortie. Là, à portée de nageoire. Personne ne me retient.'), L('seiche', 'Derrière moi, un Calamar rédige encore sa réclamation. À voix haute.'), L('seiche', 'Bon. Pour avoir un peu de silence, je veux bien faire un détour.')] },
    { id: 'A2', lines: [L('murene', 'Enfin. Je commençais à trouver la vase décorative.'), L('seiche', 'Pas de merci, je n\'en veux pas.'), L('murene', 'Ni merci ni excuses. Murène, ancienne Garde-Lame. Nous nous entendrons.')] },
    { id: 'A3', lines: [L('crabe', 'Ah, la porte s\'ouvre. Je m\'excusais déjà auprès du mur.'), L('crabe', 'Crabe, contremaître d\'huîtrière. Ne me demandez pas de monter.')] },
    { id: 'A2b', lines: [L('murene', 'Vous êtes le contremaître ? On m\'a dit que vous ne montiez pas.'), L('crabe', 'J\'ai le vertige. Dès le premier étage, je négocie avec mes pattes.')] },
    { id: 'A3b', lines: [L('murene', 'Un contremaître. Vous montez, ou il faut vous porter ?'), L('crabe', 'J\'ai le vertige. Dès le premier étage, je négocie avec mes pattes.')] },
    { id: 'A4', lines: [L('murene', 'Le bavard d\'à côté, je présume.'), L('calamar', 'La voix du mur, enchanté ! Je me présente en dix points.'), L('calamar', 'Si quelqu\'un passe par la cage haute, je suis innocent, pour le procès-verbal.')] },
    { id: 'A5', lines: [L('murene', 'Quatre évadés, quatre caractères. Ça promet un naufrage.'), L('crabe', 'Ou une belle troupe.'), L('calamar', 'Statistiquement, plutôt le naufrage.'), L('seiche', 'Statistiquement, vous parlez trop. Avançons.')] },
    { id: 'B1', lines: [L('seiche', 'Trois lanternes, trois gardes, un seul passage. Occupons-les ensemble.'), L('calamar', 'Ensemble ? Je fais dix choses à la fois, mais pas trois personnes.'), L('murene', 'Alors accordons nos gestes. À mon signal, tous ensemble.')] },
    { id: 'B2', lines: [L('crabe', 'Ça a marché. Quelqu\'un d\'autre est surpris ?'), L('murene', 'Moi. Mais je ne l\'avouerai jamais.'), L('calamar', 'Dix choses à la fois, et pas une de travers. Je suis ému.')] },
    { id: 'B3', lines: [L('calamar', 'Nos quatre dossiers portent le même tampon. Celui des Écoutes.'), L('seiche', 'Rangez ça. Il n\'y a rien à voir.'), L('crabe', 'Elle a pâli.'), L('seiche', 'Je suis une seiche. Je ne pâlis pas.'), L('murene', 'Les Écoutes ne tamponnent pas au hasard. On nous a choisis.')] },
    { id: 'B4', lines: [L('murene', 'De là-haut, on voit tout le Bagne. Et la Spirale, au loin.'), L('murene', 'Elle est belle. Dommage que ce soit une cage.')] },
    { id: 'B5', lines: [L('crabe', 'Les cages sont ouvertes. Ça va faire un joli désordre.'), L('murene', 'Le meilleur désordre du monde.')] },
    { id: 'C1', lines: [L('lampion', 'Mes pensionnaires ! Où allez-vous si tard ? Je n\'ai rien signé.'), L('murene', 'Nous signerons nous-mêmes, Directeur. À l\'encre de Calamar.'), L('calamar', 'Je ne signe plus rien, j\'ai déjà donné.'), L('lampion', 'Éclairez-moi ces évadés, que je leur dise adieu. Merci de votre lumière.')] },
    { id: 'C2', lines: [L('crabe', 'Un filet. Évidemment. Il y en a toujours un.'), L('murene', 'Crabe ! Tenez bon, j\'arrive.'), L('calamar', 'Courage ! J\'ai dix bras, ça en fait au moins cinq pour vous !')] },
    { id: 'C3', lines: [L('crabe', 'Merci. J\'ai failli me vexer.'), L('murene', 'On ne laisse personne dans la vase. Même un crabe.'), L('crabe', 'Surtout un crabe.')] },
    { id: 'C4', lines: [L('seiche', 'Je vous attends. Par pure politesse. Dépêchez-vous.')] },
    { id: 'E1a', cam: [[66, -62]], lines: [L('lampion', 'Dommage. J\'avais déjà préparé vos étiquettes. Merci de votre lumière.'), L('calamar', 'Il nous faut un nom. Sans nom, on n\'est qu\'une bande.'), L('crabe', 'Marée Basse. C\'est quand l\'eau recule et qu\'on voit enfin le fond.'), L('murene', 'Ce que l\'Empire cache. J\'aime.'), L('seiche', 'Disons que je reste à l\'essai.')] },
    { id: 'E1b', cam: [[66, -62]], lines: [L('calamar', 'Je rédige les statuts tout de suite. Dix pages, petits caractères.'), L('murene', 'Même courant ?'), L('crabe', 'Même courant !'), L('calamar', 'Même courant !'), L('seiche', 'Même courant. À l\'essai.')] },
    { id: 'E2', card: true, lines: [L('avis', 'AVIS IMPÉRIAL N° 4113 : l\'évasion est interdite. Elle l\'était déjà, on insiste.')] },
  ];
}

/**
 * Étapes de la mission 1 (OBJ09) : douze lignes tirées des événements de la mission, dans l'ordre du parcours.
 * @returns {any[]}
 */
function steps() {
  const S = (/** @type {string} */ id, /** @type {string} */ text, /** @type {string} */ from, /** @type {string} */ done) => (from ? { id, text, from, done } : { id, text, done });
  return [
    S('cle', 'Récupérer la clé au râtelier', '', 'cle_prise'),
    S('murene', 'Libérer Murène : cellule du centre', 'cle_prise', 'murene_libre'),
    S('crabe', 'Libérer Crabe : levier au niveau 2', '', 'levier_B'),
    S('calamar', 'Libérer Calamar : cage haute, avec Murène', 'murene_libre', 'calamar_libre'),
    S('trial_seiche', 'Réussir le Mirage ou le camouflage', '', 'trial_seiche'),
    S('trial_murene', 'Réussir l’Éclair de Murène', 'murene_libre', 'trial_murene'),
    S('trial_crabe', 'Réussir le Fracas du Crabe', 'levier_B', 'trial_crabe'),
    S('trial_calamar', 'Réussir l’Encre du Calamar', 'calamar_libre', 'trial_calamar'),
    S('cour', 'Rejoindre la cour après les quatre épreuves', 'epreuves_bagne', 'a5_cour'),
    S('lanternes', 'Passer les lanternes de la cour', 'a5_cour', 'b2_nord'),
    S('registre', 'Lire le registre des Écoutes : Calamar', 'a5_cour', 'registre_lu'),
    S('phare', 'Allumer la lampe du phare : Murène, niveau 4', 'a5_cour', 'lampe'),
    S('cages', 'Ouvrir les grandes cages : Crabe', 'a5_cour', 'cages_ouvertes'),
    S('herse', 'Rejoindre la grande herse', 'b2_nord', 'acte3'),
    S('secours', 'Secourir le blessé', 'blesse', 'secours'),
    S('sortie', 'Atteindre la sortie à quatre', 'acte3', 'sortie_quatre'),
    S('mirage', 'Tester le Mirage de Seiche', '', 'pouvoir_mirage'),
    S('camo', 'Se camoufler : rester immobile 3 s', '', 'pouvoir_camo'),
    S('eclair', 'Tester l’Éclair de Murène', 'murene_libre', 'pouvoir_eclair'),
    S('fracas', 'Tester le Fracas du Crabe', 'levier_B', 'pouvoir_fracas'),
    S('encre', 'Tester l’Encre du Calamar', 'calamar_libre', 'pouvoir_encre'),
  ];
}
/**
 * Liaisons d'événements de la mission 1 : scènes, libérations des héros, effets de vision des deux objets de la voie haute.
 * @returns {any[]}
 */
function bindings() {
  const sc = (/** @type {string} */ ev, /** @type {string} */ id) => ({ ev, do: 'scene', id });
  return [
    sc('debut', 'P0'), sc('debut', 'P1'), sc('a1_cellule', 'A1a'), sc('a1_garde', 'A1b'), sc('cle_prise', 'A1c'), sc('a1_sortie', 'A1d'),
    { ev: 'murene_libre', do: 'unlock', id: 'murene' }, sc('murene_libre', 'A2'), sc('m_apres_crabe', 'A2b'),
    { ev: 'levier_B', do: 'unlock', id: 'crabe' }, sc('levier_B', 'A3'), sc('c_apres_murene', 'A3b'),
    { ev: 'calamar_libre', do: 'unlock', id: 'calamar' }, sc('calamar_libre', 'A4'),
    sc('a5_cour', 'A5'), sc('b1_cour', 'B1'), sc('b2_nord', 'B2'), sc('registre_lu', 'B3'), sc('b4_phare', 'B4'), sc('cages_ouvertes', 'B5'),
    sc('acte3', 'C1'), sc('blesse', 'C2'), sc('secours', 'C3'), sc('c4_sortie', 'C4'),
    sc('sortie_quatre', 'E1a'), sc('sortie_quatre', 'E1b'), sc('sortie_quatre', 'E2'),
    { ev: 'treuil', do: 'vision', grp: LIGHT_FX.treuil.grp, f: LIGHT_FX.treuil.f, t: LIGHT_FX.treuil.t },
    { ev: 'lampe', do: 'vision', grp: LIGHT_FX.lampe.grp, f: LIGHT_FX.lampe.f, t: LIGHT_FX.lampe.t },
  ];
}

/**
 * Objets du niveau : grands murs, murs fins en piliers, pilier du phare, têtes de corail.
 * @returns {any[]}
 */
function objects() {
  /** @type {any[]} */ const o = [];
  const wall = (/** @type {number} */ ax, /** @type {number} */ az, /** @type {number} */ bx, /** @type {number} */ bz, /** @type {number} */ h) => o.push({ t: 'wall', ax, az, bx, bz, w: BIG_WALL_W, h });
  wall(-30, -90, -30, 39, WALL_NORTH_H); wall(-30, 53, -30, 90, WALL_SOUTH_H);
  wall(26, -90, 26, -37, WALL_BIG_H); wall(26, -23, 26, 90, WALL_BIG_H);
  wall(58, -90, 58, 33, WALL_BIG_H); wall(58, 47, 58, 90, WALL_BIG_H);
  const pil = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {any[]} */ doors = []) => pillarLine(a, b, doors).forEach((p) => { if (!o.some((q) => q.t === 'pillar' && Math.hypot(q.x - p.x, q.z - p.z) < 1.5)) o.push(p); });
  // le toit des cachots : le dessous est à 9 m, sous le niveau 2.
  o.push({ t: 'toit', x: -72, z: 60, w: 36, d: 32, y: PRISON_ROOF_Y });
  // cachots
  pil([-90, 44], [-54, 44]); pil([-54, 44], [-54, 76], [{ c: 52, d: 10 }]); pil([-90, 76], [-54, 76]);
  pil([-90, 60], [-54, 60], [{ c: -83, d: 8 }, { c: -70, d: 8 }, { c: -59, d: 8 }]); pil([-76, 60], [-76, 76]); pil([-64, 60], [-64, 76]);
  // archives
  pil([2, -50], [18, -50]); pil([2, -34], [18, -34], [{ c: 10, d: 8 }]); pil([2, -50], [2, -34]); pil([18, -50], [18, -34]);
  // grandes cages
  pil([-54, -38], [-40, -38]); pil([-54, -22], [-40, -22]); pil([-54, -38], [-54, -22]); pil([-40, -38], [-40, -22], [{ c: -30, d: 8 }]);
  o.push({ t: 'pillar', x: 0, z: 0, r: 6, h: LIGHTHOUSE_PILLAR_H });
  [[-18, 30], [-12, -12], [14, 24], [16, -14], [-60, -4], [-48, 20], [72, -20], [76, -48]].forEach((p) => o.push({ t: 'bommie', x: p[0], z: p[1], s: 2 }));
  return o;
}

/**
 * Gardes : neuf baudroies, quatre poissons-globes. Le cap `Math.PI` du globe des archives regarde vers les z négatifs (la porte des archives).
 * @returns {any[]}
 */
function enemies() {
  const B = (/** @type {number[][]} */ pts, lv = 0, grp = '') => ({ k: 'baudroie', lv, heading: 0, pts, ...(grp ? { grp } : {}) });
  const G = (/** @type {number} */ x, /** @type {number} */ z, lv = 0, heading = 0, grp = '') => ({ k: 'globe', lv, heading, pts: [[x, z]], ...(grp ? { grp } : {}) });
  return [
    B([[-86, 50], [-60, 50]]), B([[-44, 42], [-36, 42], [-36, 50], [-44, 50]]), B([[-24, 60], [-24, 84]], 1),
    B([[34, 24], [50, 24]], 0, 'cour'), B([[50, -12], [34, -12]], 0, 'cour'), B([[42, -8], [42, 18]], 0, 'cour'),
    B([[-36, -40], [-36, -20]]), B([[48, 34], [48, 52]], 0, 'herse'), B([[68, 34], [68, 52]], 0, 'herse'),
    G(37, 6, 2, 0, 'cour'), G(47, 6, 2, 0, 'cour'), G(10, -28, 0, Math.PI), G(51, 44, 1, 0, 'herse'),
  ];
}

/**
 * Objets interactifs (props) : clé, cellules, herses, leviers, cage, lampe, registre, lanternes, treuil, filet.
 * @returns {any[]}
 */
function props() {
  return [
    { id: 'ratelier', k: 'ratelier', x: -40, z: 46, who: ['seiche'], need: 'trial_seiche', ev: 'cle_prise' },
    { id: 'celMurene', k: 'cage', x: -70, z: 60, who: ['seiche'], t: 2, need: 'cle_prise', ev: 'murene_libre' },
    { id: 'herseB', k: 'herse', x: -63, z: 60, x2: -55, z2: 60, w: 2, h: 28, st: 'closed' },
    { id: 'levierB', k: 'levier', x: -30, z: 70, lv: 2, t: 2, ev: 'levier_B', opens: ['herseB'] },
    { id: 'caserneNord', k: 'caserne', x: -36, z: 46, st: 'open' },
    { id: 'caserneSud', k: 'caserne', x: 60, z: 38, st: 'open' },
    { id: 'levierCaser', k: 'levier', x: 50, z: 53, who: ['crabe'], lv: 1, t: 2, closes: ['caserneNord', 'caserneSud'] },
    { id: 'cageCalamar', k: 'cage', x: 0, z: 0, lv: 3, who: ['murene'], t: 3, need: 'trial_murene', ev: 'calamar_libre' },
    { id: 'lampe', k: 'lampe', x: 0, z: 0, lv: 4, who: ['murene'], t: 3, ev: 'lampe' },
    { id: 'registre', k: 'registre', x: 10, z: -42, who: ['calamar'], t: 4, need: 'trial_calamar', ev: 'registre_lu' },
    { id: 'cageGrande', k: 'cage', x: -47, z: -30, who: ['crabe'], t: 4, need: 'trial_crabe', ev: 'cages_ouvertes' },
    { id: 'lanterne1', k: 'lanterne', x: 36, z: -12, grp: 'cour' }, { id: 'lanterne2', k: 'lanterne', x: 42, z: 6, grp: 'cour' }, { id: 'lanterne3', k: 'lanterne', x: 36, z: 24, grp: 'cour' },
    { id: 'treuil', k: 'treuil', x: 42, z: 22, lv: 4, who: ['murene'], t: 3, ev: 'treuil' },
    { id: 'grandeHerse', k: 'herse', x: 58, z: 35, x2: 58, z2: 45, w: 2, h: 28, st: 'open', alert: true, full: true },
    { id: 'herseCour', k: 'herse', x: 26, z: -35, x2: 26, z2: -25, w: 2, h: 28, st: 'open', alert: true },
    { id: 'herseEnc', k: 'herse', x: -30, z: 41, x2: -30, z2: 51, w: 2, h: WALL_NORTH_H, st: 'open', alert: true },
    { id: 'filet', k: 'filet', x: 56, z: 40, ev: 'filet_leve' },
  ];
}

/**
 * Zones de déclenchement : messages, scènes, alarme, piège du filet, victoire à quatre, trois affiches.
 * @returns {any[]}
 */
function triggers() {
  const M = (/** @type {number} */ x, /** @type {number} */ z, /** @type {number} */ r, /** @type {string} */ ev, /** @type {string} */ text = '', /** @type {any} */ o = {}) => ({ t: 'msg', x, z, r, text, ...(ev ? { ev } : {}), ...o });
  return [
    M(-83, 56, 4, 'a1_cellule'), M(-70, 50, 6, 'a1_garde'), M(-34, 46, 8, 'a1_sortie'),
    M(26, -30, 8, 'a5_cour', '', { all: true, need: 'epreuves_bagne' }), M(42, 6, 14, 'b1_cour'), M(42, 30, 6, 'b2_nord'), M(0, 0, 9, 'b4_phare'),
    M(42, 22, 5, '', 'Le treuil des lanternes, au niveau 4'), M(-47, -30, 8, '', 'Les grandes cages : une porte à forcer'),
    M(54, 40, 10, 'acte3'), { t: 'alarm', x: 54, z: 40, r: 6 }, { t: 'hurt', x: 56, z: 40, r: 5, hero: 'crabe' },
    M(66, -62, 8, 'c4_sortie', '', { hero: 'seiche' }), { t: 'win', x: 66, z: -62, r: 7, all: true },
    M(-20, 20, 6, '', 'AVIS N° 4098 : la vase est un bien public. Merci de ne pas la quitter.'),
    M(20, 36, 6, '', 'AVIS N° 4105 : un détenu heureux est un détenu droit. Souriez en ligne.'),
    M(36, -22, 6, '', 'AVIS N° 4110 : toute évasion doit être signalée trois jours avant.'),
  ];
}

/**
 * Données brutes de la mission 1, à poser sur un niveau vide (level.js) puis à normaliser.
 * @returns {any}
 */
export function bagneData() {
  return {
    name: 'Bagne de la Vase', seed: 1, half: 90,
    start: { x: -83, z: 68 }, objective: { x: 66, z: -62 },
    objects: objects(), enemies: enemies(), sonars: [[68, -54]],
    npcs: [
      { k: 'raie', pts: [[-10, 30], [14, 30], [14, -20], [-10, -20]] }, { k: 'raie', pts: [[-20, 70], [-8, 50], [10, 50]] },
      { k: 'tortue', pts: [[-48, -28]] }, { k: 'tortue', pts: [[-46, -32]] }, { k: 'lampion', pts: [[58, 50]], hidden: 'acte3' },
    ],
    triggers: triggers(), props: [...props(), ...BAGNE_SCROLLS.map((p) => ({ ...p, k: 'parchemin' }))], events: bindings(), scenes: scenes(), steps: steps(),
    heroStarts: [
      { k: 'seiche', x: -83, z: 68 }, { k: 'murene', x: -70, z: 68, locked: true }, { k: 'crabe', x: -59, z: 68, locked: true }, { k: 'calamar', x: 0, z: 0, locked: true, lv: 3 },
    ],
    spawns: [{ x: -36, z: 46 }, { x: 60, z: 38 }],
  };
}
