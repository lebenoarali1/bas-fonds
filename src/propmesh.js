/**
 * @file Modèles 3D des objets interactifs : clé, levier, cage, registre, râtelier, filet, herse, lanterne, treuil, lampe (v2, lot 5).
 *
 * Rôle : fabriquer, avec des formes simples et sans image, le groupe three.js de chaque objet du niveau et le repeindre selon son état (ouvert ou fermé, herse montée ou descendue).
 * Utilisé par : main.js (construction des objets du niveau, mise à jour à chaque image).
 * Comment : `makePropMesh(d)` renvoie un groupe dont les parties mobiles sont gardées dans `userData.parts` ; `paintProp(g, d, st, anim)` règle ces parties. Aucune règle de jeu ici (voir props.js).
 * Manipule : des objets `prop` du format de niveau, des maillages three.js.
 */
import * as THREE from 'three';
import { PROP_INERT, CASERNE } from './props.js';

/** Style global des herses : corail noir et algues par défaut ; passer à 'fer' restaure la herse historique. */
export const HERSE_STYLE = 'corail';

/** Matériau standard à facettes. */
const mat = (/** @type {number} */ color, /** @type {number} */ emissive = 0, rough = 0.6, metal = 0.2) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, emissive, flatShading: true });
const box = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ d) => new THREE.BoxGeometry(w, h, d);
const cyl = (/** @type {number} */ r1, /** @type {number} */ r2, /** @type {number} */ h, n = 8) => new THREE.CylinderGeometry(r1, r2, h, n);

/**
 * Construit le modèle d'un objet. Le groupe est posé en (0, 0, 0) : main.js le place au sol, à l'altitude du niveau minimal de l'objet. Une herse s'étend le long de l'axe X local sur la longueur du segment.
 * @param {any} d objet du niveau (`id`, `k`, ...)
 * @returns {THREE.Group} groupe avec `userData.parts`, `userData.cat` = 'prop', `userData.pick` (hauteur du point de visée)
 */
