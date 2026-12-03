import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { cloneArenaModel, makeFittedModel, sharedModelGeometry } from './models.js';
import { trackReskin } from './reskins.js';
import { createCannonFlash } from '../../shared/impact/cannon-flash.js';
import allBackgroundUrl from './backdrop/all-background.webp';
import skyUrl from './backdrop/sky.webp';
import platformSandUrl from './backdrop/cannon-platform-sand.webp';
import cloud1Url from './backdrop/cloud-1.webp';
import cloud2Url from './backdrop/cloud-2.webp';
import cloud3Url from './backdrop/cloud-3.webp';
import cloud4Url from './backdrop/cloud-4.webp';
import cloud5Url from './backdrop/cloud-5.webp';

export const targetWidth = .7;
export const targetHeight = .7;
export const ballRadius = .17;

const dark = new THREE.MeshStandardMaterial({ color: '#203541', roughness: .42 });

function mesh(geometry, surface) {
  const object = new THREE.Mesh(geometry, surface);
  object.castShadow = true;
  object.receiveShadow = true;
  return object;
}

export function makeBall() {
  const diameter = 2 * ballRadius;
  const slot = new THREE.Group();
  slot.add(makeFittedModel('ball', diameter, diameter, diameter)
    ?? mesh(new THREE.SphereGeometry(ballRadius, 20, 16), dark));
  return trackReskin(new THREE.Group().add(slot), 'ball', slot);
}

// One unit of the original Unity scene (a target cube) in this game's metres.
export const unityScale = .706;
// Unity is left-handed with +z away from the camera; this game looks down -z.
export const fromUnity = ([x, y, z]) => new THREE.Vector3(x * unityScale, y * unityScale, -z * unityScale);

