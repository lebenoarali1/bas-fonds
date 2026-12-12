/**
 * @file Plan d'une carte : dessin à plat (vue du dessus) d'un niveau, pour l'exporter en image PNG.
 *
 * Rôle : produire une image lisible de la carte telle que l'éditeur la décrit : relief en fond, grille de 20 m, départ, objectif,
 * gardes avec leur parcours et leur niveau, sonars, PNJ neutres, objets, zones de corail dangereux, zones de décor et déclencheurs, plus un titre et une légende.
 * Utilisé par : main.js (exportPlan, appelé par le bouton Exporter de l'éditeur).
 * Comment : drawPlan écrit dans un contexte 2D fourni, sans toucher au DOM ; le relief est passé sous forme d'une image déjà dessinée
 * (le fond de la mini carte du jeu). Les positions du niveau (mètres, axes x et z) deviennent des pixels par planCoords, testée à part.
 * Manipule : un niveau au format de level.js, une image de relief, le catalogue species.js pour les couleurs des gardes.
 */
import { colorOf } from './species.js';
import { faultGeom, mouthGeom, mouthRoles } from './level.js';

/**
 * Convertit une position de la carte en mètres en position dans l'image.
 * Le centre de la carte est au centre de l'image ; x va vers la droite, z vers le bas.
 * @param {number} x position en mètres
 * @param {number} z position en mètres
 * @param {number} half demi côté de la carte, en mètres
 * @param {number} size côté de la zone de la carte dans l'image, en pixels
 * @param {number} [ox] décalage horizontal de la zone dans l'image
 * @param {number} [oy] décalage vertical de la zone dans l'image
 * @returns {[number, number]} abscisse et ordonnée en pixels
 */
export function planCoords(x, z, half, size, ox = 0, oy = 0) {
  return [ox + (x / half * 0.5 + 0.5) * size, oy + (z / half * 0.5 + 0.5) * size];
}

/** Couleurs des PNJ neutres et des marques de la légende. */
const NPC_COLOR = '#b8f0d8';
/** Marge autour de la carte et hauteur du bandeau de titre, en pixels. */
/** Couleur des failles sur le plan. */
const FAULT_COLOR = '#ffa94d';
/** Couleur des bouches de grotte sur le plan. */
const MOUTH_COLOR = '#8be9ff';
const MARGIN = 28, HEAD = 44;

/**
 * Taille de l'image pour une carte de côté `side` pixels : la carte plus marge, titre et légende.
 * @param {number} side côté de la carte en pixels
 * @returns {{ w: number, h: number }}
 */
export function planSize(side) { return { w: side + MARGIN * 2, h: side + MARGIN * 2 + HEAD + 34 }; }

/**
 * Dessine le plan d'un niveau.
 * @param {CanvasRenderingContext2D} g contexte 2D de l'image, de la taille donnée par planSize
 * @param {number} side côté de la carte en pixels
 * @param {any} L niveau normalisé (format de level.js)
 * @param {CanvasImageSource|null} relief image du relief vue du dessus, ou null pour un fond uni
 * @param {number} [span] demi côté représenté par l'image, en mètres : la carte plus la falaise et les failles (par défaut le demi côté de la carte)
 */
