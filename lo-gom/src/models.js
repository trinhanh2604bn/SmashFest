import * as THREE from 'three';
import { loadGltf } from './gltf-load.js';
import { metalTargets } from './metal-catalog.js';
import { finishTarget, unpackSheets } from './metal-finish.js';

const urls = {
  ...import.meta.glob('./models/*.glb', {eager:true,import:'default',query:'?url'}),
  // Targets of the original levels, copied from the ingredients ZIP by scripts/import-levels.py.
  ...Object.fromEntries(Object.entries(import.meta.glob('./targets/*.glb', {eager:true,import:'default',query:'?url'}))
    .map(([path,url])=>['./models/'+path.slice('./targets/'.length),url])),
};
const templates = new Map();
export const sharedModelGeometry = new WeakSet();
const files=new Map();
const pending=new Map();

// turn lays an upright particle mesh along x ('z' turn) or z ('x' turn) for long pieces.
async function register(key,file,skin,broken=false,turn=null) {
  if(!files.has(file)) files.set(file,loadGltf(urls['./models/'+file+'.glb']));
  const source=await files.get(file);
  const scene=source.scene.clone(true);
  if(skin)finishTarget(scene,skin,broken);
  if(broken&&skin==='beam')scene.rotation.z=Math.PI/2;
  if(broken&&turn)scene.rotation[turn]=Math.PI/2;
  if(broken)unpackSheets(scene);
  scene.traverse(object=>{
    if(!object.isMesh)return;
    object.castShadow=true;object.receiveShadow=true;sharedModelGeometry.add(object.geometry);
  });
  const bounds=new THREE.Box3().setFromObject(scene);
  templates.set(key,{scene,bounds,animations:source.animations});
}

// Load the intact and broken templates for target specs that are not loaded yet.
export function ensureTargetModels(specs) {
  return Promise.all(specs.map(spec=>{
    if(!pending.has(spec.key))pending.set(spec.key,Promise.all([
      register(spec.key,spec.base,spec.skin),
      register(spec.key+'-damaged',spec.broken,spec.skin,true,spec.brokenTurn),
      ...(spec.groundBroken ? [register(spec.key+'-ground',spec.groundBroken,spec.skin,true,spec.brokenTurn)] : []),
    ]));
    return pending.get(spec.key);
  }));
}

// Load other models of the original game once, by key (the level's Blocker, for one).
export function ensureModels(entries) {
  return Promise.all(entries.map(([key, file]) => {
    if (!pending.has(key)) pending.set(key, register(key, file));
    return pending.get(key);
  }));
}

export async function loadArenaModels() {
  await Promise.all([
    register('beach','vinh-nang'),register('table','ban-goc'),register('cannon','phao-goc'),register('ball','CannonBall'),register('keepsakes','souvenirs'),
    ...metalTargets.flatMap(a=>[register(a.key,a.base,a.key),register(a.key+'-damaged',a.broken,a.key,true)]),
  ]);
}

export function cloneArenaModel(key) {
  const template = templates.get(key);
  if (!template) throw new Error(`Missing arena GLB: ${key}`);
  return { model: template.scene.clone(true), animations: template.animations };
}

export function makeFittedModel(key, width, height, depth, referenceKey = key) {
  const template = templates.get(key);
  const reference = templates.get(referenceKey);
  if (!template || !reference) return null;
  const size = reference.bounds.getSize(new THREE.Vector3());
  const center = reference.bounds.getCenter(new THREE.Vector3());
  const group = new THREE.Group();
  group.scale.set(width / size.x, height / size.y, depth / size.z);
  const model = template.scene.clone(true);
  model.position.sub(center);
  group.add(model);
  return group;
}