// The original Table prefab: a nine-slice top (unit top, edges and corners stretched to the
// level's dimensions) on a pole, base, life ring and plaques. Parts are in Unity units.
// The recording's tables have a brown wooden top where the v547 atlas paints the top blue.
let woodenTop;
function woodenTopMaterial(source) {
  if (woodenTop) return woodenTop;
  const image = source.map?.image;
  woodenTop = source.clone();
  if (!image) return woodenTop;
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (b > r + 25 && b > g) {
      const light = Math.max(r, g, b) / 255;
      data[i] = 150 * light + 40; data[i + 1] = 92 * light + 22; data[i + 2] = 48 * light + 10;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  woodenTop.map = new THREE.CanvasTexture(canvas);
  Object.assign(woodenTop.map, { flipY: source.map.flipY, colorSpace: THREE.SRGBColorSpace });
  return woodenTop;
}

const defaultSandMoundMaterial = new THREE.MeshStandardMaterial({ color: 0xd98f3c, roughness: 1, metalness: 0 });

export function makeTable(width, depth, surfaceY, sandMaterial = defaultSandMoundMaterial, preview = false) {
  const { model } = cloneArenaModel('table');
  const slices = model.getObjectByName('TableSlices');
  const bottom = model.getObjectByName('TableBottom');
  const scaler = model.getObjectByName('TablePoleScaler');
  if (!slices || !bottom || !scaler) throw new Error('Incomplete original table rig');
  slices.traverse(part => { if (part.isMesh) part.material = woodenTopMaterial(part.material); });
  // The recording's pedestal has no life ring or shell plaque.
  for (const name of ['LifeRing', 'ShellPlaque']) {
    const part = model.getObjectByName(name);
    if (part) part.visible = false;
  }
  model.getObjectByName('SandMound')?.traverse(part => { if (part.isMesh) part.material = sandMaterial; });
  const w = width / unityScale;
  const d = depth / unityScale;
  const place = (name, x, z, sx, sz) => {
    const part = slices.getObjectByName(name);
    part.position.set(x, 0, z);
    part.scale.set(sx, .675, sz);
  };
  place('Top', 0, 0, w, d);
  place('Front', 0, d / 2, w, 1);
  place('Back', 0, -d / 2, w, 1);
  place('Left', -w / 2, 0, 1, d);
  place('Right', w / 2, 0, 1, d);
  place('FrontLeft', -w / 2, d / 2, 1, 1);
  place('FrontRight', w / 2, d / 2, 1, 1);
  place('BackLeft', -w / 2, -d / 2, 1, 1);
  place('BackRight', w / 2, -d / 2, 1, 1);
  model.scale.setScalar(unityScale);
  // The prefab's box collider is 0.64 units deep below the top surface.
  const thickness = .64 * unityScale;
  model.position.y = thickness / 2;
  model.traverse(object => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
  const poleTop = scaler.position.y + .743;
  const poleLength = 1.486;
  const view = new THREE.Group();
  const slot = new THREE.Group().add(model);
  view.add(slot);
  if (!preview) trackReskin(view, 'table', slot);
  return {
    view, thickness,
    // Raise the top while the base stays on the sand: stretch the pole like TablePoleScaler.
    setLift(rise) {
      const extra = rise / unityScale;
      bottom.position.y = -extra;
      const length = poleLength + extra;
      scaler.scale.y = 1.488 * length / poleLength;
      scaler.position.y = poleTop - length / 2 + extra;
    },
  };
}

// The original RigCannon: a cradle (CannonBottom) and a body that turns and pitches about CannonRoot.
export function makeCannon() {
  const { model, animations } = cloneArenaModel('cannon');
  const turret = model.getObjectByName('TurretYaw');
  const pitch = model.getObjectByName('BarrelPitch');
  const slide = model.getObjectByName('BarrelRecoil');
  const body = model.getObjectByName('Cannon');
  const fireClip = animations.find(clip => clip.name === 'Khai hỏa');
  if (!turret || !pitch || !slide || !body || !fireClip) throw new Error('Incomplete original cannon rig');
  model.traverse(object => { if (object.isMesh) { object.castShadow = true; object.receiveShadow = true; } });
  // The skinned body's bind pose floats above the cradle. Lower the aim pivot so the breech rests
  // between the cradle arms, as the video shows.
  turret.position.y -= .2;
  pitch.quaternion.identity();
  model.updateMatrixWorld(true);
  // With no pitch the barrel points down -z. The muzzle is the body's far end along that axis.
  const inPitch = new THREE.Matrix4().copy(pitch.matrixWorld).invert();
  const bounds = new THREE.Box3();
  const corner = new THREE.Vector3();
  body.traverse(object => {
    if (!object.isMesh) return;
    object.geometry.computeBoundingBox();
    const { min, max } = object.geometry.boundingBox;
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z)
        .applyMatrix4(object.matrixWorld).applyMatrix4(inPitch);
      bounds.expandByPoint(corner);
    }
  });
  const rim = -bounds.min.z;
  // The ball leaves from the barrel's mouth (the rig's Bone.003_end), in the pitch node's space.
  const mouth = new THREE.Vector3(0, (bounds.min.y + bounds.max.y) / 2, bounds.min.z);
  const look = new THREE.Vector3();
  const muzzle = createCannonFlash();
  muzzle.flash.position.set(0, (bounds.min.y + bounds.max.y) / 2, bounds.min.z - .05);
  muzzle.flash.rotation.y = Math.PI;
  muzzle.flash.scale.setScalar(.55);
  slide.add(muzzle.flash);
  // The muzzle fire itself is the game's CannonExplodeParticle (effects/cannon-fire.js); only the flash's light stays.
  for (const sprite of muzzle.flash.children) if (sprite.isSprite) sprite.visible = false;
  const barrelAxis = new THREE.Vector3();
  const group = new THREE.Group();
  const slot = new THREE.Group().add(model);
  group.add(slot);
  trackReskin(group, 'cannon', slot);
  const mixer = new THREE.AnimationMixer(model);
  const fire = mixer.clipAction(fireClip).setLoop(THREE.LoopOnce, 1);
  return {
    group,
    pivot: pitch,
    get muzzleDistance() { return rim * group.scale.x + ballRadius + .03; },
    // Position the rig origin (RigCannon) and its size in metres per Unity unit.
    place(position, scale) {
      group.position.copy(position);
      group.scale.setScalar(scale);
      group.updateMatrixWorld(true);
    },
    // Older layouts point the barrel along the launch. The original levels use Cannon.LookAtTarget:
    // the root looks along (dir.x × 5, dir.y + 0.7, dir.z) of the unit shot direction, so the barrel
    // stays raised about 30° and swings wide while the ball itself flies almost flat.
    aim(direction, original = false) {
      if (original) {
        look.copy(direction).normalize();
        look.set(look.x * 5, look.y + .7, look.z);
      } else look.copy(direction);
      turret.rotation.y = Math.atan2(-look.x, -look.z);
      pitch.rotation.x = Math.atan2(look.y, Math.hypot(look.x, look.z));
    },
    // CannonRoot's resting turn in the Gameplay scene: 30° up, facing the tables.
    rest() {
      turret.rotation.y = 0;
      pitch.rotation.x = THREE.MathUtils.degToRad(30);
    },
    mouth(target) {
      group.updateMatrixWorld(true);
      return target.copy(mouth).applyMatrix4(pitch.matrixWorld);
    },
    // The direction out of the barrel, in the world.
    barrel(target) {
      group.updateMatrixWorld(true);
      barrelAxis.setFromMatrixColumn(pitch.matrixWorld, 2);
      return target.copy(barrelAxis).negate().normalize();
    },
    fire() {
      fire.stop().reset().play();
      mixer.update(0);
    },
    reset() { fire.stop(); mixer.update(0); muzzle.draw(0); },
    update(delta) {
      mixer.update(delta);
      muzzle.draw(fire.isRunning() ? fire.time : 0);
    },
  };
}

