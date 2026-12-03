// Build GLBs from the original Smash Fest meshes copied by extract-original.py.
// phao-goc.glb: the gameplay cannon rig (RigCannon in the Unity scene) with aim and recoil nodes.
// ban-goc.glb: the nine-slice table parts and pedestal from the Table prefab, laid out at runtime.
// Distances stay in Unity units here; the game scales them (one target cube = 0.706 m).
import * as T from 'three';
import { readFile } from 'node:fs/promises';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import { writeModel } from './write-model.mjs';

const source = new URL('./original/', import.meta.url);
const file = name => new URL(name, source);

// Unity is left-handed with +z forward. Mirroring z gives three.js coordinates in which the
// camera looks down -z. AssetRipper OBJ files already mirror x, so a half turn about y finishes the job.
const toThree = ([x, y, z]) => new T.Vector3(x, y, -z);
function unityRotation([x, y, z]) {
  const q = new T.Quaternion().setFromEuler(new T.Euler(...[x, y, z].map(T.MathUtils.degToRad), 'YXZ'));
  return new T.Quaternion(-q.x, -q.y, q.z, q.w);
}
function node(name, parent, position = [0, 0, 0], euler = [0, 0, 0], scale = [1, 1, 1]) {
  const object = new T.Group();
  object.name = name;
  object.position.copy(toThree(position));
  object.quaternion.copy(unityRotation(euler));
  object.scale.set(...scale);
  parent?.add(object);
  return object;
}
async function mesh(name, objName, material, parent, ...transform) {
  const parsed = new OBJLoader().parse(await readFile(file(objName + '.obj'), 'utf8'));
  const geometry = parsed.children[0].geometry;
  geometry.rotateY(Math.PI);
  // glTF stores texture rows top-down; OBJ UVs count from the bottom.
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
  const holder = node(name, parent, ...transform);
  const part = new T.Mesh(geometry, material);
  part.name = name + 'Mesh';
  holder.add(part);
  return holder;
}
const material = (name, map, roughness = .55, metalness = 0) => {
  const surface = new T.MeshStandardMaterial({ name, roughness, metalness });
  maps.set(surface, file(map));
  return surface;
};
const maps = new Map();

// Cannon: RigCannon > CannonRoot (aim) > Cannon (3.6×) > CannonBody, plus the CannonBottom base.
{
  const paint = material('Cannon', 'Cannon.png', .42, .08);
  const rig = node('LamKim');
  await mesh('CannonBottom', 'CannonBottom', paint, rig, [.00147, -.00608, -.21585], [90, 0, -180], [3.5, 3.5, 3.5]);
  const yaw = node('TurretYaw', rig, [0, .419, -.341]);
  const pitch = node('BarrelPitch', yaw);
  const recoil = node('BarrelRecoil', pitch);
  const cannon = node('Cannon', recoil, [0, -.44, .126], [-180, 0, 180], [3.6, 3.6, 3.6]);
  await mesh('CannonBody', 'CannonBody', paint, cannon, [0, .12576, .00749]);
  // The rest pose in the scene points 30 degrees up; the game aims it, so keep the clip relative.
  const up = T.MathUtils.degToRad(30);
  const pitchKey = angle => new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 0), up + T.MathUtils.degToRad(angle)).toArray();
  const fire = new T.AnimationClip('Khai hỏa', .9, [
    // Recoil back along +z (the barrel faces -z), with a short squash of the body.
    new T.VectorKeyframeTrack('BarrelRecoil.position', [0, .06, .16, .34, .6, .9],
      [0, 0, 0, 0, 0, .16, 0, 0, .11, 0, 0, -.02, 0, 0, .004, 0, 0, 0]),
    new T.VectorKeyframeTrack('BarrelRecoil.scale', [0, .06, .16, .34, .9],
      [1, 1, 1, 1.1, 1.1, .86, .96, .96, 1.06, 1.02, 1.02, .99, 1, 1, 1]),
  ]);
  const scan = new T.AnimationClip('Đảo nòng', 2.4, [
    new T.QuaternionKeyframeTrack('TurretYaw.quaternion', [0, .55, .82, 1.5, 1.76, 2.4],
      [0, -25, -25, 25, 25, 0].flatMap(a => new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), T.MathUtils.degToRad(a)).toArray())),
    new T.QuaternionKeyframeTrack('BarrelPitch.quaternion', [0, .55, 1.25, 1.8, 2.4], [0, 7, 12, 5, 0].flatMap(pitchKey)),
  ]);
  pitch.quaternion.fromArray(pitchKey(0));
  await writeModel('phao-goc.glb', rig, [fire, scan], maps);
  maps.clear();
}

// Table prefab: TableTop/Table holds a unit top, four edges and four corners that the Table script
// stretches to the level's dim. TableBottom holds the pole, base, life ring, plaques and sand.
{
  const top = material('Table', 'Table.png', .5);
  const additions = material('TableAdditions', 'TableBottomTexture.png', .6);
  const root = node('BanGoc');
  const slices = node('TableSlices', root);
  // The prefab names do not match the mesh names (the meshes were authored mirrored).
  for (const [name, objName] of [
    ['Top', 'TableTop'], ['Front', 'TableBack'], ['Back', 'TableFront'], ['Left', 'TableRight'], ['Right', 'TableLeft'],
    ['FrontLeft', 'TableCornerRightBack'], ['FrontRight', 'TableCornerLeftBack'],
    ['BackLeft', 'TableCornerRightFront'], ['BackRight', 'TableCornerLeftFront'],
  ]) await mesh(name, objName, top, slices);
  const bottom = node('TableBottom', root);
  await mesh('StarPlaque', 'polySurface5', additions, bottom, [0, -1.183, -.52], [-90, 0, 180], [170, 170, 170]);
  await mesh('ShellPlaque', 'polySurface4', additions, bottom, [0, -1.168, -.52], [180, 0, 180], [11.5, 11.5, 11.5]);
  await mesh('LifeRing', 'polySurface3', additions, bottom, [.033, -1.397, -.551], [-90, 0, 180], [270, 270, 270]);
  await mesh('Base', 'TableBottom', top, bottom, [0, -2.168, 0], [180, 0, -180], [.85, .85, .85]);
  const scaler = node('TablePoleScaler', bottom, [0, -1.18, 0], [0, 0, 0], [1, 1.488, 1]);
  await mesh('Pole', 'TablePole', top, scaler, [0, 0, 0], [-180, 0, 180], [.85, .5952381, .85]);
  await mesh('SandMound', 'polySurface2_0', additions, bottom, [.157, -2.772, -1.02], [180, 0, -180], [30, 30, 30]);
  await writeModel('ban-goc.glb', root, [], maps);
}
console.log('wrote phao-goc.glb and ban-goc.glb');