export function makePropMesh(d) {
  const g = new THREE.Group(), parts = /** @type {Record<string, any>} */ ({});
  const add = (/** @type {THREE.BufferGeometry} */ geo, /** @type {THREE.Material} */ m, x = 0, y = 0, z = 0, /** @type {THREE.Object3D} */ to = g) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o; };
  const iron = mat(0x414844, 0, 0.84, 0.45), gold = mat(0xbca16e, 0x241a08, 0.78, 0.48), wood = mat(0x6b4a2f, 0, 0.9, 0), paper = mat(0xf2e8c9, 0x16140c);
  let pick = 1.4;
  switch (d.k) {
    case 'cle': {
      parts.key = new THREE.Group(); g.add(parts.key);
      add(new THREE.TorusGeometry(0.35, 0.09, 6, 12), gold, 0, 1.2, 0, parts.key); add(box(0.12, 0.8, 0.12), gold, 0, 0.6, 0, parts.key); add(box(0.3, 0.1, 0.1), gold, 0.15, 0.25, 0, parts.key);
      break;
    }
    case 'levier':
      add(cyl(0.38, 0.44, 0.18, 8), gold, 0, 0.54, 0);
      add(cyl(0.7, 0.9, 0.5), iron, 0, 0.25, 0); parts.handle = add(cyl(0.09, 0.09, 1.8, 6), mat(0xff6a4a, 0x2a0c06), 0, 0.9, 0); parts.handle.geometry.translate(0, 0.9, 0); parts.handle.position.y = 0.5;
      add(new THREE.SphereGeometry(0.2, 8, 6), mat(0xff6a4a, 0x2a0c06), 0, 0, 0, parts.handle).position.y = 1.8; pick = 1.6;
      break;
    case 'cage': {
      add(cyl(1.5, 1.5, 0.2, 12), iron, 0, 0.1, 0); add(cyl(1.5, 1.5, 0.2, 12), iron, 0, 3.3, 0);
      for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; add(cyl(0.06, 0.06, 3.2, 5), iron, Math.cos(a) * 1.4, 1.7, Math.sin(a) * 1.4); }
      for (const y of [0.35, 3.05]) add(new THREE.TorusGeometry(1.40, 0.075, 5, 16), iron, 0, y, 0).rotation.x = Math.PI / 2;
      parts.door = new THREE.Group(); parts.door.position.set(1.4, 0, 0); g.add(parts.door);
      add(box(0.14, 0.32, 0.32), gold, 0.08, 1.65, 0.42, parts.door);
      for (let k = -1; k <= 1; k++) add(cyl(0.06, 0.06, 3.2, 5), mat(0x8a949c, 0, 0.6, 0.6), 0, 1.7, k * 0.45, parts.door);
      add(cyl(0.05, 0.05, 1.6, 5), iron, 0, 1.7, 0, parts.door).rotation.x = Math.PI / 2; pick = 1.8;
      break;
    }
    case 'registre':
      add(box(1.2, 1.1, 1.2), wood, 0, 0.55, 0); parts.book = add(box(0.9, 0.08, 0.7), paper, 0, 1.2, 0); parts.book.rotation.x = -0.35; add(box(0.95, 0.06, 0.05), iron, 0, 1.17, 0.3); pick = 1.4;
      break;
    case 'ratelier':
      add(box(2.4, 0.2, 0.3), wood, 0, 2.2, 0); add(box(0.2, 2.2, 0.3), wood, -1.1, 1.1, 0); add(box(0.2, 2.2, 0.3), wood, 1.1, 1.1, 0);
      parts.keys = new THREE.Group(); g.add(parts.keys);
      for (let k = -1; k <= 1; k++) { add(new THREE.TorusGeometry(0.18, 0.05, 5, 8), gold, k * 0.7, 1.7, 0.1, parts.keys); add(box(0.06, 0.6, 0.06), gold, k * 0.7, 1.25, 0.1, parts.keys); }
      pick = 1.6;
      break;
    case 'filet': {
      const m = new THREE.MeshBasicMaterial({ color: 0xcfd8dc, wireframe: true, transparent: true, opacity: 0.7 });
      parts.net = add(new THREE.PlaneGeometry(7, 7, 7, 7), m, 0, 4.5, 0); parts.net.rotation.x = -Math.PI / 2; pick = 3;
      break;
    }
    case 'herse': {
      const L = Math.hypot((d.x2 ?? d.x) - d.x, (d.z2 ?? d.z) - d.z), h = d.h || 28, n = Math.max(2, Math.round(L / 1.5)), bars = new THREE.Group();
      const coral = HERSE_STYLE === 'corail';
      const stemMat = coral ? mat(0x292f2b, 0x030504, 0.96, 0.02) : iron;
      const algaeMat = coral ? mat(0x414b32, 0x050704, 0.94, 0) : iron;
      for (let i = 0; i <= n; i++) {
        const x = -L / 2 + L * i / n;
        if (!coral) add(box(0.4, h, 0.4), iron, x, h / 2, 0, bars);
        else {
          add(new THREE.CylinderGeometry(0.2, 0.38, h, 6), stemMat, x, h / 2, 0, bars);
          if (i % 2 === 0) {
            for (const side of [-1, 1]) {
              const len = 0.75 + (i % 3) * 0.16;
              const y = h * (side < 0 ? 0.34 : 0.64);
              const branch = add(new THREE.CylinderGeometry(0.07, 0.16, len, 5), stemMat,
                x + side * len * 0.36, y + len * 0.12, side * 0.18, bars);
              branch.rotation.z = side * -0.75; branch.rotation.x = side * 0.22;
            }
          }
        }
      }
      add(box(L, 0.8, 0.9), coral ? stemMat : mat(0x2c353d, 0, 0.7, 0.5), 0, h, 0, bars);
      add(box(L, 0.5, 0.6), coral ? stemMat : iron, 0, 1, 0, bars);
      add(box(L, 0.5, 0.6), coral ? stemMat : iron, 0, h * 0.5, 0, bars);
      let algaeCount = 0;
      if (coral) for (let i = 0; i <= n; i += 3) {
        const x = -L / 2 + L * i / n, sway = i % 2 ? 1 : -1;
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(x, 0.3, 0),
          new THREE.Vector3(x + sway * 0.35, h * 0.18, 0.22),
          new THREE.Vector3(x - sway * 0.28, h * 0.34, 0.38),
          new THREE.Vector3(x + sway * 0.45, h * 0.48, 0.2),
        ]);
        add(new THREE.TubeGeometry(curve, 14, 0.12, 5, false), algaeMat, 0, 0, 0, bars);
        algaeCount++;
      }
      parts.bars = bars; g.add(bars); pick = Math.min(h, 6);
      g.userData.herseStyle = HERSE_STYLE; g.userData.algaeCount = algaeCount;
      break;
    }
    case 'lanterne': {
      add(cyl(0.05, 0.05, 1.4, 5), iron, 0, 2.6, 0);
      parts.bulb = add(new THREE.SphereGeometry(0.48, 12, 8), mat(0xe5b875, 0xc98b38, 0.55, 0), 0, 1.6, 0);
      add(cyl(0.35, 0.6, 0.25, 8), iron, 0, 2.15, 0);
      add(cyl(0.6, 0.42, 0.18, 8), iron, 0, 1.04, 0);
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        add(cyl(0.035, 0.035, 1.0, 5), iron, 0.55 * Math.cos(a), 1.6, 0.55 * Math.sin(a));
      }
      pick = 1.6;
      break;
    }
    case 'treuil':
      for (const x of [-0.65, 0.65]) add(box(0.18, 1.15, 0.9), iron, x, 0.60, 0);
      add(box(1.6, 1, 1.2), iron, 0, 0.5, 0); parts.drum = add(cyl(0.45, 0.45, 1.6, 10), wood, 0, 1.25, 0); parts.drum.rotation.z = Math.PI / 2; add(box(0.1, 0.1, 1.2), iron, 1, 1.25, 0, parts.drum).rotation.z = Math.PI / 2; pick = 1.4;
      break;
    case 'lampe':
      add(cyl(0.3, 0.5, 1.2), iron, 0, 0.6, 0); parts.bulb = add(new THREE.SphereGeometry(1.1, 12, 10), mat(0xfff3b0, 0xffe070, 0.3, 0), 0, 2, 0); pick = 2;
      break;
    case 'parchemin': {
      // Coquille ouverte, papier et point d'interrogation sculpté en tubes lumineux, sans image bitmap.
      const shell = new THREE.Group(); g.add(shell); parts.shell = shell;
      const shellMat = mat(0xe9a96f, 0x4b1806, 0.85, 0.05);
      const half = new THREE.SphereGeometry(0.78, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
      const bowl = add(half, shellMat, 0, 0.22, 0, shell); bowl.scale.set(1.25, 0.45, 0.9);
      const paperMat = mat(0xfff0c2, 0x4b3b0d, 0.75, 0);
      const paperRoll = add(cyl(0.22, 0.22, 1.15, 10), paperMat, 0.05, 0.52, -0.05, shell);
      paperRoll.rotation.z = Math.PI / 2;
      add(box(0.8, 0.08, 0.95), paperMat, 0.1, 0.48, -0.26, shell).rotation.x = -0.12;
      const question = new THREE.Group(); shell.add(question); question.position.set(0.08, 0.92, -0.4);
      const qMat = new THREE.MeshBasicMaterial({ color: 0xffff82, toneMapped: false });
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.3, 0.48, 0), new THREE.Vector3(0.02, 0.68, 0),
        new THREE.Vector3(0.36, 0.48, 0), new THREE.Vector3(0.31, 0.2, 0),
        new THREE.Vector3(0.03, -0.02, 0), new THREE.Vector3(0, -0.24, 0),
      ]);
      add(new THREE.TubeGeometry(curve, 18, 0.095, 7, false), qMat, 0, 0, 0, question);
      add(new THREE.SphereGeometry(0.11, 8, 6), qMat, 0, -0.52, 0, question);
      pick = 3.2;
      break;
    }
    case 'caserne': {
      const stone = mat(0x686b5c, 0x080a06, 0.94, 0.08), trim = mat(0x41463b, 0, 0.86, 0.22);
      // Bâtiment cylindrique de diamètre 2r et de 9 m de haut, avec une entrée côté +Z.
      const r = d.r || CASERNE.radius;
      add(cyl(r * 0.95, r, 0.5, 12), trim, 0, 0.25, 0);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.35) continue;
        add(box(0.55, 9, 0.55), stone, Math.sin(a) * r * 0.88, 4.5, Math.cos(a) * r * 0.88);
        for (const y of [0.7, 4.3, 8.5]) add(box(0.72, 0.24, 0.72), trim, Math.sin(a) * r * 0.88, y, Math.cos(a) * r * 0.88);
      }
      add(cyl(0.22, 0.22, 0.45, 10), trim, 0, 8.95, 0);
      add(cyl(r * 1.02, r * 0.95, 0.35, 12), trim, 0, 9.0, 0);
      parts.seal = new THREE.Group(); g.add(parts.seal);
      add(box(r * 0.7, 7.6, 0.35), iron, 0, 4.25, r * 0.85, parts.seal);
      add(box(r * 0.76, 0.35, 0.55), trim, 0, 8.1, r * 0.85, parts.seal);
      // Insigne impérial : plaque de bronze patiné et trident en relief sur le sceau.
      const plaque = mat(0x653f36, 0, 0.88, 0.15), bronze = mat(0xa58b59, 0, 0.75, 0.4);
      const ez = r * 0.85 + 0.22, ew = Math.min(r * 0.48, 1.65);
      add(box(ew, 1.8, 0.08), plaque, 0, 5.8, ez, parts.seal);
      add(box(0.09, 1.25, 0.08), bronze, 0, 5.8, ez + 0.08, parts.seal);
      add(box(ew * 0.66, 0.09, 0.08), bronze, 0, 6.05, ez + 0.08, parts.seal);
      for (const sign of [-1, 1]) add(box(0.09, 0.48, 0.08), bronze, sign * ew * 0.30, 6.25, ez + 0.08, parts.seal);
      pick = 5;
      break;
    }
    default: add(box(1, 1, 1), iron, 0, 0.5, 0);
  }
  g.userData.parts = parts; g.userData.cat = 'prop'; g.userData.pick = pick; g.userData.inert = PROP_INERT.includes(d.k);
  return g;
}

