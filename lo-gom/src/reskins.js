import { Color, MeshPhysicalMaterial, MeshStandardMaterial, Vector3, Vector4 } from 'three';
import { tuning } from './tuning.js';

export const layers = ['base', 'gradient', 'specular', 'rim', 'shadow', 'bloom'];
export const skinDefaults = {
  base: true, gradient: false, specular: false, rim: false, shadow: true, bloom: false,
  tint: '#ffffff', shadeTint: '#aaa2d9', shade: .4, size: .55, shine: .9,
  rimPower: 3, rimLight: .55, azimuth: 40, elevation: 60, shadowOpacity: .4, glow: .5, coat: null,
  keyLight: 2.5, fillLight: 1.6, reflectionLight: 1,
};

export const skinPresets = {
  glazed: { gradient: true, specular: true, rim: true, coat: .58, size: .58, shine: 1.02, rimLight: .34, shade: .28 },
  jelly: { gradient: true, specular: true, rim: true, bloom: true, coat: .74, size: .76, shine: .92, rimLight: .7, glow: .32 },
  plastic: { gradient: true, specular: true, rim: true, coat: .42, size: .43, shine: 1.05, rimLight: .25 },
  clay: { gradient: true, specular: true, coat: 0, size: .85, shine: .12, shade: .32 },
  metal: { gradient: true, specular: true, rim: true, coat: .32, size: .17, shine: 1.28, rimPower: 5, rimLight: .45 },
};

export const skinRanges = {
  shade: [0, 1], size: [0, 1], shine: [0, 1.5], rimPower: [1, 8], rimLight: [0, 1.5],
  azimuth: [0, 360], elevation: [0, 90], shadowOpacity: [0, 1], glow: [0, 1], coat: [0, 1],
  keyLight: [0, 4], fillLight: [0, 3], reflectionLight: [0, 2],
};

// Fields that "Import into game – all models" shares across every 3D asset: the whole look (layers, colours and lighting).
// Per-model scale, position, rotation, metalness and roughness stay with each model.
export const lightingFields = Object.keys(skinDefaults);

export const originalModelEdits = {
  scale: [1, 1, 1], position: [0, 0, 0], rotation: [0, 0, 0], metalness: null, roughness: null,
};

export function normalizeModelEdits(value) {
  const changes = { ...originalModelEdits };
  for (const name of ['scale', 'position', 'rotation']) {
    const input = value?.[name];
    if (!Array.isArray(input) || input.length !== 3 || !input.every(Number.isFinite)) continue;
    const [min, max] = name === 'scale' ? [.55, 1.8] : [-500, 500];
    changes[name] = input.map(number => Math.max(min, Math.min(max, Math.round(number * 100000) / 100000)));
  }
  for (const name of ['metalness', 'roughness']) {
    if (Number.isFinite(value?.[name])) changes[name] = Math.max(0, Math.min(1, value[name]));
  }
  return changes;
}

export function lightingPatch(value) {
  const skin = normalizeSkin(value);
  return Object.fromEntries(lightingFields.filter(name => Object.hasOwn(value ?? {}, name)).map(name => [name, skin[name]]));
}

