/**
 * @file Contours lumineux des PNJ (touche H).
 *
 * Rôle : dessiner un trait de couleur autour des gardes (orange) et des PNJ neutres (cyan), y compris derrière le décor
 * où le trait devient plus sombre, pour les repérer d'un coup d'oeil.
 * Utilisé par : main.js (touche H, boucle de rendu).
 * Comment : deux OutlinePass de three.js (un par camp). Si la qualité active a déjà un compositeur (bloom, grain), les
 * passes y sont insérées juste avant la sortie ; sinon un compositeur léger est créé à la demande. Quand le contour est
 * coupé, release() retire les passes : aucun coût de rendu en dehors de la fonction.
 * Manipule : le renderer, la scène et la caméra de main.js, un EffectComposer et deux OutlinePass.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** Couleurs des traits : `visible` quand la créature est vue, `hidden` quand le décor la cache. */
export const OUTLINE_STYLE = {
  guard: { visible: 0xff9a55, hidden: 0xff3b30 },
  neutral: { visible: 0x8cecff, hidden: 0x2f9bc4 },
};

/**
 * @typedef {object} HighlightApi
 * @property {(guards: THREE.Object3D[], neutrals: THREE.Object3D[]) => void} setTargets objets à entourer ce tour-ci
 * @property {(o: RenderOpts) => void} render dessine la scène avec les contours
 * @property {() => void} release retire les passes de leur compositeur (contours coupés)
 * @property {(w: number, h: number, pr: number) => void} resize adapte le compositeur léger à la taille de l'écran
 */

/**
 * Options d'un rendu avec contours.
 * @typedef {object} RenderOpts
 * @property {EffectComposer|null} composer compositeur de la qualité active, ou null si elle n'en a pas
 * @property {any} [before] passe devant laquelle insérer les contours dans ce compositeur (la sortie OutputPass)
 * @property {number} dt temps écoulé depuis l'image précédente, en secondes
 * @property {number} w largeur de l'écran en pixels CSS
 * @property {number} h hauteur de l'écran en pixels CSS
 * @property {number} pr densité de pixels du rendu
 */

/**
 * Crée le système de contours.
 * @param {{ renderer: THREE.WebGLRenderer, scene: THREE.Scene, cam: THREE.Camera }} ctx rendu du jeu
 * @returns {HighlightApi}
 */
export function createHighlight(ctx) {
  const { renderer, scene, cam } = ctx;
  /**
   * @param {{ visible: number, hidden: number }} st couleurs du camp
   * @returns {OutlinePass}
   */
  const make = (st) => {
    const p = new OutlinePass(new THREE.Vector2(1, 1), scene, cam);
    p.edgeStrength = 5; p.edgeGlow = 0.15; p.edgeThickness = 2; p.pulsePeriod = 0;
    p.visibleEdgeColor.set(st.visible); p.hiddenEdgeColor.set(st.hidden);
    return p;
  };
  const guards = make(OUTLINE_STYLE.guard), neutrals = make(OUTLINE_STYLE.neutral);
  /** @type {EffectComposer|null} */ let owner = null;
  /** @type {EffectComposer|null} */ let light = null;
  /** @type {any} */ let lightOut = null;

  /** Retire les deux passes du compositeur qui les porte. */
  const detach = () => {
    if (!owner) return;
    owner.removePass(guards); owner.removePass(neutrals); owner = null;
  };
  /**
   * Accroche les passes au compositeur donné, devant la passe `before` si elle existe.
   * @param {EffectComposer} c compositeur cible
   * @param {any} before passe de sortie
   */
  const attach = (c, before) => {
    if (owner === c) return;
    detach();
    const i = before ? c.passes.indexOf(before) : -1;
    if (i >= 0) { c.insertPass(guards, i); c.insertPass(neutrals, i + 1); } else { c.addPass(guards); c.addPass(neutrals); }
    owner = c;
  };
  /**
   * Crée à la demande le compositeur léger : rendu de la scène, contours, sortie.
   * @param {number} w largeur CSS
   * @param {number} h hauteur CSS
   * @param {number} pr densité de pixels
   * @returns {EffectComposer}
   */
  const lightComposer = (w, h, pr) => {
    if (light) return light;
    const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 });
    light = new EffectComposer(renderer, rt); light.setPixelRatio(pr); light.setSize(w, h);
    light.addPass(new RenderPass(scene, cam));
    lightOut = new OutputPass(); light.addPass(lightOut);
    return light;
  };

  return {
    setTargets(g, n) { guards.selectedObjects = g; neutrals.selectedObjects = n; },
    render({ composer, before, dt, w, h, pr }) {
      if (composer) { attach(composer, before); composer.render(dt); return; }
      const c = lightComposer(w, h, pr); attach(c, lightOut); c.render(dt);
    },
    release() { detach(); },
    resize(w, h, pr) { if (light) { light.setPixelRatio(pr); light.setSize(w, h); } },
  };
}
