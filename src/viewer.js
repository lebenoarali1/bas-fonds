/**
 * @file Atelier des personnages : visionneuse d'animation sur fond noir, façon écran de chargement de Fallout 4.
 *
 * Rôle : montrer un héros, un garde, un PNJ neutre ou la faune seul sur fond noir, en rotation lente ou à la main,
 * avec l'animation choisie, au niveau de qualité actif (géométrie, textures, ombres, bloom, grain, résolution).
 * Utilisé par : main.js (état 'atelier', boucle de rendu, souris), ui.js (écran de l'atelier, par les commandes que main.js lui fournit).
 * Comment : une scène three.js à part (fond noir, lumière principale chaude, contre-jour bleu, lumière d'appoint) rendue par le
 * même renderer que le jeu. La créature est construite avec buildCreature, centrée sur sa boîte englobante, et cadrée selon sa taille.
 * Le rendu passe par un compositeur (bloom, grain) dès que la qualité active comporte du post-traitement.
 * Pour l'attaque d'un garde, un héros est ajouté comme proie et placé par attack.js (il glisse vers la gueule, se débat, est avalé, puis reparaît).
 * Manipule : une créature de creatures.js (MAKERS), une proie, le catalogue species.js, un petit état d'orbite (cap, hauteur, distance).
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { clamp } from './math.js';
import { SPECIES } from './species.js';
import { MAKERS, buildCreature, dropCreature, styleCreature } from './creatures.js';
import { GrainShader } from './postfx.js';
import { ATTACK_PERIOD, SPIT_FROM, beurk, attackPose, placePrey, preyScale, stageDistance } from './attack.js';

/**
 * Contexte fourni par main.js.
 * @typedef {object} ViewerCtx
 * @property {THREE.WebGLRenderer} renderer rendu partagé avec le jeu
 * @property {() => void} refreshLod rappelle le niveau de détail des formes sur les créatures nouvellement construites
 * @property {() => void} [onBeurk] appelé quand le garde recrache sa proie (son de dégoût)
 * @property {(key: string) => {color?: string, size?: number}|null} [styleOf] couleur et taille personnalisées d'une espèce (réglages de l'atelier, brouillon compris)
 */

/**
 * Paramètres d'une image.
 * @typedef {object} ViewerFrame
 * @property {number} dt temps écoulé en secondes
 * @property {number} w largeur CSS de l'écran
 * @property {number} h hauteur CSS de l'écran
 * @property {number} pr densité de pixels du rendu
 * @property {{ post: number, bloom?: number, shadow: number }} q ligne du tableau de qualité active
 */

/**
 * @typedef {object} ViewerApi
 * @property {() => boolean} beurkVisible vrai tant que la bulle « Beurk ! » est affichée
 * @property {(key: string) => void} select affiche l'espèce `key`
 * @property {(id: string) => void} setAnim choisit l'animation par son identifiant
 * @property {(key: string) => void} setPrey choisit le héros que le garde dévore pendant l'attaque
 * @property {(on: boolean) => void} setSpin active ou coupe la rotation automatique
 * @property {(on: boolean) => void} setPaused fige l'animation sur une pose pour l'examiner
 * @property {() => void} restyle réapplique la couleur et la taille personnalisées à la créature affichée, sans la recadrer
 * @property {(p: number) => void} seek place l'attaque à la progression p de 0 à 1 (l'horloge de l'animation saute à ce point)
 * @property {() => void} close retire la créature et libère ses ressources
 * @property {(type: 'down'|'move'|'up', e: PointerEvent) => void} pointer glisser pour tourner
 * @property {(e: WheelEvent) => void} wheel molette pour zoomer
 * @property {(f: ViewerFrame) => void} render met à jour l'animation et dessine
 * @property {() => ViewerState} state état courant, pour l'interface
 * @property {() => { size: number, triangles: number }} measure taille mesurée de la créature et triangles de la dernière image
 */

/**
 * @typedef {object} ViewerState
 * @property {string} key espèce affichée
 * @property {string} anim animation en cours
 * @property {boolean} spin rotation automatique
 * @property {boolean} paused animation figée
 * @property {string} prey héros servant de proie à l'attaque
 * @property {number} attackP progression de l'attaque en cours de 0 à 1, 0 hors attaque
 */