export function normalizeSkin(value) {
  const skin = { ...skinDefaults };
  for (const key of layers) if (typeof value?.[key] === 'boolean') skin[key] = value[key];
  for (const key of ['tint', 'shadeTint']) {
    if (typeof value?.[key] === 'string' && /^#[0-9a-f]{6}$/i.test(value[key])) skin[key] = value[key].toLowerCase();
  }
  for (const [key, [min, max]] of Object.entries(skinRanges)) {
    if (Number.isFinite(value?.[key])) skin[key] = Math.min(max, Math.max(min, value[key]));
  }
  return skin;
}

// Shared by the preview and the game. Glow stays local to the material, so it needs no extra render pass.
export const skinGLSL = `
vec3 smashFestSkin(vec3 lit, vec3 base, vec3 normal, vec3 view, vec3 light, vec3 up,
                   vec3 shadeTint, float height, vec4 shade, vec4 finish, float sheenShare) {
  vec3 halfLight = (light + view) * inversesqrt(max(dot(light + view, light + view), 0.00001));
  float facing = max(dot(normal, halfLight), 0.0);
  float edge = clamp(1.0 - max(dot(normal, view), 0.0), 0.0, 1.0);
  float lower = 1.0 - smoothstep(0.0, 1.0, height);
  lit *= mix(vec3(1.0), shadeTint, lower * shade.x);
  lit *= 1.0 - shade.y * lower * lower * 0.35;
  if (shade.w > 0.0) {
    float sheen = pow(facing, shade.z);
    float heightDelta = dot(normal - halfLight, up);
    float stretched = clamp(facing + heightDelta * heightDelta * 0.36, 0.0, 1.0);
    float broad = pow(stretched, shade.z * 0.8);
    float core = pow(broad, 2.6);
    float illuminated = smoothstep(0.02, 0.35, dot(normal, light));
    vec3 lacquer = (vec3(core * 0.65) + mix(base, vec3(1.0), 0.57) * broad * 0.42)
      * illuminated * smoothstep(0.4, 0.72, facing);
    lit += mix(vec3(sheen * 0.5), lacquer, finish.w) * shade.w * sheenShare;
  }
  lit += pow(edge, finish.x) * finish.y * mix(base, vec3(1.0), 0.6) * 0.45;
  lit += finish.z * (0.12 + pow(facing, 3.0) * 0.18 + edge * 0.13) * mix(base, vec3(1.0), 0.45);
  return lit;
}
`;

export function lightDirection(skin, vector) {
  const azimuth = skin.azimuth * Math.PI / 180;
  const elevation = skin.elevation * Math.PI / 180;
  return vector.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation));
}

export function setSkinParameters(material, skin) {
  const uniform = material.userData.smashSkin;
  material.color.copy(uniform.baseColor);
  if (skin.base) material.color.multiply(uniform.tint.set(skin.tint));
  uniform.lighting.value.set(skin.gradient ? skin.shade : 0, skin.shadow ? skin.shadowOpacity : 0,
    3 + (1 - skin.size) ** 2 * 100, skin.specular ? skin.shine * skin.keyLight / skinDefaults.keyLight : 0);
  // finish.w picks the stretched lacquer streak over a plain round sheen: a clear coat turns it on, and so does
  // the game look's `lacquer` (the streak without the cost of a clear-coat material).
  uniform.finish.value.set(skin.rimPower, skin.rim ? skin.rimLight : 0, skin.bloom ? skin.glow : 0,
    Math.min(1, Math.max((skin.coat ?? 0) * 2.5, skin.lacquer ?? 0)));
  uniform.shadeColor.value.set(skin.shadeTint);
  uniform.lightAngle.value.set(skin.azimuth * Math.PI / 180, skin.elevation * Math.PI / 180, 0, 0);
  uniform.lightLevels.value.set(skin.keyLight / skinDefaults.keyLight, skin.fillLight / skinDefaults.fillLight, skin.reflectionLight);
  // The game look's streak: x on, y brightness (rough stone .8 and wood get a softer one than glossy tins .31),
  // z half-width as a share of the model's width, w how much darker the sides get.
  uniform.streak.value.set(skin.streak ? 1 : 0,
    skin.streak ? skin.streak.shine * Math.min(1, Math.max(.3, 1.15 - material.roughness)) : 0,
    skin.streak ? .2 + skin.streak.size * 1.0 : 1, skin.streak?.edge ?? 0);
}

