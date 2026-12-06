/**
 * @file Effets d'image partagés : grain, aberration chromatique légère et vignettage.
 *
 * Rôle : un seul shader d'ambiance cinéma, utilisé à la fois par le monde (main.js) et par l'atelier (viewer.js).
 * Utilisé par : main.js (compositeur du jeu), viewer.js (compositeur de l'atelier).
 * Comment : descripteur de passe au format ShaderPass de three.js ; `uTime` anime le grain, `uAmt` règle son intensité.
 * Manipule : une texture d'entrée `tDiffuse` et trois uniformes.
 */

/**
 * Shader du grain cinéma : décale légèrement les canaux rouge et bleu aux bords, assombrit les coins, ajoute du grain.
 */
export const GrainShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAmt: { value: 0.03 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: 'uniform sampler2D tDiffuse; uniform float uTime; uniform float uAmt; varying vec2 vUv;\nfloat h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }\nvoid main(){ vec2 d=vUv-0.5; float r2=dot(d,d); vec2 o=d*r2*0.012;\nvec3 c=vec3(texture2D(tDiffuse,vUv+o).r,texture2D(tDiffuse,vUv).g,texture2D(tDiffuse,vUv-o).b);\nfloat v=smoothstep(0.62,0.12,r2); c*=mix(0.78,1.0,v);\nc+=(h(vUv*vec2(1731.0,947.0)+fract(uTime))-0.5)*uAmt; gl_FragColor=vec4(c,1.0); }',
};