export function drawPlan(g, side, L, relief, span = L.half) {
  const { w, h } = planSize(side), half = L.half, ox = MARGIN, oy = MARGIN + HEAD;
  /** @type {(x:number,z:number)=>[number,number]} */
  const P = (x, z) => planCoords(x, z, span, side, ox, oy);
  const k = side / (span * 2);
  g.fillStyle = '#05121c'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#e8f4ff'; g.font = 'bold 22px Arial, sans-serif'; g.textBaseline = 'alphabetic'; g.fillText(String(L.name || 'Carte'), MARGIN, MARGIN + 18);
  g.fillStyle = '#8fb4c8'; g.font = '13px Arial, sans-serif'; g.textAlign = 'right';
  g.fillText('Bas Fonds : ' + half * 2 + ' m x ' + half * 2 + ' m, graine ' + L.seed, w - MARGIN, MARGIN + 18); g.textAlign = 'left';

  g.save(); g.beginPath(); g.rect(ox, oy, side, side); g.clip();
  if (relief) { try { g.drawImage(relief, ox, oy, side, side); } catch (e) { g.fillStyle = '#0c2433'; g.fillRect(ox, oy, side, side); } } else { g.fillStyle = '#0c2433'; g.fillRect(ox, oy, side, side); }
  // grille de 20 m
  g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; g.beginPath();
  for (let m = -Math.floor(span / 20) * 20; m <= span; m += 20) { const [a, b] = P(m, m); g.moveTo(a, oy); g.lineTo(a, oy + side); g.moveTo(ox, b); g.lineTo(ox + side, b); }
  g.stroke();
  // limite de la zone jouable et failles dans la falaise
  const cave = L.terrain && L.terrain.cave && L.terrain.cave.rooms.length ? L.terrain.cave : null;
  if (cave) {
    // grotte : passages en bandes claires, salles en ellipses pointillées
    g.lineCap = 'round'; g.strokeStyle = 'rgba(255,255,255,0.10)';
    cave.passages.forEach((/** @type {number[]} */ p) => { const [a, b] = P(p[0], p[1]), [c, d] = P(p[2], p[3]); g.lineWidth = Math.max(2, p[4] * k); g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); });
    g.lineCap = 'butt'; g.fillStyle = 'rgba(255,255,255,0.05)'; g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1.5; g.setLineDash([8, 5]);
    cave.rooms.forEach((/** @type {number[]} */ r) => { const [a, b] = P(r[0], r[1]); g.beginPath(); g.ellipse(a, b, r[2] * k, r[3] * k, r[4], 0, Math.PI * 2); g.fill(); g.stroke(); });
    g.setLineDash([]);
  } else { const [a0, b0] = P(-half, -half), [a1, b1] = P(half, half); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.5; g.setLineDash([8, 5]); g.strokeRect(a0, b0, a1 - a0, b1 - b0); g.setLineDash([]); }
  (L.terrain && L.terrain.faults || []).forEach((/** @type {number[]} */ f) => {
    const q = faultGeom(f), [ax, ay] = P(q.x, q.z), [bx, by] = P(q.ex, q.ez), [cx, cy] = P(q.ex, q.ez);
    g.strokeStyle = FAULT_COLOR; g.fillStyle = FAULT_COLOR; g.lineWidth = Math.max(3, q.hw * 2 * k); g.globalAlpha = 0.35; g.lineCap = 'round'; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke(); g.lineCap = 'butt';
    g.beginPath(); g.arc(cx, cy, q.cr * k, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, q.cr * k, 0, Math.PI * 2); g.stroke();
  });
  // bouches de grotte : trait sur le bord, flèche vers la mer et rôle (Entrée, Sortie)
  if (cave) {
    const roles = mouthRoles(L); g.lineCap = 'round';
    (cave.mouths || []).forEach((/** @type {number[]} */ m, /** @type {number} */ i) => {
      const q = mouthGeom(m), nx = -q.dz, nz = q.dx, [ax, ay] = P(q.x - nx * q.w / 2, q.z - nz * q.w / 2), [bx, by] = P(q.x + nx * q.w / 2, q.z + nz * q.w / 2), [px, py] = P(q.x, q.z), [tx, ty] = P(q.x - q.dx * 7, q.z - q.dz * 7), [ux, uy] = P(q.x - q.dx * 17, q.z - q.dz * 17), sx = -(ty - py) * 0.5, sy = (tx - px) * 0.5;
      g.strokeStyle = MOUTH_COLOR; g.fillStyle = MOUTH_COLOR; g.lineWidth = 4; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      g.beginPath(); g.moveTo(px, py); g.lineTo(tx + sx, ty + sy); g.lineTo(tx - sx, ty - sy); g.closePath(); g.fill();
      g.font = 'bold 12px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(roles[i], ux, uy);
    });
    g.lineCap = 'butt'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  // zones de décor
  const ZC = { kelp: '#3fbf6a', reef: '#ff8f6a', vent: '#ffd25a', grass: '#8bd05a', rock: '#9aa4ae' };
  Object.keys(ZC).forEach((kind) => { (L.zones[kind] || []).forEach((/** @type {number[]} */ z) => { const [a, b] = P(z[0], z[1]); g.strokeStyle = ZC[/** @type {keyof typeof ZC} */ (kind)]; g.globalAlpha = 0.55; g.setLineDash([5, 4]); g.beginPath(); g.arc(a, b, z[2] * k, 0, Math.PI * 2); g.stroke(); }); });
  g.setLineDash([]); g.globalAlpha = 1;
  // déclencheurs
  (L.triggers || []).forEach((/** @type {any} */ t) => { const [a, b] = P(t.x, t.z); g.strokeStyle = '#c78bff'; g.lineWidth = 1.5; g.setLineDash([3, 3]); g.beginPath(); g.arc(a, b, t.r * k, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.fillStyle = '#c78bff'; g.fillRect(a - 3, b - 3, 6, 6); });
  // zones de corail dangereux : disque rouge translucide, sous les objets
  (L.objects || []).forEach((/** @type {any} */ o) => { if (o.t !== 'bommie' || !(o.hz > 0)) return; const [a, b] = P(o.x, o.z); g.fillStyle = 'rgba(255,60,50,0.22)'; g.strokeStyle = '#ff4a3a'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.arc(a, b, o.hz * k, 0, Math.PI * 2); g.fill(); g.stroke(); g.setLineDash([]); });
  // reliefs infranchissables : même disque rouge, sous les objets
  ((L.terrain && L.terrain.bumps) || []).forEach((/** @type {number[]} */ q) => { if (!(q[4] > 0 && q[3] > 0)) return; const [a, b] = P(q[0], q[1]); g.fillStyle = 'rgba(255,60,50,0.22)'; g.strokeStyle = '#ff4a3a'; g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.arc(a, b, q[2] * k, 0, Math.PI * 2); g.fill(); g.stroke(); g.setLineDash([]); });
  // objets
  (L.objects || []).forEach((/** @type {any} */ o) => {
    if (o.t === 'wall') { const [a, b] = P(o.ax, o.az), [c, d] = P(o.bx, o.bz); g.lineCap = 'round'; g.strokeStyle = 'rgba(210,215,225,0.9)'; g.lineWidth = Math.max(2, o.w * k); g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); g.lineCap = 'butt'; return; }
    const [a, b] = P(o.x, o.z), r = Math.max(2.5, (o.r || o.s || 1.5) * k); g.fillStyle = 'rgba(210,215,225,0.85)'; g.strokeStyle = '#1a2630'; g.lineWidth = 1; g.beginPath(); if (o.t === 'pillar') g.arc(a, b, r, 0, Math.PI * 2); else g.rect(a - r, b - r, r * 2, r * 2); g.fill(); g.stroke(); });
  // parcours des gardes et des PNJ
  /**
   * Trace un parcours en pointillé.
   * @param {number[][]} pts points [x, z]
   * @param {string} col couleur
   */
  const path = (pts, col) => { if (pts.length < 2) return; g.strokeStyle = col; g.globalAlpha = 0.6; g.lineWidth = 1.5; g.setLineDash([6, 4]); g.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p[0], p[1]); if (i) g.lineTo(a, b); else g.moveTo(a, b); }); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; };
  (L.npcs || []).forEach((/** @type {any} */ n) => { path(n.pts, NPC_COLOR); const [a, b] = P(n.pts[0][0], n.pts[0][1]); g.fillStyle = NPC_COLOR; g.beginPath(); g.arc(a, b, 3.5, 0, Math.PI * 2); g.fill(); });
  (L.enemies || []).forEach((/** @type {any} */ e) => {
    const col = colorOf(e.k); path(e.pts, col);
    const [a, b] = P(e.pts[0][0], e.pts[0][1]); g.fillStyle = col; g.strokeStyle = '#000'; g.lineWidth = 1.2; g.beginPath(); g.arc(a, b, 6, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#000'; g.font = 'bold 9px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(e.lv), a, b + 0.5);
    g.strokeStyle = col; g.lineWidth = 2; g.beginPath(); g.moveTo(a, b); g.lineTo(a + Math.sin(e.heading || 0) * 12, b + Math.cos(e.heading || 0) * 12); g.stroke();
  });
  g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  (L.sonars || []).forEach((/** @type {number[]} */ p) => { const [a, b] = P(p[0], p[1]); g.fillStyle = '#66e6ff'; g.strokeStyle = '#000'; g.beginPath(); g.moveTo(a, b - 6); g.lineTo(a + 6, b + 4); g.lineTo(a - 6, b + 4); g.closePath(); g.fill(); g.stroke(); });
  (L.vents || []).forEach((/** @type {number[]} */ p) => { const [a, b] = P(p[0], p[1]); g.fillStyle = '#ffd25a'; g.beginPath(); g.arc(a, b, 3, 0, Math.PI * 2); g.fill(); });
  // départ et objectif
  const [sx, sy] = P(L.start.x, L.start.z); g.fillStyle = '#5fe08a'; g.strokeStyle = '#000'; g.lineWidth = 1.5; g.beginPath(); g.arc(sx, sy, 8, 0, Math.PI * 2); g.fill(); g.stroke();
  const [gx, gy] = P(L.objective.x, L.objective.z); g.fillStyle = '#ffd25a'; g.beginPath(); g.moveTo(gx, gy - 10); g.lineTo(gx + 8, gy); g.lineTo(gx, gy + 10); g.lineTo(gx - 8, gy); g.closePath(); g.fill(); g.stroke();
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.strokeRect(ox + 0.5, oy + 0.5, side - 1, side - 1);

  // échelle et légende
  const ly = oy + side + 22;
  g.fillStyle = '#e8f4ff'; g.fillRect(ox, ly - 12, 20 * k, 3); g.font = '12px Arial, sans-serif'; g.fillStyle = '#8fb4c8'; g.fillText('20 m', ox + 20 * k + 6, ly - 6);
  const items = [['#5fe08a', 'Départ'], ['#ffd25a', 'Objectif'], ['#ffb020', 'Garde (chiffre : niveau)'], ['#66e6ff', 'Sonar'], [NPC_COLOR, 'PNJ neutre'], ['#c78bff', 'Déclencheur'], [FAULT_COLOR, 'Faille'], ['#ff4a3a', 'Corail dangereux']];
  let lx = ox + 110;
  items.forEach(([c, t]) => { g.fillStyle = c; g.beginPath(); g.arc(lx, ly - 9, 4, 0, Math.PI * 2); g.fill(); g.fillStyle = '#8fb4c8'; g.fillText(t, lx + 9, ly - 5); lx += 22 + g.measureText(t).width; });
}