function skinMaterial(source, geometry, physical) {
  const material = physical && !source.isMeshPhysicalMaterial
    ? MeshStandardMaterial.prototype.copy.call(new MeshPhysicalMaterial(), source)
    : source.clone();
  if (physical) material.defines.PHYSICAL = '';
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  const bounds = geometry.boundingBox;
  const uniform = {
    baseColor: source.color.clone(), tint: new Color(),
    height: { value: new Vector4(bounds.min.y, 1 / Math.max(.0001, bounds.max.y - bounds.min.y), 0, 0) },
    lighting: { value: new Vector4() }, finish: { value: new Vector4() },
    shadeColor: { value: new Color() }, lightAngle: { value: new Vector4() },
    lightLevels: { value: new Vector3() }, streak: { value: new Vector4() },
    box: { value: bounds.getCenter(new Vector3()) }, extent: { value: bounds.getSize(new Vector3()).multiplyScalar(.5) },
  };
  material.userData.smashSkin = uniform;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      sfHeight: uniform.height, sfLighting: uniform.lighting, sfFinish: uniform.finish,
      sfShadeColor: uniform.shadeColor, sfLightAngle: uniform.lightAngle, sfLightLevels: uniform.lightLevels,
      sfStreak: uniform.streak, sfBox: uniform.box, sfExtent: uniform.extent,
    });
    // sfAcross / sfHalf: where this point sits across the model as the camera sees it (-1 left edge, 1 right).
    shader.vertexShader = `varying float sfLocalY, sfAcross, sfHalf;\nuniform vec3 sfBox, sfExtent;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nsfLocalY = position.y;')
      .replace('#include <project_vertex>', `#include <project_vertex>
      sfAcross = mvPosition.x - (modelViewMatrix * vec4(sfBox, 1.0)).x;
      sfHalf = max(abs(modelViewMatrix[0][0]) * sfExtent.x + abs(modelViewMatrix[1][0]) * sfExtent.y
        + abs(modelViewMatrix[2][0]) * sfExtent.z, 1e-4);`);
    shader.fragmentShader = `varying float sfLocalY, sfAcross, sfHalf;
      uniform vec4 sfHeight, sfLighting, sfFinish, sfLightAngle;
      uniform vec3 sfShadeColor, sfLightLevels;
      uniform vec4 sfStreak;
      ${skinGLSL}\n${shader.fragmentShader}`.replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      reflectedLight.directDiffuse *= sfLightLevels.x;
      reflectedLight.directSpecular *= sfLightLevels.x;
      reflectedLight.indirectDiffuse *= sfLightLevels.y;
      reflectedLight.indirectSpecular *= sfLightLevels.z;
      #ifdef USE_CLEARCOAT
        clearcoatSpecularDirect *= sfLightLevels.x;
        clearcoatSpecularIndirect *= sfLightLevels.z;
      #endif
      `).replace('#include <opaque_fragment>', `
      vec3 sfLight = mat3(viewMatrix) * vec3(sin(sfLightAngle.x) * cos(sfLightAngle.y),
        sin(sfLightAngle.y), cos(sfLightAngle.x) * cos(sfLightAngle.y));
      // The game look replaces the skin's own sheen (which floods any flat face turned to the sun) with one
      // vertical band per model, where the sun's highlight would sit on a can of the same width.
      outgoingLight = smashFestSkin(outgoingLight, diffuseColor.rgb, normal, normalize(vViewPosition),
        sfLight, viewMatrix[1].xyz, sfShadeColor, clamp((sfLocalY - sfHeight.x) * sfHeight.y, 0.0, 1.0), sfLighting, sfFinish,
        1.0 - sfStreak.x);
      if (sfStreak.x > 0.0) {
        vec3 sfView = normalize(vViewPosition);
        vec3 sfHalfway = normalize(sfLight + sfView);
        // As in the game's recording: no painted-on line, but the soft light of a sunny cylinder. A broad bright
        // zone a little right of centre (towards the sun) that brightens the surface's own colour, fading
        // smoothly into gently darker sides.
        float sfAt = clamp(sfHalfway.x / max(length(sfHalfway.xz), 1e-3) + 0.2, -0.7, 0.7);
        float sfU = clamp(sfAcross / sfHalf, -1.0, 1.0);
        float sfD = (sfU - sfAt) / sfStreak.z;
        float sfSide = 1.0 - smoothstep(0.55, 0.9, abs(normal.y));
        float sfLit = smoothstep(-0.15, 0.35, dot(normal, sfLight));
        float sfBright = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float sfAway = sfU < sfAt ? 1.0 : 0.75;
        outgoingLight *= 1.0 - min(0.8, sfStreak.w * (1.0 + 0.5 * sfBright) * sfAway) * pow(abs(sfU), 2.5);
        float sfLobe = exp(-sfD * sfD) * sfStreak.y * sfSide * sfLit;
        // Mostly a lift of the surface's own colour (blue stays blue), with only a little white at the very top.
        outgoingLight *= 1.0 + sfLobe * 0.32 * mix(1.0, 0.4, sfBright);
        outgoingLight += mix(diffuseColor.rgb, vec3(1.0), 0.5) * sfLobe * sfLobe * 0.06;
      }
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'smashfest-reskin-v10';
  return material;
}

const originalMesh = new WeakMap();
const trackedRoots = new WeakMap();
let activeLooks = new Map();
let globalLighting = {};
const materialCaches = new Map();

export const reskinKey = asset => asset.original ? `type-${asset.type}` : asset.key;
export const getModelEdits = key => activeLooks.get(key)?.model ?? originalModelEdits;
export const getReskin = key => activeLooks.get(key)?.skin ?? (Object.keys(globalLighting).length ? normalizeSkin(globalLighting) : null);

// A record can be repainted without changing its geometry, collider or animation.
export function paintReskin(root, skin, cache = new Map(), model = originalModelEdits) {
  const appearance = skin ?? (model.roughness !== null || model.metalness !== null ? neutralSkin : null);
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    let original = originalMesh.get(mesh);
    if (!original && !appearance) return;
    if (!original) {
      original = { material: mesh.material, castShadow: mesh.castShadow };
      originalMesh.set(mesh, original);
    }
    const paint = source => {
      if (!appearance || !source.isMeshStandardMaterial) return source;
      if (!cache.has(source)) cache.set(source, new Map());
      const byGeometry = cache.get(source);
      let material = byGeometry.get(mesh.geometry);
      const physical = !!source.isMeshPhysicalMaterial || appearance.coat > 0;
      if (!material || !!material.isMeshPhysicalMaterial !== physical) {
        material?.dispose();
        material = skinMaterial(source, mesh.geometry, physical);
        byGeometry.set(mesh.geometry, material);
      }
      material.metalness = model.metalness ?? source.metalness;
      material.roughness = model.roughness ?? source.roughness;
      if (physical) {
        material.clearcoat = appearance.coat ?? source.clearcoat ?? 0;
        material.clearcoatRoughness = appearance.coat > 0 ? .085 + .58 * appearance.size ** 1.35 : source.clearcoatRoughness;
      }
      setSkinParameters(material, appearance);
      return material;
    };
    mesh.material = Array.isArray(original.material) ? original.material.map(paint) : paint(original.material);
    mesh.castShadow = original.castShadow && (skin?.shadow ?? true);
  });
}

const neutralSkin = { ...skinDefaults, shadowOpacity: 0 };

export function disposeReskinCache(cache) {
  for (const geometries of cache.values()) for (const material of geometries.values()) material.dispose();
  cache.clear();
}

// ----- The game look: a lacquer streak on every model in play (targets, blocker, table, cannon, ball; not the
// beach scenery), lit from the game's own key light so the streak sits where the sun would put it. A look made
// in the Workshop (one model's, or the one shared by all) replaces the game look's layers, but in the game it is
// lit from the same sun. tuning.sheen* drive it (Tuning tab → Light and scene → Highlight streak).
const gameLight = { azimuth: skinDefaults.azimuth, elevation: skinDefaults.elevation };
// The table's long rounded front edge would catch the streak along its whole length and wash out.
const noGameLook = new Set(['scenery', 'table']);
export function setGameLight(direction) {
  const d = direction.clone().normalize();
  gameLight.azimuth = (Math.atan2(d.x, d.z) * 180 / Math.PI + 360) % 360;
  gameLight.elevation = Math.asin(Math.max(-1, Math.min(1, d.y))) * 180 / Math.PI;
}
function litByGame(skin) {
  return { ...skin, azimuth: (gameLight.azimuth + tuning.sheenTurn + 360) % 360,
    elevation: Math.max(0, Math.min(90, gameLight.elevation + tuning.sheenRaise)) };
}
function gameLook() {
  if (!(tuning.sheenShine > 0) && !(tuning.sheenRim > 0) && !(tuning.sheenShade > 0) && !(tuning.sheenEdge > 0)) return null;
  return {
    ...skinDefaults, base: true, tint: '#ffffff', shadow: false, bloom: false, coat: 0, lacquer: 1,
    streak: { shine: tuning.sheenShine, size: tuning.sheenSize, edge: tuning.sheenEdge }, specular: false,
    rim: tuning.sheenRim > 0, rimLight: tuning.sheenRim, rimPower: 3,
    gradient: tuning.sheenShade > 0, shade: tuning.sheenShade, shadeTint: '#8f8aa8',
  };
}
// The look a model wears in the game.
// A Workshop look keeps its colours, shading and rim, but its sheen becomes the game's one vertical streak: the
// Workshop sheen and clear coat light a whole flat face at once (a square can's side turned near the sun went
// fully white), so in play they give way to the band.
function playLook(key) {
  if (noGameLook.has(key)) return getReskin(key);
  const own = getReskin(key);
  const look = gameLook();
  if (!own) return look && litByGame(look);
  return litByGame(own.specular && look ? { ...own, specular: false, coat: 0, lacquer: 1, streak: look.streak } : own);
}
// Repaints every model in play after a Tuning change to the streak or the light.
export function refreshGameLook(scene) {
  scene.traverse(view => {
    const key = view.userData.reskinKey;
    if (key && !view.userData.reskinFading) refreshReskin(view, key);
  });
}

export function refreshReskin(view, key) {
  const model = getModelEdits(key);
  const slot = trackedRoots.get(view);
  if (slot) {
    slot.position.fromArray(model.position);
    slot.rotation.set(...model.rotation);
    slot.scale.fromArray(model.scale);
  }
  const skin = playLook(key);
  let cache = materialCaches.get(key);
  if (!cache && (skin || model !== originalModelEdits)) materialCaches.set(key, cache = new Map());
  if (cache) paintReskin(view, skin, cache, model);
}

export function trackReskin(view, key, slot) {
  view.userData.reskinKey = key;
  if (slot) trackedRoots.set(view, slot);
  refreshReskin(view, key);
  return view;
}

export function setGameReskins(scene, rows, shared) {
  const nextLighting = lightingPatch(shared?.lighting);
  const lightingChanged = JSON.stringify(globalLighting) !== JSON.stringify(nextLighting);
  const next = new Map(rows.map(row => [row.id, {
    skin: normalizeSkin({ ...row.skin, ...nextLighting,
      ...Object.fromEntries(lightingFields.filter(name => shared?.fields?.[name] &&
        row.lightingOverrides?.[name]?.revision === shared.fields[name])
        .map(name => [name, row.lightingOverrides[name].value])) }),
    model: normalizeModelEdits(row.model),
  }]));
  const previous = activeLooks;
  globalLighting = nextLighting;
  activeLooks = next;
  const keys = new Set([...previous.keys(), ...next.keys(), ...materialCaches.keys()]);
  scene.traverse(view => { if (view.userData.reskinKey) keys.add(view.userData.reskinKey); });
  const changed = new Set([...keys].filter(key => lightingChanged || JSON.stringify(previous.get(key)) !== JSON.stringify(next.get(key))));
  if (!changed.size) return;
  const oldCaches = [...changed].map(key => materialCaches.get(key)).filter(Boolean);
  for (const key of changed) materialCaches.set(key, new Map());
  scene.traverse(view => {
    const key = view.userData.reskinKey;
    if (changed.has(key) && !view.userData.reskinFading) refreshReskin(view, key);
  });
  for (const cache of oldCaches) disposeReskinCache(cache);
  for (const key of changed) if (!playLook(key)) materialCaches.delete(key);
}
