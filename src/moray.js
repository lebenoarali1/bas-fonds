/**
 * V5 — Murène à maillage continu. Morphologie inspirée des murènes méditerranéennes :
 * museau comprimé, nuque relevée, robe marbrée, nageoire dorsale continue et mâchoire
 * articulée. Les centres des anneaux forment une seule peau ; aucun empilement de sphères.
 */
import * as THREE from 'three';
import { std } from './materials.js';

const clamp = (x, a=0, b=1) => Math.max(a, Math.min(b, x));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = (a,b,x) => { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); };
const color = (/** @type {number} */ x) => new THREE.Color(x);
const DORSAL=color(0x344c3a), FLANK=color(0x8e984d), BELLY=color(0xd1ad60), SPOT=color(0xe2c887), DARK=color(0x263629);
const temp = new THREE.Color();
const N=96, R=40;
// z, hauteur du centre, demi-largeur, hauteur du dos, profondeur ventrale
const profile = [
 [1.32,1.1,.018,.018,.018], [1.25,1.13,.15,.12,.068],
 [1.03,1.16,.22,.17,.075], [.74,1.15,.275,.26,.095],
 [.46,1.08,.31,.33,.13], [.18,.96,.315,.35,.30],
 [-.22,.77,.32,.36,.33], [-.72,.59,.34,.36,.33],
 [-1.25,.48,.35,.33,.28], [-1.85,.42,.33,.31,.25],
 [-2.5,.4,.29,.28,.22], [-3.1,.39,.23,.26,.20],
 [-3.7,.34,.18,.22,.16], [-4.3,.28,.12,.17,.12],
 [-4.9,.23,.06,.10,.08], [-5.2,.22,.009,.012,.01]
];
/** Interpolation hermitienne qui garde le fuselage lisse malgré les changements de section. */
function section(z) {
  let i=0; while(i<profile.length-2 && z<profile[i+1][0]) i++;
  const a=profile[i], b=profile[i+1], p=profile[Math.max(0,i-1)], q=profile[Math.min(profile.length-1,i+2)];
  const t=clamp((z-a[0])/(b[0]-a[0]));
  const t2=t*t,t3=t2*t;
  return [z,...[1,2,3,4].map(k=>{
    const d0=(b[k]-p[k])/(b[0]-p[0])*(b[0]-a[0]), d1=(q[k]-a[k])/(q[0]-a[0])*(b[0]-a[0]);
    return (2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*d0+(-2*t3+3*t2)*b[k]+(t3-t2)*d1;
  })];
}
/** Couleur pigmentaire déterministe : marbrures sans répétition régulière, ventre fondu dans le flanc. */
function pigment(z, a, fin=false) {
  const d=Math.sin(a), x=Math.cos(a);
  const low=smooth(-.02,-.72,d);
  temp.copy(DORSAL).lerp(FLANK,smooth(.85,-.15,d)).lerp(BELLY,low);
  const m=Math.sin(z*12.7+x*9.3+Math.sin(z*7.9+d*17)*1.8)
    +.66*Math.sin(z*24.1-d*22.4+Math.sin(x*36.2)*.9)
    +.47*Math.cos(z*45.4+x*19+d*21.3);
  const marks=smooth(.6,1.5,m)*(1-low*.85);
  temp.lerp(SPOT,marks*.52).lerp(DARK,smooth(-.6,-1.7,m)*.34);
  if(fin) temp.lerp(DARK,.2);
  return temp;
}
/** Surface indexée, sans couture du tore ; le groupe propriétaire libère les buffers au changement de niveau. */
function surface(rows, cols, vertex, material, closed=true) {
  const p=[], c=[], indices=[];
  for(let i=0;i<=rows;i++) for(let j=0;j<cols;j++){
    const v=vertex(i/rows,j/(closed?cols:cols-1),i,j);p.push(v[0],v[1],v[2]);
    const vc=/** @type {THREE.Color} */(v[3]);c.push(vc.r,vc.g,vc.b);
  }
  for(let i=0;i<rows;i++)for(let j=0;j<(closed?cols:cols-1);j++){
    const a=i*cols+j,b=i*cols+(j+1)%cols,d=(i+1)*cols+j,e=(i+1)*cols+(j+1)%cols;
    indices.push(a,d,b,b,d,e);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
  geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
  geo.userData.creatureOwned=true;
  const mesh=new THREE.Mesh(geo,material);return mesh;
}
function owned(g,m,geo,x,y,z,sx=1,sy=1,sz=1) {
  geo.userData.creatureOwned=true;const mesh=new THREE.Mesh(geo,m);
  mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);g.add(mesh);return mesh;
}
function bodyMat() {
  const m=std(0xffffff,{vertexColors:true,roughness:.48,flatShading:false});
  m.userData.forceSmooth=true;m.userData.vertexPigment=true;return m;
}
function detailMat(c,roughness=.45) {
  const m=std(c,{roughness,flatShading:false}); m.userData.forceSmooth=true;return m;
}
/** Déformation du même buffer, et non animation de morceaux rigides. */
function deformer(mesh) {
  const geo=mesh.geometry, pos=geo.attributes.position, rest=Float32Array.from(pos.array);
  // Bornes conservatrices : l'animation ne fait pas disparaître l'animal au bord de l'écran.
  geo.boundingSphere.radius += 1.8;
  return (t,mv)=>{
    for(let i=0;i<pos.count;i++){
      const n=i*3, z=rest[n+2], s=clamp((.14-z)/5.34);
      const amp=(.30+.55*mv)*s, phase=t*(1.9+2.7*mv)-s*8.6;
      const bend=amp*Math.sin(phase)+.36*Math.sin(s*5.7)*s;
      pos.setXYZ(i,rest[n]+bend,rest[n+1]+.065*s*Math.sin(phase*.8),z+.04*s*Math.cos(phase));
    }
    pos.needsUpdate=true;geo.computeVertexNormals();
  };
}

export function makeOrganicMoray() {
  const g=new THREE.Group(), flesh=bodyMat();
  const body=surface(N,R,(u,v)=>{
    const z=mix(1.32,-5.2,u), [,cy,rx,rt,rb]=section(z), a=v*Math.PI*2;
    const d=Math.sin(a), dx=Math.cos(a), bump=1+.016*Math.sin(z*50.3+a*8)*Math.cos(a*17-z*28);
    return [dx*rx*bump,cy+d*(d>=0?rt:rb)*bump,z,pigment(z,a)];
  },flesh);
  // Avec les anneaux parcourus du nez vers la queue et l'angle antihoraire, les faces sont orientées vers l'extérieur.
  body.name='Murène • peau continue';g.add(body);
  const finMat=bodyMat();finMat.side=THREE.DoubleSide;finMat.roughness=.62;
  const fin=surface(84,9,(u,v)=>{
    const z=mix(.18,-5.18,u), [,cy,,rt]=section(z);
    const crest=.22*Math.pow(Math.sin(Math.PI*u),.6)+.06*Math.sin(Math.PI*u);
    const vWave=.012*Math.sin(u*185)*v;
    return [.025*Math.sin(u*34)*v,cy+rt-.045+(crest+vWave)*v,z,pigment(z,1.5+v*.6,true)];
  },finMat,false);fin.name='Nageoire dorsale continue';g.add(fin);
  const anal=surface(54,5,(u,v)=>{
    const z=mix(-2.2,-5.18,u),[,cy,,,rb]=section(z);
    return [.014*Math.sin(u*27)*v,cy-rb+.025-.10*Math.sin(Math.PI*u)*v,z,pigment(z,-1.5,true)];
  },finMat,false);g.add(anal);
  // Mâchoire indépendante, raccordée à la commissure derrière l'œil : profil aplati en haut.
  const jaw=new THREE.Group();jaw.position.set(0,.91,.25);g.add(jaw);
  const jawProfile=[[1.24,.0,.01],[1.14,.11,.08],[.92,.17,.13],[.65,.21,.17],[.37,.225,.21],[.15,.12,.10]];
  const jawM=surface(36,32,(u,v)=>{
    const z=mix(1.24,.15,u),i=Math.min(jawProfile.length-2,Math.floor(u*(jawProfile.length-1))),t=(u*(jawProfile.length-1))-i;
    const a=v*Math.PI*2,d=Math.sin(a);
    const rx=mix(jawProfile[i][1],jawProfile[i+1][1],t), rh=mix(jawProfile[i][2],jawProfile[i+1][2],t);
    const upper=.077+.12*(z-.25);const y=upper+(d>0?d*.026:d*rh);
    return [rx*Math.cos(a),y,z-.25,pigment(z,a-.8)];
  },flesh);jawM.name='Mandibule articulée';jaw.add(jawM);
  const mouth=detailMat(0x291e1a,.68);mouth.userData.noTint=true;
  owned(jaw,mouth,new THREE.SphereGeometry(1,24,12),0,.122,.53,.152,.025,.39);
  const ivory=detailMat(0xcbbf96,.48);ivory.userData.noTint=true;
  const iris=detailMat(0xc9a556,.24), pupil=detailMat(0x091212,.18), eyeSocket=detailMat(0x344c39,.51);
  iris.userData.noTint=true;pupil.userData.noTint=true;
  for(const s of [-1,1]){
    // Petites dents recourbées, logées à l'intérieur des lèvres (pas de crocs de façade).
    for(let i=0;i<5;i++){
      const z=.57+i*.12,x=s*(.192-i*.013),h=.034+i*.004;
      const y=section(z)[1]-section(z)[4]*.66;
      const tooth=owned(g,ivory,new THREE.ConeGeometry(.012,h,8),x,y-.025,z);
      tooth.rotation.z=Math.PI+s*.15;tooth.rotation.x=.14;
    }
    const ex=s*.278,ey=1.338,ez=.56;
    const socket=owned(g,eyeSocket,new THREE.SphereGeometry(1,24,16),ex,ey,ez,.087,.084,.093);
    socket.rotation.z=s*.16;
    owned(g,iris,new THREE.SphereGeometry(1,24,16),ex+s*.043,ey+.004,ez+.012,.05,.058,.056);
    owned(g,pupil,new THREE.SphereGeometry(1,20,12),ex+s*.080,ey+.006,ez+.025,.020,.032,.029);
    // Narines tubulaires aplaties et pore sensoriel.
    owned(g,eyeSocket,new THREE.SphereGeometry(1,16,12),s*.119,1.245,1.17,.029,.026,.045);
    owned(g,mouth,new THREE.SphereGeometry(1,12,8),s*.125,1.266,1.185,.015,.008,.020);
    // Fente branchiale : fine incision oblique à la jonction tête/corps.
    const curve=new THREE.CatmullRomCurve3([
      new THREE.Vector3(s*.298,1.0,.035),new THREE.Vector3(s*.321,.90,-.025),new THREE.Vector3(s*.294,.76,.045)
    ]);
    owned(g,mouth,new THREE.TubeGeometry(curve,12,.007,6,false),0,0,0);
  }
  const deform=[body,fin,anal].map(deformer);g.scale.setScalar(1.05);
  const update=(t,mv=0)=>{
    for(const f of deform) f(t,mv);
    jaw.rotation.x=.012+.038*(.5+.5*Math.sin(t*1.35))+.012*mv;
  };
  update(0,0);
  return {g,update};
}