function fitStage(camera, aspect, halfFov, { width, depth, top, x, z, travelX = 0 }) {
  const halfWidth = width / 2 + travelX + .08;
  const halfDepth = depth / 2 + .08;
  const point = new THREE.Vector3();
  let tangent = Math.tan(halfFov);
  for (const worldX of [x - halfWidth, x + halfWidth]) {
    for (const worldY of [.12, top + .08]) {
      for (const worldZ of [z - halfDepth, z + halfDepth]) {
        point.set(worldX, worldY, worldZ).applyMatrix4(camera.matrixWorldInverse);
        const distance = -point.z;
        tangent = Math.max(tangent, Math.abs(point.x) / (distance * aspect * .85), Math.abs(point.y) / (distance * .67));
      }
    }
  }
  return Math.atan(tangent);
}

function firstPersonStageTangent(camera, aspect, { framingPoints, topLimit }) {
  const point = new THREE.Vector3();
  let tangent = 0;
  for (const corner of framingPoints) {
    point.copy(corner).applyMatrix4(camera.matrixWorldInverse);
    const distance = -point.z;
    tangent = Math.max(tangent, Math.abs(point.x) / (distance * aspect * .96), point.y / (distance * topLimit));
  }
  return tangent;
}

function frameFirstPersonStage(camera, aspect, halfFov, stage) {
  const { anchor } = stage;
  const eye = camera.position.clone();
  const rotation = camera.quaternion.clone();
  const localAnchor = anchor.clone().applyMatrix4(camera.matrixWorldInverse);
  halfFov = Math.max(halfFov, Math.atan(firstPersonStageTangent(camera, aspect, stage)));
  const scale = -localAnchor.z * Math.tan(halfFov);
  // Back away and narrow the lens together to preserve the foreground cannon's framing.
  for (let distance = 4.9; distance > 0; distance -= .25) {
    camera.position.set(eye.x, eye.y + .17 * distance, eye.z + distance);
    const run = camera.position.z - anchor.z;
    const rise = anchor.y - camera.position.y;
    const length = Math.hypot(run, rise);
    const offset = Math.asin(localAnchor.y / length);
    const pitch = Math.atan2(rise, run) - offset;
    camera.lookAt(anchor.x, camera.position.y + Math.tan(pitch), camera.position.z - 1);
    camera.updateMatrixWorld();
    const tangent = scale / (length * Math.cos(offset));
    if (firstPersonStageTangent(camera, aspect, stage) <= tangent) return Math.atan(tangent);
  }
  camera.position.copy(eye);
  camera.quaternion.copy(rotation);
  camera.updateMatrixWorld();
  return halfFov;
}

