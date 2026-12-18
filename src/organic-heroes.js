/**
 * Bas Fonds V5 – sculptures procédurales des trois autres héros.
 * Les surfaces sont indexées, pigmentées et possédées par l'instance. Les bras des
 * céphalopodes sont des tubes à section variable déformés, non des chapelets de cônes.
 * Le crabe est une carapace sculptée, des membres articulés et des pinces à deux doigts.
 * Repère commun : tête +z ; y vers le haut. Les dimensions du catalogue V3 sont conservées.
 */
import * as THREE from 'three';
import { skin, std } from './materials.js';

const TAU=Math.PI*2;
const clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v));
const mix=(a,b,t)=>a+(b-a)*t;
const ease=(a,b,v)=>{const u=clamp((v-a)/(b-a));return u*u*(3-2*u);};
const C=n=>new THREE.Color(n);
const UP=new THREE.Vector3(0,1,0), FORWARD=new THREE.Vector3(0,0,1);
const tmp=new THREE.Color();
/** @param {boolean} reverse règle la normale extérieure selon le sens du paramétrage. */
function grid(rows,cols,fn,mat,closed=true,reverse=false) {
  const pos=[],col=[],idx=[];
  for(let i=0;i<=rows;i++)for(let j=0;j<cols;j++){
    const [x,y,z,c]=fn(i/rows,j/(closed?cols:cols-1),i,j);
    pos.push(x,y,z);col.push(c.r,c.g,c.b);
  }
  for(let i=0;i<rows;i++)for(let j=0;j<(closed?cols:cols-1);j++){
    const a=i*cols+j,b=i*cols+(j+1)%cols,c=(i+1)*cols+j,d=(i+1)*cols+(j+1)%cols;
    if(reverse)idx.push(a,b,c,b,d,c);else idx.push(a,c,b,b,c,d);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(col,3));geo.setIndex(idx);geo.computeVertexNormals();
  geo.userData.creatureOwned=true;
  const mesh=new THREE.Mesh(geo,mat);return mesh;
}
function owned(parent,geo,mat,x=0,y=0,z=0,sx=1,sy=1,sz=1){
  geo.userData.creatureOwned=true;const m=new THREE.Mesh(geo,mat);
  m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);return m;
}
function pigmentMat(key='pore',scale=5,roughness=.55,doubleSide=false){
  // Relief discret : les pores ne doivent pas scintiller ni masquer les pigments.
  const m=skin(0xffffff,key,scale*.55,.24,.0015,{vertexColors:true,flatShading:false,roughness,side:doubleSide?THREE.DoubleSide:THREE.FrontSide});
  m.forceSinglePass=true;
  m.userData.forceSmooth=true;m.userData.vertexPigment=true;return m;
}
function detail(c,roughness=.36){
  const m=std(c,{flatShading:false,roughness});m.userData.forceSmooth=true; m.userData.noTint=true;return m;
}
/** Interpolation hermitienne sur une série de profils, z décroissant. */
function profileAt(profile,z){
  let i=0;while(i<profile.length-2&&z<profile[i+1][0])i++;
  const a=profile[i],b=profile[i+1],p=profile[Math.max(0,i-1)],q=profile[Math.min(profile.length-1,i+2)];
  const t=clamp((z-a[0])/(b[0]-a[0])),t2=t*t,t3=t2*t;
  return a.slice(1).map((_,j)=>{const k=j+1,d0=(b[k]-p[k])/(b[0]-p[0])*(b[0]-a[0]),d1=(q[k]-a[k])/(q[0]-a[0])*(b[0]-a[0]);
    return (2*t3-3*t2+1)*a[k]+(t3-2*t2+t)*d0+(-2*t3+3*t2)*b[k]+(t3-t2)*d1;
  });
}
function loft(parent,profile,paint,mat,rows=44,cols=32){
  const m=grid(rows,cols,(u,v)=>{
    const z=mix(profile[0][0],profile.at(-1)[0],u),[cy,rx,rt,rb]=profileAt(profile,z),a=v*TAU,d=Math.sin(a);
    const asym=1+.009*Math.sin(a*7+u*19)+.008*Math.cos(a*13-u*22);
    return [Math.cos(a)*rx*asym,cy+d*(d>=0?rt:rb)*asym,z,paint(z,a)];
  },mat);parent.add(m);return m;
}
const crabUpper=C(0x8e2918),crabOrange=C(0xc85924),crabEdge=C(0x52462c),crabCream=C(0xbe8a51),crabDark=C(0x3c2924),crabTip=C(0x472e26);
function crabPigment(u,a,inner=false){
  const m=Math.sin(a*19+u*42+Math.sin(a*7)*2)+.55*Math.cos(u*71-a*13);
  tmp.copy(crabUpper).lerp(crabOrange,.4+.18*Math.sin(a*3+u*5)).lerp(crabDark,ease(.65,1.4,m)*.27);
  if(inner)tmp.lerp(crabCream,.12+.20*ease(-.4,.7,Math.sin(a)));
  return tmp;
}
/**
 * Tube à section elliptique le long d'une courbe ; des profils conçus pour les
 * segments et doigts des pinces, avec décroissance souple et non conique.
 */