/**
 * Crée l'atelier.
 * @param {ViewerCtx} ctx rendu et rappels de main.js
 * @returns {ViewerApi}
 */
export function createViewer(ctx) {
  const { renderer } = ctx;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x101b20);
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 400);
  const key = new THREE.DirectionalLight(0xffefd7, 3.2); key.castShadow = true;
  const rim = new THREE.DirectionalLight(0xa1d2dc, 1.6);
  const fill = new THREE.HemisphereLight(0xd4e8e1, 0x80766b, 1.55);
  const soft = new THREE.DirectionalLight(0xe1e8dc, 1.1);
  scene.add(key, key.target, rim, fill, soft);
  const pivot = new THREE.Group(); scene.add(pivot);
  // bulle « Beurk ! » qui jaillit quand le garde recrache sa proie
  const beurkSprite = (() => {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d');
    if (g) { g.font = '800 64px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#173a12'; g.strokeText('Beurk !', 128, 50); g.fillStyle = '#b6ef4a'; g.fillText('Beurk !', 128, 50); }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0 })); sp.renderOrder = 20; sp.visible = false; scene.add(sp); return sp;
  })();
  let lastAttackP = 0;

  /** @type {any} */ let cur = null;
  /** @type {any} */ let prey = null;
  /** @type {THREE.Box3} */ const box = new THREE.Box3();
  let curKey = 'murene', animId = 'swim', preyKey = 'crabe', spin = true, paused = false, clock = 0, radius = 5, size = 5, attackP = 0;
  const stage = new THREE.Vector3(), mouthW = new THREE.Vector3(), mouth0 = new THREE.Vector3();
  const orbit = { yaw: 0.6, pitch: 0.16, dist: 20, drag: false, x: 0, y: 0 };
  let curShadow = -1, triangles = 0, szKey = '';
  /** @type {EffectComposer|null} */ let composer = null;
  /** @type {UnrealBloomPass|null} */ let bloom = null;
  /** @type {ShaderPass|null} */ let grain = null;

  /**
   * Marque tous les maillages d'une créature pour projeter et recevoir des ombres (sauf les halos additifs).
   * @param {THREE.Object3D} g groupe de la créature
   */
  const castAll = (g) => g.traverse((o) => { const m = /** @type {THREE.Mesh} */ (o); if (m.isMesh) { m.castShadow = !(/** @type {any} */ (m.material).blending === THREE.AdditiveBlending); m.receiveShadow = true; } });

  /** Retire la créature affichée. */
  const clear = () => {
    if (prey) { pivot.remove(prey.g); dropCreature(prey); prey = null; }
    if (!cur) return;
    pivot.remove(cur.g); dropCreature(cur); cur = null;
  };

  /** Vrai si l'animation choisie est l'attaque et que l'espèce affichée a une gueule. */
  const isAttack = () => {
    const an = SPECIES[curKey].anims.find((a) => a.id === animId);
    return !!(an && an.attack && cur && cur.mouth);
  };

  /** Vue de profil, rotation coupée : c'est sous cet angle qu'on lit une attaque (le garde regarde à droite). */
  const profileView = () => { orbit.yaw = 1.25; orbit.pitch = 0.1; spin = false; };

  /** Construit, retire ou remplace la proie selon l'animation et le héros choisi. */
  const syncPrey = () => {
    if (prey) { pivot.remove(prey.g); dropCreature(prey); prey = null; }
    if (!isAttack()) return;
    prey = buildCreature(MAKERS[preyKey]); styleCreature(prey, SPECIES[preyKey].base, ctx.styleOf && ctx.styleOf(preyKey)); castAll(prey.g); pivot.add(prey.g); ctx.refreshLod();
  };

  /**
   * Cadre la caméra et les lumières sur la créature affichée, d'après sa boîte englobante.
   * Les animations sont préchauffées une fois pour que la boîte tienne compte des membres étendus.
   */
  const frameCreature = () => {
    cur.g.position.set(0, 0, 0); cur.g.updateMatrixWorld(true);
    cur.update(0.7, 1, false); cur.g.updateMatrixWorld(true);
    box.setFromObject(cur.g);
    const own = box.getSize(new THREE.Vector3());
    if (isAttack()) {
      // l'attaque s'étend vers l'avant : la boîte couvre l'élan, la gueule grande ouverte et la proie à son point de départ
      cur.mouth.getWorldPosition(mouth0);
      stage.copy(mouth0).z += stageDistance(SPECIES[curKey].size);
      cur.update(0.7, 0.5, false, attackPose(0.5)); cur.g.updateMatrixWorld(true); box.expandByObject(cur.g);
      cur.update(0.7, 1, false); cur.g.updateMatrixWorld(true);
      const pr = SPECIES[preyKey].size * preyScale(SPECIES[curKey].size, SPECIES[preyKey].size) * 0.6;
      box.expandByPoint(new THREE.Vector3(stage.x - pr, stage.y - pr, stage.z - pr)); box.expandByPoint(new THREE.Vector3(stage.x + pr, stage.y + pr, stage.z + pr));
    }
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    size = Math.max(own.x, own.y, own.z); radius = box.getBoundingSphere(new THREE.Sphere()).radius;
    cur.g.position.sub(c); stage.sub(c);
    orbit.dist = radius / Math.sin(THREE.MathUtils.degToRad(cam.fov / 2)) * 1.08;
    key.position.set(radius * 1.6, radius * 2.0, radius * 1.8); key.target.position.set(0, 0, 0);
    rim.position.set(-radius * 1.8, radius * 0.7, -radius * 2.0);
    soft.position.set(-radius * 1.4, radius * .9, radius * 1.1);
    const sc = key.shadow.camera; sc.left = -radius * 1.3; sc.right = radius * 1.3; sc.top = radius * 1.3; sc.bottom = -radius * 1.3; sc.near = 0.5; sc.far = radius * 8; sc.updateProjectionMatrix();
    key.shadow.bias = -0.0005; key.shadow.normalBias = radius * 0.004;
    cam.near = Math.max(0.1, orbit.dist - radius * 2); cam.far = orbit.dist + radius * 4; cam.updateProjectionMatrix();
  };

  /**
   * Construit l'espèce demandée à la place de la précédente.
   * @param {string} k clé d'espèce
   */
  const build = (k) => {
    clear();
    const make = MAKERS[k]; if (!make) return;
    curKey = k; clock = 0;
    cur = buildCreature(make); styleCreature(cur, SPECIES[k].base, ctx.styleOf && ctx.styleOf(k)); castAll(cur.g); pivot.add(cur.g);
    const sp = SPECIES[k]; if (!sp.anims.some((a) => a.id === animId)) animId = sp.anims[0].id;
    ctx.refreshLod(); syncPrey(); frameCreature(); if (isAttack()) profileView();
  };

  /** Crée le compositeur à la demande (bloom, grain). */
  const ensureComposer = (/** @type {number} */ w, /** @type {number} */ h, /** @type {number} */ pr) => {
    if (composer) return composer;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt); composer.setPixelRatio(pr); composer.setSize(w, h);
    composer.addPass(new RenderPass(scene, cam));
    bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.4, 0.6, 1.45); composer.addPass(bloom);
    composer.addPass(new OutputPass());
    grain = new ShaderPass(GrainShader); composer.addPass(grain);
    return composer;
  };

  return {
    select(k) { build(k); },
    setAnim(id) {
      const was = isAttack(); animId = id;
      if (cur && was !== isAttack()) { syncPrey(); frameCreature(); if (isAttack()) profileView(); }
    },
    setPrey(k) { if (!MAKERS[k] || k === preyKey) return; preyKey = k; if (isAttack()) { syncPrey(); frameCreature(); } },
    setSpin(on) { spin = on; },
    setPaused(on) { paused = on; },
    restyle() {
      if (!cur) return;
      styleCreature(cur, SPECIES[curKey].base, ctx.styleOf && ctx.styleOf(curKey));
      cur.update(0.7, 1, false); cur.g.updateMatrixWorld(true); const v = new THREE.Box3().setFromObject(cur.g).getSize(new THREE.Vector3()); size = Math.max(v.x, v.y, v.z);
    },
    seek(p) { clock = (Math.floor(clock / ATTACK_PERIOD) + clamp(p, 0, 0.9999)) * ATTACK_PERIOD; },
    close() { clear(); },
    pointer(type, e) {
      if (type === 'down') { orbit.drag = true; orbit.x = e.clientX; orbit.y = e.clientY; return; }
      if (type === 'up') { orbit.drag = false; return; }
      if (!orbit.drag) return;
      orbit.yaw -= (e.clientX - orbit.x) * 0.008; orbit.pitch = clamp(orbit.pitch + (e.clientY - orbit.y) * 0.005, -0.6, 1.1);
      orbit.x = e.clientX; orbit.y = e.clientY;
    },
    wheel(e) { orbit.dist = clamp(orbit.dist * (1 + Math.sign(e.deltaY) * 0.08), radius * 1.6, radius * 9); },
    render({ dt, w, h, pr, q }) {
      if (!cur) return;
      if (!paused) clock += dt;
      const an = SPECIES[curKey].anims.find((a) => a.id === animId) || SPECIES[curKey].anims[0];
      if (spin && !orbit.drag) orbit.yaw += dt * 0.45;
      attackP = 0;
      if (an.attack && cur.mouth) {
        attackP = (clock % ATTACK_PERIOD) / ATTACK_PERIOD;
        cur.update(clock, an.mv, an.flag, attackPose(attackP));
        if (prey) {
          cur.g.updateMatrixWorld(true); cur.mouth.getWorldPosition(mouthW);
          prey.update(clock, 1, false);
          placePrey(prey.g, stage, mouthW, attackP, clock, Math.PI, preyScale(SPECIES[curKey].size, SPECIES[preyKey].size));
        }
        if (!paused && lastAttackP < SPIT_FROM && attackP >= SPIT_FROM && ctx.onBeurk) ctx.onBeurk();
        lastAttackP = attackP;
        cur.g.updateMatrixWorld(true); cur.mouth.getWorldPosition(mouthW);
        const bk = beurk(attackP), sz = SPECIES[curKey].size; beurkSprite.visible = bk > 0.02; beurkSprite.material.opacity = bk;
        beurkSprite.position.set(mouthW.x, mouthW.y + sz * 0.3, mouthW.z); const w = sz * 0.55 * (0.75 + 0.25 * bk); beurkSprite.scale.set(w, w * 96 / 256, 1);
      } else { cur.update(clock, an.mv, an.flag); beurkSprite.visible = false; lastAttackP = 0; }
      const cp = Math.cos(orbit.pitch), sp = Math.sin(orbit.pitch);
      cam.position.set(Math.sin(orbit.yaw) * cp * orbit.dist, sp * orbit.dist, Math.cos(orbit.yaw) * cp * orbit.dist); cam.lookAt(0, 0, 0);
      cam.aspect = w / h; if (w > 900) cam.setViewOffset(w, h, -w * 0.15, 0, w, h); else cam.clearViewOffset(); cam.updateProjectionMatrix();
      if (q.shadow !== curShadow) {
        curShadow = q.shadow; key.castShadow = q.shadow > 0;
        if (q.shadow > 0) { key.shadow.mapSize.set(Math.min(q.shadow, 2048), Math.min(q.shadow, 2048)); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } }
      }
      renderer.shadowMap.needsUpdate = q.shadow > 0;
      renderer.info.reset();
      if (q.post) {
        const c = ensureComposer(w, h, pr), sk = w + 'x' + h + '@' + pr; if (sk !== szKey) { szKey = sk; c.setPixelRatio(pr); c.setSize(w, h); }
        if (bloom) { bloom.enabled = true; bloom.strength = q.bloom || 0.3; }
        if (grain) { grain.enabled = q.post > 1; grain.uniforms.uTime.value = clock; }
        c.render(dt);
      } else renderer.render(scene, cam);
      triangles = renderer.info.render.triangles;
    },
    beurkVisible() { return beurkSprite.visible; },
    state() { return { key: curKey, anim: animId, spin, paused, prey: preyKey, attackP }; },
    measure() { return { size, triangles }; },
  };
}