/**
 * Règle l'apparence d'un objet selon son état : levier basculé, porte de cage ouverte, clé et râtelier vidé, filet relevé, lanterne éteinte, herse descendue ou montée.
 * @param {THREE.Group} g groupe de `makePropMesh`
 * @param {any} d objet du niveau
 * @param {'open'|'closed'} st état
 * @param {number} anim position d'une herse de 0 (ouverte, montée) à 1 (fermée, descendue)
 */
export function paintProp(g, d, st, anim) {
  const p = g.userData.parts, open = st === 'open';
  switch (d.k) {
    case 'parchemin': p.shell.visible = open; break;
    case 'cle': p.key.visible = !open; break;
    case 'levier': p.handle.rotation.z = open ? -0.8 : 0.8; break;
    case 'cage': p.door.rotation.y = open ? 1.9 : 0; break;
    case 'registre': p.book.rotation.x = open ? -0.1 : -0.35; break;
    case 'ratelier': p.keys.visible = !open; break;
    case 'filet': p.net.position.y = open ? 12 : 4.5; p.net.material.opacity = open ? 0.25 : 0.7; break;
    case 'herse': p.bars.scale.y = Math.max(0.001, anim); p.bars.visible = anim > 0; break;
    case 'lanterne': case 'lampe': p.bulb.material.emissiveIntensity = open ? 1 : 0.05; p.bulb.material.color.setHex(open ? (d.k === 'lampe' ? 0xfff3b0 : 0xe5b875) : 0x5a5a50); break;
    case 'caserne': p.seal.visible = !open; break;
    case 'treuil': p.drum.rotation.y = open ? 1.2 : 0; break;
    default:
  }
}