function sweep(parent,points,widths,heights,mat,paint,rows=20,cols=12){
  const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),n=widths.length-1;
  const side=new THREE.Vector3(),up=new THREE.Vector3(),normal=new THREE.Vector3();
  const mesh=grid(rows,cols,(u,v)=>{
    const p=curve.getPoint(u),t=curve.getTangent(u);
    normal.copy(t);side.crossVectors(Math.abs(t.y)>.96?FORWARD:UP,normal).normalize();up.crossVectors(normal,side).normalize();
    const k=Math.min(n-1,Math.floor(u*n)),b=u*n-k,a=TAU*v,w=mix(widths[k],widths[k+1],b),h=mix(heights[k],heights[k+1],b);
    p.addScaledVector(side,Math.cos(a)*w).addScaledVector(up,Math.sin(a)*h);
    return [p.x,p.y,p.z,paint(u,a)];
  },mat,true,true);
  // Fermer chaque segment : aucune ouverture sombre au niveau d'une articulation.
  const indices=Array.from(mesh.geometry.index.array),last=rows*cols;
  for(let j=1;j<cols-1;j++){indices.push(0,j+1,j,last,last+j,last+j+1);}
  mesh.geometry.setIndex(indices);mesh.geometry.computeVertexNormals();
  parent.add(mesh);return mesh;
}
function joint(parent,x,y,z,rx,ry,rz,mat,col){
  const geo=new THREE.SphereGeometry(1,12,8),p=geo.attributes.position,arr=[];
  for(let i=0;i<p.count;i++){
    const k=.74+.26*(p.getY(i)+1)/2;
    arr.push(col.r*k,col.g*k,col.b*k);
  }
  geo.setAttribute('color',new THREE.Float32BufferAttribute(arr,3));
  return owned(parent,geo,mat,x,y,z,rx,ry,rz);
}
function eye(parent,x,y,z,side,r,matSocket,w=false){
  const b=owned(parent,new THREE.SphereGeometry(1,24,16),matSocket,x,y,z,r*1.10,r*1.08,r*1.22);
  b.rotation.y=side*.16;
  const eyeM=detail(0x2a211e,.19),irisM=detail(w?0xcdab69:0xa78a4c,.26),pupilM=detail(0x071215,.13);
  const lens=owned(parent,new THREE.SphereGeometry(1,24,16),eyeM,x+side*r*.35,y,z+r*.18,r*.82,r*.87,r*.91);
  lens.rotation.y=side*.22;
  const iris=owned(parent,new THREE.SphereGeometry(1,24,16),irisM,x+side*r*.89,y+.012,z+r*.27,r*.23,r*.68,r*.70);
  iris.rotation.y=side*.23;
  if(w){
    // Pupille en W : courbe noire visible de trois quarts, caractéristique de la seiche.
    const dx=side*r*.985,pts=[[-.50,.14],[-.27,-.20],[-.03,.12],[.20,-.16],[.48,.13]].map(([zz,yy])=>new THREE.Vector3(x+dx+.02*side,y+yy*r,z+r*.29+zz*r));
    owned(parent,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),20,r*.09,8,false),pupilM);
  }else{
    const pupil=owned(parent,new THREE.SphereGeometry(1,24,16),pupilM,x+side*r*1.07,y+.01,z+r*.29,r*.13,r*.49,r*.48);
    pupil.rotation.y=side*.24;
  }
}
export function makeOrganicCrab(){
  const g=new THREE.Group(),body=new THREE.Group();g.add(body);
  const shell=pigmentMat('pore',8,.55),limb=pigmentMat('pore',9,.61),darkM=detail(0x4b2e20,.62);
  // Profil de la carapace : bouclier large et aplati, lobes à l'avant,
  // bord dentelé intégré, sillons épigastriques et recul du bord postérieur.
  const profile=[[.01,.85],[.28,.86],[.58,.83],[.81,.76],[.97,.65],[1,.49],[.89,.37],[.68,.28],[.01,.27]];
  const car=grid(40,64,(u,v)=>{
    const q=u*(profile.length-1),i=Math.min(profile.length-2,Math.floor(q)),t=q-i;
    const r=mix(profile[i][0],profile[i+1][0],t),y=mix(profile[i][1],profile[i+1][1],t),a=v*TAU,sn=Math.sin(a),cs=Math.cos(a);
    const front=.90+.11*sn,edge=ease(.73,.98,r),teeth=(.027*Math.cos(a*23)+.018*Math.cos(a*11))*edge;
    const fissure=.050*Math.exp(-(((Math.abs(cs*r)-.44)/.07)**2))*ease(.16,.56,sn*r)*ease(.9,.6,r);
    const x=cs*r*(.91*front+teeth),z=sn*r*(.69+.06*sn)+.04,y2=y-fissure+.017*Math.cos(a*5)*r*(1-edge);
    const col=crabPigment(u,a).lerp(crabEdge,ease(.89,.99,r)*.55).lerp(crabCream,ease(.67,.91,u)*.37).lerp(crabDark,Math.min(.6,fissure*8));
    return [x,y2,z,col];
  },shell,true,true);car.name='Carapace sculptée';body.add(car);
  // Yeux courts, insérés sous le rebord antérieur (pas de tiges démesurées).
  for(const s of [-1,1]){
    const x=s*.35;
    sweep(body,[[x,.64,.53],[x,.73,.68],[x+s*.065,.80,.79]], [.070,.078,.050],[.068,.064,.043],limb,crabPigment,12,10);
    owned(body,new THREE.SphereGeometry(1,20,12),darkM,x+s*.065,.80,.79,.071,.068,.071);
    owned(body,new THREE.SphereGeometry(1,20,12),detail(0x171719,.15),x+s*.065,.812,.837,.056,.055,.039);
    // Antennules courtes, distinctes des gros pédoncules.
    sweep(body,[[s*.12,.58,.64],[s*.14,.55,.82],[s*.22,.60,.92]], [.028,.018,.004],[.025,.016,.004],limb,crabPigment,10,8);
  }
  const legs=[],claws=[];
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const pivot=new THREE.Group();pivot.name="Patte "+(s<0?"gauche ":"droite ")+(i+1);pivot.position.set(s*.73,.43,.38-i*.29);g.add(pivot);
      const dx=s*(.38+.04*(i!==3?1:0)),dz=.18-i*.12;
      sweep(pivot,[[0,0,0],[s*.2,.12,dz*.32],[dx,.16,dz]],
        [.105,.106,.066],[.092,.086,.055],limb,crabPigment,16,12);
      const knee=new THREE.Group();knee.position.set(dx,.16,dz);pivot.add(knee);
      joint(knee,0,0,0,.067,.062,.066,shell,crabDark);
      sweep(knee,[[0,0,0],[s*.20,-.19,dz*.6],[s*.35,-.48,dz*.85],[s*.40,-.56,dz*.9]],
        [.068,.071,.047,.009],[.065,.055,.03,.008],limb,(u,a)=>crabPigment(u,a,true).lerp(crabTip,ease(.6,1,u)*.8),18,10);
      legs.push({pivot,knee,s,i});
    }
    const arm=new THREE.Group();arm.position.set(s*.62,.52,.46);g.add(arm);
    sweep(arm,[[0,0,0],[s*.25,.03,.27],[s*.34,.02,.47]], [.12,.135,.085],[.085,.102,.077],limb,crabPigment,16,12);
    const wrist=new THREE.Group();wrist.position.set(s*.34,.02,.47);arm.add(wrist);
    joint(wrist,0,0,0,.105,.115,.118,shell,crabOrange);
    // Pomme de la pince bombée avec doigt fixe et dactyle mobile, crochus et en contact à leur fermeture.
    sweep(wrist,[[0,0,0],[s*.075,.03,.20],[s*.07,.04,.37],[s*.045,.015,.47]], [.10,.235,.20,.108],[.09,.135,.12,.08],shell,(u,a)=>crabPigment(u,a).lerp(crabCream, .17*ease(.1,.8,-Math.sin(a))),24,20);
    const fixed=new THREE.Group();fixed.position.set(s*.16,.01,.34);wrist.add(fixed);
    const fingerPaint=(u,a)=>crabPigment(u,a).lerp(crabTip,ease(.45,.98,u)*.90);
    sweep(fixed,[[0,0,0],[s*.10,.01,.15],[s*.071,.015,.30],[-s*.044,.014,.40],[-s*.11,.015,.39]], [.115,.115,.080,.045,.009],[.075,.066,.049,.028,.007],shell,fingerPaint,22,12);
    const moving=new THREE.Group();moving.name="Doigt mobile";moving.position.set(-s*.10,.045,.27);wrist.add(moving);
    sweep(moving,[[0,0,0],[-s*.055,0,.19],[-s*.010,-.005,.34],[s*.09,-.01,.44],[s*.14,-.01,.44]], [.095,.10,.060,.038,.007],[.069,.061,.041,.025,.006],shell,fingerPaint,22,12);
    // Petits reliefs des faces de préhension.
    for(let j=0;j<3;j++){
      const z=.11+j*.078;
      joint(fixed,-s*.058,.002,z,.038,.033,.039,shell,crabOrange);
      joint(moving,s*.024,.006,z,.033,.029,.035,shell,crabOrange);
    }
    claws.push({arm,wrist,moving,s});
  }
  const update=(t,mv=0)=>{
    body.position.y=.018*Math.sin(t*7)*mv;
    for(const {pivot,knee,s,i} of legs){
      const p=t*8.6+i*Math.PI+(s>0?0:Math.PI);
      pivot.rotation.y=s*.20*Math.sin(p)*mv;
      pivot.rotation.z=s*.07*Math.max(0,Math.sin(p))*mv;
      knee.rotation.z=s*.12*Math.max(0,Math.sin(p+.55))*mv;
    }
    for(const {arm,wrist,moving,s} of claws){
      arm.rotation.y=s*(.07+.075*Math.sin(t*2.2+s));
      wrist.rotation.z=s*.06*Math.sin(t*2+s);
      moving.rotation.y=-s*(.21+.19*(.5+.5*Math.sin(t*2.6+s)));
    }
  };g.scale.setScalar(.96);update(0,0);return {g,update};
}