// The Gameplay scene's Main Camera: 5.83 up, 39.5 back, tipped 3 degrees down, 30 degree vertical lens.
// The sand ring and the cannon stand where the scene puts them. The cannon's lift makes up for the pivot
// being lowered inside the rig so the barrel sits in its cradle (0.2), plus 0.02 to meet the recording.
// The recording's sand ring is a flatter drawing than v547's: its dunes rise about 0.7 as high above the
// turntable, whose rim stays put, so the old sprite is squashed to match.
const videoLift = { platform: 0, cannon: .22, ringSquash: .7 };
export const shoreRig = {
  camera: fromUnity([0, 5.83, -39.5]),
  // The Tuning tab can move the camera: height and distance in game units, tilt and lens in degrees.
  set({ cameraHeight, cameraBack, cameraPitch, fov }) {
    shoreRig.camera.copy(fromUnity([0, cameraHeight, -cameraBack]));
    shoreRig.pitch = THREE.MathUtils.degToRad(cameraPitch);
    shoreRig.fov = fov;
  },
  pitch: THREE.MathUtils.degToRad(3),
  fov: 30,
  cannon: fromUnity([0, 3.6 + videoLift.cannon, -33.513]),
};

function frameShore(camera, aspect) {
  camera.position.copy(shoreRig.camera);
  camera.rotation.set(-shoreRig.pitch, 0, 0);
  camera.fov = shoreRig.fov;
  camera.aspect = aspect;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

// The camera behind the cannon, as in the game.
export function frameCamera(camera, aspect, stage) {
  camera.aspect = aspect;
  if (stage?.shoreView) {
    frameShore(camera, aspect);
    return;
  }
  const extraHeight = Math.max(0, (stage?.top ?? 0) - 3.2);
  const centerX = stage?.x ?? 0;
  const centerZ = stage?.z ?? 0;
  const portrait = aspect < .9;
  const nearViewZ = (portrait ? 6.12 : 6.8) + extraHeight * .38;
  const frontZ = centerZ + (stage?.depth ?? 0) / 2;
  camera.position.set(0, portrait ? 2.27 : 2.22, Math.max(nearViewZ, frontZ + 4.4));
  camera.lookAt(centerX * .45, 1.58 + extraHeight * .32, centerZ);
  let halfFov = Math.max(THREE.MathUtils.degToRad(portrait ? 22 : 29), Math.atan(.48 / aspect));
  camera.updateMatrixWorld();
  if (stage) halfFov = fitStage(camera, aspect, halfFov, stage);
  if (stage) halfFov = frameFirstPersonStage(camera, aspect, halfFov, stage);
  camera.fov = THREE.MathUtils.radToDeg(halfFov * 2);
  camera.updateProjectionMatrix();
}

function animateSkyClouds(model) {
  const dome = model.getObjectByName('SkyDome');
  if (!dome?.material?.map) return () => {};
  const cloudOffset = { value: 0 };
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  dome.material = dome.material.clone();
  dome.material.onBeforeCompile = shader => {
    shader.uniforms.cloudOffset = cloudOffset;
    // The approved panorama includes the sea, islands and sun. Drift the cloud band between them.
    shader.fragmentShader = `uniform float cloudOffset;\n${shader.fragmentShader}`.replace('#include <map_fragment>', `
      vec2 cloudUv = vMapUv;
      float aboveHorizon = 1.0 - smoothstep(0.47, 0.494, cloudUv.y);
      float awayFromSun = smoothstep(0.055, 0.135, abs(cloudUv.x - 0.091));
      float islandBand = 1.0 - smoothstep(0.07, 0.11, min(abs(cloudUv.x - 0.15), abs(cloudUv.x - 0.80)));
      float awayFromIslands = 1.0 - islandBand * smoothstep(0.445, 0.462, cloudUv.y);
      float awayFromSeam = smoothstep(0.0, 0.055, min(cloudUv.x, 1.0 - cloudUv.x));
      cloudUv.x += cloudOffset * aboveHorizon * awayFromSun * awayFromIslands * awayFromSeam;
      ${THREE.ShaderChunk.map_fragment.replace('vMapUv', 'cloudUv')}
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08,0.44,0.90), .69 * aboveHorizon);
    `);
  };
  return seconds => {
    cloudOffset.value = reducedMotion.matches ? 0 : .022 * Math.sin(seconds * Math.PI / 12);
  };
}

export function makeArena(host) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#78c8f9');
  const camera = new THREE.PerspectiveCamera(39, 1, .1, 140);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .97;
  host.append(renderer.domElement);

  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, .04).texture;
  scene.environmentIntensity = .75;
  environment.dispose();
  pmrem.dispose();
  const light = new THREE.DirectionalLight('#ffddb0', 2.55);
  // The scene's Directional Light points (-0.125, -0.421, 0.899) in Unity: low from the front right,
  // so shadows fall to the left and away from the camera as in the recording.
  light.position.set(.125, .421, .899).multiplyScalar(14);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  Object.assign(light.shadow.camera, { left: -8.5, right: 8.5, top: 8.5, bottom: -8.5, far: 32 });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.normalBias = .017;
  scene.add(light);
  const rim = new THREE.DirectionalLight('#8dc5ff', 2.15);
  rim.position.set(4, 2.3, -4);
  scene.add(rim);

  const { model, animations } = cloneArenaModel('beach');
  model.traverse(object => {
    if (!object.isMesh) return;
    object.castShadow = /Palm|Coastal|Stone|Shell|SeaStar/.test(object.name);
    object.receiveShadow = !object.material.isMeshBasicMaterial;
    if (object.material.isMeshBasicMaterial) object.material.toneMapped = false;
  });
  scene.add(trackReskin(model, 'scenery'));
  const scenery = new THREE.AnimationMixer(model);
  for (const clip of animations) {
    scenery.clipAction(clip).play();
  }
  const updateSkyDome = animateSkyClouds(model);

  // The Gameplay scene's painted backdrop: GameplayBG (sky and AllBackground sprites far behind the
  // tables) and the sand ring sprite under the cannon. Sprite sizes follow their pixels-per-unit and pivots.
  const loader = new THREE.TextureLoader();
  const sprite = (url, [x, y, z], width, height, order) => {
    const map = loader.load(url);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(width * unityScale, height * unityScale),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false }));
    plane.position.copy(fromUnity([x, y, z]));
    plane.renderOrder = order;
    return plane;
  };
  const shore = new THREE.Group();
  // GameplayBG sits at (0, -11.23, 139.5) with scale 2. Sky: 1892 x 1848 px at 100 px/unit, scale 3.88.
  shore.add(sprite(skyUrl, [-.047, 27.97, 139.5], 18.92 * 7.764, 18.48 * 7.750, -3));
  // AllBackground: 2048 x 1392 px at 72.16 px/unit, scale (2.59, 2.61) × 2, pivot 53% up.
  const beachBackdrop = sprite(allBackgroundUrl, [-.073, -2.63 + (.5 - .531) * 100.75, 139.5], 28.38 * 5.182, 19.29 * 5.223, -2);
  shore.add(beachBackdrop);
  // Remap the mound's atlas UVs to a clear patch of sand and use the backdrop's colour response.
  const sandMap = beachBackdrop.material.map.clone();
  sandMap.repeat.set(.15, -.32);
  sandMap.offset.set(.43, .45);
  const sandMoundMaterial = new THREE.MeshBasicMaterial({ map: sandMap, toneMapped: false });
  // CannonPlatform: 946 x 378 px at 100 px/unit, scale 0.52, pivot 55% up, at (0, 0.08, -20.29).
  const platform = sprite(platformSandUrl, [0, .08 + videoLift.platform + (.5 - .554) * 1.965, -20.29], 9.46 * .52, 3.779 * .52, 1);
  shore.add(platform);
  // The scene's ground only receives shadows; the painted backdrop provides the sand.
  // It writes no depth, so the sand ring's lower half (below ground level, as in the scene) still shows.
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.ShadowMaterial({ color: '#7a5524', opacity: .2, depthWrite: false }));
  catcher.rotation.x = -Math.PI / 2;
  catcher.position.y = .004;
  catcher.receiveShadow = true;
  shore.add(catcher);

  // CloudsController: 70 clouds from the five Cloud prefabs on a ring 89.5 units around the camera's
  // ground point (0, 0, -39.5), 19–24 units up. Each faces the centre and circles it at 0.2–0.5° a second.
  // Sprite sizes are their pixels at 100 px/unit times the prefab scale; opacity is the prefab colour's alpha.
  const cloudKinds = [
    [cloud1Url, 7.578, 3.009, 1.3, .47], [cloud2Url, 3.838, 1.559, 1.91, .31], [cloud3Url, 4.988, 2.04, 2, .31],
    [cloud4Url, 5.75, 2.538, 1, .31], [cloud5Url, 4.41, 1.859, 2, .31],
  ].map(([url, width, height, scale, opacity]) => {
    const map = loader.load(url);
    map.colorSpace = THREE.SRGBColorSpace;
    return {
      geometry: new THREE.PlaneGeometry(width * scale * unityScale, height * scale * unityScale),
      material: new THREE.MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, toneMapped: false }),
    };
  });
  const cloudCenter = fromUnity([0, 0, -39.5]);
  const cloudRadius = 89.5 * unityScale;
  const clouds = Array.from({ length: 70 }, () => {
    const kind = cloudKinds[Math.random() * cloudKinds.length | 0];
    const mesh = new THREE.Mesh(kind.geometry, kind.material);
    // Behind the island and beach painting, in front of the sky.
    mesh.renderOrder = -2.5;
    shore.add(mesh);
    return { mesh, angle: Math.random() * 360, height: (19 + Math.random() * 5) * unityScale, speed: .2 + Math.random() * .3 };
  });
  const placeClouds = (delta = 0) => {
    for (const cloud of clouds) {
      cloud.angle = (cloud.angle + cloud.speed * delta) % 360;
      const angle = THREE.MathUtils.degToRad(cloud.angle);
      cloud.mesh.position.set(cloudCenter.x + Math.sin(angle) * cloudRadius, cloud.height, cloudCenter.z - Math.cos(angle) * cloudRadius);
      cloud.mesh.lookAt(cloudCenter);
    }
  };
  placeClouds();
  const cloudMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let cloudClock = null;
  let cloudSpeed = 1;
  shore.visible = false;
  scene.add(shore);
  const backdrop = {
    active: false,
    sandMoundMaterial,
    set(active, aspect = 1) {
      backdrop.active = active;
      shore.visible = active;
      model.visible = !active;
      // The sand ring fills a 1080 × 2340 phone exactly; widen it on wider views so its ends stay hidden.
      platform.scale.x = Math.max(1, aspect / (1080 / 2340));
      platform.scale.y = videoLift.ringSquash;
    },
    setCloudSpeed(value) { cloudSpeed = value; },
    setLight(value) { light.intensity = value; },
    setShadow(value) { catcher.material.opacity = value; },
  };
  const updateClouds = seconds => {
    updateSkyDome(seconds);
    const delta = cloudClock === null ? 0 : Math.min(.1, seconds - cloudClock);
    cloudClock = seconds;
    if (shore.visible && !cloudMotion.matches) placeClouds(delta * cloudSpeed);
  };
  return {
    scene, camera, renderer, scenery, updateClouds, backdrop,
    workshopLighting: { key: light, rim, getShadowOpacity: () => catcher.material.opacity },
  };
}

export function disposeGroup(group) {
  group.removeFromParent();
  group.traverse(object => {
    const { geometry } = object;
    if (geometry && !sharedModelGeometry.has(geometry)) {
      geometry.dispose();
    }
  });
}
