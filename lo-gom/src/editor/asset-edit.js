import { layers, skinPresets, skinRanges } from '../reskins.js';

export const lightRigs = ['original', 'soft', 'daylight', 'rim'];
export const studioRanges = { key: skinRanges.keyLight, fill: skinRanges.fillLight, reflection: skinRanges.reflectionLight };
export const cameraRanges = { orbit: [.25, 2.5], zoom: [.25, 2.5], fov: [22, 65] };
export const assetEditFields = {
  skin: { ...Object.fromEntries(layers.map(key => [key, 'boolean'])), ...skinRanges, tint: 'hex', shadeTint: 'hex' },
  studio: { rig: lightRigs, ...studioRanges },
  camera: cameraRanges,
};

export function validateAssetEdit(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected an object');
  const edit = {};
  for (const [group, fields] of Object.entries(value)) {
    if (!Object.hasOwn(assetEditFields, group) || !fields || typeof fields !== 'object' || Array.isArray(fields)) {
      throw new Error(`Unsupported group: ${group}`);
    }
    const changes = {};
    for (const [key, setting] of Object.entries(fields)) {
      const rule = Object.hasOwn(assetEditFields[group], key) && assetEditFields[group][key];
      const allowed = rule === 'boolean' ? typeof setting === 'boolean'
        : rule === 'hex' ? typeof setting === 'string' && /^#[0-9a-f]{6}$/i.test(setting)
        : Array.isArray(rule) && (typeof rule[0] === 'number'
          ? Number.isFinite(setting) && setting >= rule[0] && setting <= rule[1]
          : rule.includes(setting));
      if (!allowed) throw new Error(`Invalid field: ${group}.${key}`);
      changes[key] = setting;
    }
    if (Object.keys(changes).length) edit[group] = changes;
  }
  if (!Object.keys(edit).length) throw new Error('No edits');
  return edit;
}

export function assetPrompt(request, context, toolInstruction = '') {
  return [
    'Return one JSON object for the SmashFest 3D workshop. Include only the changed fields.',
    'Values in numeric arrays indicate inclusive minimum and maximum. Colors use full #RRGGBB.',
    'Supported fields: ' + JSON.stringify(assetEditFields),
    'Current preview: ' + JSON.stringify(context),
    'If skin is null in the current preview, limit edits to studio and camera. Return JSON only.',
    toolInstruction,
    'User request: ' + request,
  ].filter(Boolean).join('\n');
}

const colors = {
  'xanh la|green': '#56b468', 'xanh duong|blue': '#408cfc', 'do|red': '#ee5045',
  'vang|yellow|gold': '#ffc653', 'tim|purple': '#a475ed', 'hong|pink': '#eb76ab',
  'cam|orange': '#ff9b46', 'trang|white': '#ffffff', 'den|black': '#32363e',
};

export function suggestAssetEdit(request, canEditSkin) {
  const words = request.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');
  const has = terms => new RegExp(`\\b(${terms})\\b`).test(words);
  const skin = {}, studio = {}, camera = {};
  if (canEditSkin) {
    const preset = [['gom bong|glazed ceramic|glaze', 'glazed'], ['gom|clay|matte', 'clay'], ['kim loai|metal', 'metal'],
      ['keo deo|jelly', 'jelly'], ['nhua|plastic', 'plastic']].find(([terms]) => has(terms));
    if (preset) Object.assign(skin, { gradient: false, specular: false, rim: false, bloom: false }, skinPresets[preset[1]]);
    const tint = request.match(/#[0-9a-f]{6}\b/i)?.[0] ?? Object.entries(colors).find(([terms]) => has(terms))?.[1];
    if (tint) Object.assign(skin, { base: true, tint });
    if (has('bong nhe|soft shadow')) Object.assign(skin, { shadow: true, shadowOpacity: .22 });
    if (has('tat bong|no shadow')) skin.shadow = false;
    if (has('phat sang|glow')) Object.assign(skin, { bloom: true, glow: .6 });
    if (!preset && has('danh bong|verni|polish|clearcoat')) Object.assign(skin, { specular: true, coat: .58 });
  }
  if (has('studio|soft light|den diu')) studio.rig = 'soft';
  if (has('nang|daylight')) studio.rig = 'daylight';
  if (has('sang vien|rim lighting')) studio.rig = 'rim';
  if (has('xoay cham|slow orbit')) camera.orbit = .55;
  if (has('xoay nhanh|fast orbit')) camera.orbit = 1.65;
  if (has('goc rong|wide angle')) camera.fov = 55;
  return validateAssetEdit({ skin, studio, camera });
}
