import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { metalTargets } from './metal-catalog.js';
import { finishTarget, unpackSheets } from './metal-finish.js';

const urls = import.meta.glob('./models/*.glb', {eager:true,import:'default',query:'?url'});
const templates = new Map();
export const sharedModelGeometry = new WeakSet();

export async function loadArenaModels() {
  const loader=new GLTFLoader();
  const files=new Map();
  async function register(key,file,skin,broken=false) {
    if(!files.has(file)) files.set(file,loader.loadAsync(urls['./models/'+file+'.glb']));
    const source=await files.get(file);
    const scene=source.scene.clone(true);
    if(skin)finishTarget(scene,skin,broken);
    if(broken&&skin==='beam')scene.rotation.z=Math.PI/2;
    if(broken)unpackSheets(scene);
    scene.traverse(object=>{
      if(!object.isMesh)return;
      object.castShadow=true;object.receiveShadow=true;sharedModelGeometry.add(object.geometry);
    });
    const bounds=new THREE.Box3().setFromObject(scene);
    templates.set(key,{scene,bounds,animations:source.animations});
  }
  await Promise.all([
    register('beach','vinh-nang'),register('table','ban-lam-kim'),register('cannon','lam-kim'),register('ball','CannonBall'),register('keepsakes','souvenirs'),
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
