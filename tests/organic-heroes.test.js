import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
// Le module de matériaux initialise un halo Canvas ; pas de rendu DOM dans ce test.
const previous=globalThis.document;
/** @type {any} */ (globalThis).document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillRect(){}})})};
const {MAKERS,styleCreature}=await import('../src/creatures.js');
/** @type {any} */ (globalThis).document=previous;
import { SPECIES } from '../src/species.js';

const collect=(g,pred)=>{const a=[];g.traverse(o=>{if(pred(o))a.push(o)});return a;};
const mesh=o=>o instanceof THREE.Mesh;
test('V5 : maillages organiques finis et indexés, dimensions du catalogue, quatre héros',()=>{
 for(const key of ['murene','crabe','seiche','calamar']){
  const c=MAKERS[key]();
  c.update(.7,.5);
  const own=collect(c.g,o=>mesh(o)&&o.geometry.userData.creatureOwned);
  assert.ok(own.length>5,key);
  for(const o of own){
   const g=o.geometry,p=g.attributes.position;
   assert.ok(p.count>3&&g.index&&g.index.count>3,key);
   assert.ok(p.array.every(Number.isFinite),key+' positions');
   assert.ok(g.attributes.normal.array.every(Number.isFinite),key+' normales');
   assert.ok(g.index.array.every(i=>i<p.count),key+' indices');
  }
  const b=new THREE.Box3().setFromObject(c.g),sz=b.getSize(new THREE.Vector3()),want=SPECIES[key].size;
  assert.ok(Math.abs(Math.max(sz.x,sz.z)-want)/want<.1,key+' dimensions '+sz.toArray());
 }
});
test('V5 : quatre paires de pattes, pinces articulées indépendantes',()=>{
 const c=MAKERS.crabe();
 const legs=collect(c.g,o=>o.name.startsWith('Patte ')),fingers=collect(c.g,o=>o.name==='Doigt mobile');
 assert.equal(legs.length,8);assert.equal(fingers.length,2);
 const before=legs.map(p=>p.rotation.y),finger=fingers.map(p=>p.rotation.y);
 c.update(1.7,1);
 assert.notDeepEqual(legs.map(p=>p.rotation.y),before);
 assert.notDeepEqual(fingers.map(p=>p.rotation.y),finger);
});
test('V5 : huit bras et deux tentacules continus, racines fixes et pointes animées',()=>{
 for(const key of ['seiche','calamar']){
  const c=MAKERS[key](),arms=collect(c.g,o=>o.name.startsWith('Bras ')||o.name.startsWith('Tentacule préhensile'));
  assert.equal(arms.length,10);
  const root=arms.map(o=>Array.from(o.geometry.attributes.position.array.slice(0,30)));
  const end=arms.map(o=>Array.from(o.geometry.attributes.position.array.slice(-30)));
  c.update(1.7,1);
  for(let i=0;i<arms.length;i++)assert.ok(Array.from(arms[i].geometry.attributes.position.array.slice(0,30)).every((v,k)=>Math.abs(v-root[i][k])<.001));
  for(let i=0;i<arms.length;i++)assert.notDeepEqual(Array.from(arms[i].geometry.attributes.position.array.slice(-30)),end[i]);
  const cups=collect(c.g,o=>o instanceof THREE.InstancedMesh);
  assert.equal(cups.length,1);assert.equal(/** @type {THREE.InstancedMesh} */(cups[0]).count,112);
 }
});
test('V5 : camouflage réversible et réglage de couleur et taille conservés',()=>{
 const c=MAKERS.seiche(),s=SPECIES.seiche;
 styleCreature(c,s.base,{color:'#7657a9',size:1.2});
 const original=c.skin.color.clone(),scale=c.g.scale.x;
 for(let i=0;i<60;i++)c.update(i*.1,0,true);
 assert.ok(c.skin.opacity<.32);assert.equal(c.skin.transparent,true);
 for(let i=0;i<100;i++)c.update(i*.1,0,false);
 assert.ok(c.skin.opacity>.999);assert.equal(c.skin.transparent,false);
 assert.ok(Math.abs(c.skin.color.r-original.r)+Math.abs(c.skin.color.g-original.g)+Math.abs(c.skin.color.b-original.b)<.01);
 assert.equal(c.g.scale.x,scale);
});