const cutLight=C(0xdab88a),cutDark=C(0x684232),cutFaint=C(0x9f775e),cutFin=C(0xc5a790);
const squidLight=C(0xad85ac),squidDark=C(0x583f65),squidFin=C(0x9677a5),squidMantle=C(0x76618a);
function cephPaint(cuttle,z,a,fin=false){
  const dorsal=ease(-.8,.7,Math.sin(a));
  if(cuttle){
    const stripe=ease(.18,.70,.5+.5*Math.sin(z*16+2*Math.cos(a*2)+.7*Math.sin(a*5+z*2)));
    tmp.copy(cutLight).lerp(cutDark,stripe*(.42+.45*dorsal)).lerp(cutFaint,.12);
    if(fin)tmp.lerp(cutFin,.60);
  }else{
    const m=Math.sin(z*17+a*9+Math.sin(z*7+a*3))+.65*Math.sin(a*23-z*30);
    tmp.copy(squidLight).lerp(squidMantle,.45+.25*dorsal).lerp(squidDark,ease(.15,1.1,m)*.55+.18*dorsal);
    if(fin)tmp.lerp(squidFin,.38);
  }
  return tmp;
}
/** Bras musculeux, centre et repère de section calculés pour un paramètre u. */
function armCenter(a,len,root,u,t,mv,cuttle,out){
  const ph=t*(2.5+mv*1.7)+a*2.1-u*5.2;
  const k=u*u,spread=Math.sin(a),vert=Math.cos(a);
  const reach=len*(u-.075*Math.pow(u,4)),fanning=(cuttle?.19:.36)*Math.sin(Math.PI*u*.8);
  // La pointe varie en courbure, la racine reste solidaire de la tête.
  const curl=.19*k*Math.sin(ph*.85)+(.07+.12*mv)*k*Math.cos(ph*1.2);
  return out.set(root.x+spread*(fanning+.12*u)+Math.sin(ph)*(.06+.16*mv)*k+curl*spread,
    root.y+vert*.13*u-(cuttle?.18:.34)*Math.sin(u*Math.PI*.72)+k*(.10+.11*mv)*Math.cos(ph)+.08*k,
    root.z+reach+.055*k*Math.cos(ph));
}
const AROWS=24, ACOLS=10;
function cephArms(parent,mat,cuttle){
  const arms=[],suckers=[];
  const rootZ=cuttle?.73:.97,rootY=cuttle?.68:1.04;
  // Ventouses creuses à deux rangées, instanciées et alignées sur la même courbe que la peau.
  const geo=new THREE.TorusGeometry(1,.24,5,8);geo.userData.creatureOwned=true;
  const p=geo.attributes.position,cols=[];const sc=cuttle?C(0xe2c4a2):C(0xc4a2bf);
  for(let i=0;i<p.count;i++)cols.push(sc.r,sc.g,sc.b);
  geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));
  for(let i=0;i<10;i++){
    const feeding=i>=8,a=feeding?(i===8?-.35:.35):i*TAU/8+.15;
    const root=new THREE.Vector3(Math.sin(a)*(cuttle?.21:.27),rootY+Math.cos(a)*(cuttle?.145:.23),rootZ);
    const len=cuttle?(feeding?1.42:1.14+(i%3)*.06):(feeding?3.22:2.08+(i%3)*.13);
    const radius=u=>{
      const base=(cuttle?.10:.135)*(feeding?.69:1);
      const taper=base*(1-u)**.69+.005;
      return taper+(feeding?.060:0)*Math.exp(-(((u-.83)/.11)**2));
    };
    const m=grid(AROWS,ACOLS,(u,v)=>[root.x,root.y,root.z,cephPaint(cuttle,rootZ+u*len,v*TAU)],mat,true,true);
    m.name=(feeding?'Tentacule préhensile':'Bras')+' '+(i+1);m.frustumCulled=false;parent.add(m);
    const slots=[];
    const count=feeding?4:6;
    for(let j=0;j<count;j++)for(const r of [-1,1]){
      const u=feeding?.70+j*.066:.16+j*.106;
      slots.push({index:suckers.length,u,r});suckers.push(1);
    }
    arms.push({a,root,len,radius,m,slots});
  }
  const cups=new THREE.InstancedMesh(geo,mat,suckers.length);cups.name='Ventouses articulées';cups.frustumCulled=false;parent.add(cups);
  cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const p0=new THREE.Vector3(),p1=new THREE.Vector3(),p2=new THREE.Vector3(),dir=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(),radial=new THREE.Vector3(),point=new THREE.Vector3(),rot=new THREE.Quaternion(),scale=new THREE.Vector3(),matrix=new THREE.Matrix4();
  const update=(t,mv)=>{
    for(const arm of arms){
      const {a,root,len,radius,m,slots}=arm,position=m.geometry.attributes.position;
      const frame=u=>{
        armCenter(a,len,root,u,t,mv,cuttle,p0);
        armCenter(a,len,root,Math.max(0,u-.006),t,mv,cuttle,p1);
        armCenter(a,len,root,Math.min(1,u+.006),t,mv,cuttle,p2);
        dir.subVectors(p2,p1).normalize();right.crossVectors(UP,dir).normalize();up.crossVectors(dir,right).normalize();
      };
      for(let j=0;j<=AROWS;j++){
        const u=j/AROWS,r=radius(u);frame(u);
        for(let k=0;k<ACOLS;k++){
          const v=k/ACOLS*TAU;
          point.copy(p0).addScaledVector(right,Math.cos(v)*r).addScaledVector(up,Math.sin(v)*r);
          position.setXYZ(j*ACOLS+k,point.x,point.y,point.z);
        }
      }
      position.needsUpdate=true;m.geometry.computeVertexNormals();m.geometry.computeBoundingBox();
      for(const {index,u,r} of slots){
        frame(u);const rr=radius(u);
        radial.copy(up).multiplyScalar(-.91).addScaledVector(right,.416*r).normalize();
        point.copy(p0).addScaledVector(radial,rr*.94);
        rot.setFromUnitVectors(FORWARD,radial);
        scale.setScalar(rr*.46);
        matrix.compose(point,rot,scale);cups.setMatrixAt(index,matrix);
      }
    }
    cups.instanceMatrix.needsUpdate=true;cups.computeBoundingBox();
  };
  return update;
}
function mantleFin(parent,mat,profile,cuttle,s){
  const z0=cuttle?.34:-.97,z1=cuttle?-1.35:-3.29;
  const rows=cuttle?42:36,cols=9;
  const span=u=>cuttle?.23*Math.pow(Math.sin(Math.PI*u),.65):.74*Math.pow(Math.sin(Math.PI*u),.7)*(.68+.65*u);
  const mesh=grid(rows,cols,(u,v)=>{
    const z=mix(z0,z1,u),[cy,rx]=profileAt(profile,z);
    return [s*(rx*.92+span(u)*v),cy-.025+v*.025*Math.sin(u*19),z,cephPaint(cuttle,z,s>0?.05:Math.PI,true)];
  },mat,false,s>0);mesh.name=cuttle?'Jupe natatoire continue':'Aile du manteau';parent.add(mesh);
  const pos=mesh.geometry.attributes.position,rest=Float32Array.from(pos.array);
  return (t,mv)=>{
    for(let j=0;j<=rows;j++)for(let k=0;k<cols;k++){
      const i=j*cols+k,n=i*3,u=j/rows,v=k/(cols-1),wave=Math.sin(t*(4.4+mv*1.3)-u*(cuttle?TAU*1.7:Math.PI))*v*span(u)*(.25+.32*mv);
      pos.setXYZ(i,rest[n],rest[n+1]+wave,rest[n+2]);
    }
    pos.needsUpdate=true;mesh.geometry.computeVertexNormals();mesh.geometry.computeBoundingBox();
  };
}
function cephalopod(cuttle){
  const g=new THREE.Group(),mantleG=new THREE.Group();
  g.add(mantleG);
  const sk=pigmentMat('pore',cuttle?7:5,.45);
  const finMat=pigmentMat('pore',cuttle?7:5,.51,true);
  const paint=(z,a)=>cephPaint(cuttle,z,a);
  // Dessins incompatibles entre espèces : seiche ovale et aplatie, calamar à l'arrière pointu et relevé.
  const profile=cuttle?[
    [.49,.75,.035,.025,.025],[.40,.74,.34,.23,.17],[.12,.73,.54,.36,.25],[-.28,.73,.64,.40,.29],
    [-.72,.71,.61,.36,.28],[-1.10,.66,.48,.27,.21],[-1.37,.62,.27,.16,.13],[-1.49,.61,.01,.01,.01]
  ]:[
    [.25,1.05,.03,.02,.02],[.13,1.10,.43,.40,.31],[-.28,1.10,.58,.51,.41],[-.83,1.22,.64,.53,.42],
    [-1.46,1.35,.59,.48,.39],[-2.08,1.59,.48,.37,.31],[-2.62,1.83,.34,.27,.24],[-3.13,2.0,.16,.15,.13],[-3.50,2.11,.009,.009,.009]
  ];
  const mantle=loft(mantleG,profile,paint,sk,cuttle?52:58,36);mantle.name=cuttle?'Manteau ovale chromatique':'Manteau fuselé';
  const fins=[-1,1].map(s=>mantleFin(mantleG,finMat,profile,cuttle,s));
  const headProfile=cuttle?[[.87,.67,.015,.015,.015],[.79,.67,.25,.19,.16],[.58,.69,.36,.26,.23],[.36,.71,.36,.25,.23],[.18,.73,.14,.12,.10],[.10,.73,.01,.01,.01]]
    :[[1.10,1.05,.015,.015,.015],[.96,1.04,.26,.24,.21],[.72,1.02,.42,.33,.31],[.43,1.02,.43,.34,.27],[.18,1.06,.22,.21,.18],[.08,1.08,.01,.01,.01]];
  const head=loft(g,headProfile,paint,sk,28,30);head.name='Tête organique';
  // Yeux à forte lecture latérale, pas de globes blancs.
  const socketMat=detail(cuttle?0x76513a:0x73516d,.54);
  for(const s of [-1,1])eye(g,s*(cuttle?.32:.39),cuttle?.80:1.17,cuttle?.61:.75,s,cuttle?.103:.15,socketMat,cuttle);
  const siphonPaint=(u,a)=>cephPaint(cuttle,.5+u*.36,a);
  sweep(g,[[0,cuttle?.48:.73,.40],[0,cuttle?.45:.76,.62],[0,cuttle?.43:.75,.77]],
    [.13,.105,.067],[.10,.087,.06],sk,siphonPaint,14,14);
  const arms=cephArms(g,sk,cuttle);
  const camoOff=sk.color.clone(),camouflage=C(0xbdbe9a);
  const update=(t,mv=0,camo=false)=>{
    mantleG.scale.set(1+.025*Math.sin(t*3.1)*(mv+.25),1+.018*Math.sin(t*3.1)*(mv+.25),1-.013*Math.sin(t*3.1)*(mv+.25));
    for(const fin of fins)fin(t,mv);
    arms(t,mv);
    if(cuttle){
      sk.opacity=mix(sk.opacity,camo?.30:1,.16);
      sk.color.lerp(camo?camouflage:camoOff,.12);
      sk.depthWrite=sk.opacity>.92;
      const transparent=sk.opacity<.995;
      if(sk.transparent!==transparent){sk.transparent=transparent;sk.needsUpdate=true;}
      finMat.opacity=sk.opacity;finMat.color.copy(sk.color);finMat.depthWrite=sk.depthWrite;
      if(finMat.transparent!==transparent){finMat.transparent=transparent;finMat.needsUpdate=true;}
    }
  };
  g.scale.setScalar(cuttle?1.08:.94);update(0,0);
  return {g,update,skin:sk,camoOff};
}
export function makeOrganicCuttlefish(){return cephalopod(true);}
export function makeOrganicSquid(){return cephalopod(false);}
