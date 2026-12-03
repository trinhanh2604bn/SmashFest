import { copyText, saveFile } from './files.js';
import { applyStatic, onLanguage, tx } from './i18n.js';
import { getReskin, layers, normalizeSkin, skinDefaults, skinGLSL, skinPresets } from '../reskins.js';

const layerLabels = [
  ['Màu nền', 'Base color'], ['Chuyển sắc', 'Gradient'], ['Phản sáng', 'Specular'],
  ['Viền sáng', 'Rim light'], ['Đổ bóng', 'Shadow'], ['Glow', 'Glow'],
];
const materialFields = [
  ['tint', 'Màu phủ', 'Color tint'], ['shadeTint', 'Màu tối', 'Shade tint'],
  ['shade', 'Độ tối', 'Shade darkness', 0, 1, .01],
  ['glow', 'Cường độ glow', 'Glow strength', 0, 1, .01],
];
const finishFields = [
  ['coat', 'Độ bóng lớp phủ', 'Coat gloss', 0, 1, .01],
  ['size', 'Độ rộng vệt sáng', 'Highlight width', 0, 1, .01],
  ['shine', 'Cường độ vệt sáng', 'Highlight intensity', 0, 1.5, .01],
];
const lightingFields = [
  ['azimuth', 'Hướng ngang', 'Azimuth', 0, 360, 1],
  ['elevation', 'Góc cao', 'Elevation', 0, 90, 1],
  ['rimLight', 'Độ sáng viền', 'Rim intensity', 0, 1.5, .01],
  ['rimPower', 'Độ mảnh viền', 'Rim falloff', 1, 8, .1],
  ['shadowOpacity', 'Độ đậm của bóng', 'Shadow opacity', 0, 1, .01],
];
const presetLabels = {
  glazed: ['Gốm bóng', 'Glazed ceramic'], jelly: ['Kẹo dẻo', 'Candy jelly'],
  plastic: ['Nhựa bóng', 'Glossy plastic'], clay: ['Đất sét mờ', 'Matte clay'], metal: ['Kim loại', 'Metal'],
};
const get = id => document.getElementById(id);
const el = (tag, parent, className) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  parent.append(node);
  return node;
};
function label(node, vi, en) {
  node.textContent = vi;
  node.dataset.en = en;
  return node;
}

export function createReskinControls({ onPreview, onEdit, selectAsset, isKnownAsset, getGameLightAngles, getSavedSkin, report }) {
  const panel = get('asset-reskin');
  const finish = get('asset-finish-controls');
  const controls = get('reskin-controls');
  const fileTools = get('reskin-file-tools');
  const drafts = new Map();
  const fields = new Map();
  const outputs = new Map();
  const presets = new Map();
  const customKey = Symbol('custom model');
  let key = null;
  let selectedPreset = '';
  const scene = { background: '#284452', rotation: false };
  const lookupSkin = () => drafts.get(key) ?? getSavedSkin(key) ?? getReskin(key);
  const draft = () => lookupSkin() ?? skinDefaults;
  const preview = () => onPreview(key && (lookupSkin() ?? (isKnownAsset(key) ? skinDefaults : null)), scene);

  function button(parent, vi, en, action) {
    const control = label(el('button', parent, 'button'), vi, en);
    control.type = 'button';
    control.onclick = action;
    return control;
  }
  function details(parent, vi, en) {
    const node = el('details', parent, 'reskin-advanced workshop-disclosure');
    label(el('summary', node), vi, en);
    return node;
  }
  function redraw() {
    const hasAsset = key !== null;
    const canSave = hasAsset && isKnownAsset(key);
    panel.hidden = finish.hidden = !hasAsset;
    fileTools.hidden = !canSave;
    if (!hasAsset) return;
    const skin = draft();
    for (const [name, control] of presets) control.setAttribute('aria-pressed', String(name === selectedPreset));
    for (const [name, field] of fields) {
      if (field.type === 'checkbox') field.checked = name === 'rotation' ? scene.rotation : skin[name];
      else field.value = name === 'background' ? scene.background : skin[name] ?? 0;
      if (outputs.has(name)) {
        const unit = ['azimuth', 'elevation'].includes(name) ? '°' : name === 'rimPower' ? '' : '%';
        const value = unit === '%' ? Math.round(Number(field.value) * 100) : field.value;
        outputs.get(name).value = skin[name] === null ? tx('Gốc', 'Original') : value + unit;
      }
    }
  }
  function edit(updates, preset = '') {
    if (!key) return;
    const previous = draft();
    if (preset || Object.keys(updates).some(name => updates[name] !== previous[name] && !['azimuth', 'elevation', 'tint'].includes(name))) selectedPreset = preset;
    drafts.set(key, normalizeSkin({ ...previous, ...updates }));
    redraw();
    preview();
    onEdit();
  }
  function addToggle(parent, name, vi, en) {
    const wrapper = el('label', parent, 'check-inline');
    const input = el('input', wrapper);
    input.type = 'checkbox';
    input.dataset.reskinField = name;
    label(el('span', wrapper), vi, en);
    fields.set(name, input);
    input.onchange = () => {
      if (name === 'rotation') {
        scene.rotation = input.checked;
        preview();
      } else edit({ [name]: input.checked });
    };
  }
  const presetBar = el('div', finish, 'finish-presets');
  for (const [name, names] of Object.entries(presetLabels)) {
    const control = button(presetBar, ...names, () => edit({
      gradient: false, specular: false, rim: false, bloom: false, glow: skinDefaults.glow,
      rimPower: skinDefaults.rimPower, rimLight: skinDefaults.rimLight, shade: skinDefaults.shade,
      ...skinPresets[name],
    }, name));
    control.dataset.finish = name;
    presets.set(name, control);
  }
  addFields(finish, finishFields, 'finish-sliders');
  const finishActions = el('div', finish, 'toolbar finish-actions');
  addToggle(finishActions, 'specular', 'Vệt sáng cách điệu', 'Stylized highlight');
  const match = button(finishActions, 'Lấy hướng đèn game', 'Match game light angle', () => edit({ ...getGameLightAngles(), specular: true }));
  match.id = 'asset-match-light';
  const lighting = details(finish, 'Hướng đèn, viền và bóng đổ', 'Light direction, rim and shadows');
  addFields(lighting, lightingFields);
  const lightOptions = el('div', lighting, 'toolbar');
  addToggle(lightOptions, 'rim', ...layerLabels[layers.indexOf('rim')]);
  addToggle(lightOptions, 'shadow', ...layerLabels[layers.indexOf('shadow')]);
  addToggle(lightOptions, 'rotation', 'Tự xoay', 'Auto-rotate');
  addField(lighting, ['background', 'Nền xem trước', 'Preview background'], 'workshop-field');

  const basic = el('div', controls, 'reskin-toolbar');
  addField(basic, materialFields[0], 'workshop-field');

  const layerGroup = el('div', controls);
  const layerHeading = el('div', layerGroup, 'reskin-layer-heading');
  label(el('h3', layerHeading, 'group-title'), 'Lớp hiệu ứng', 'Effect layers');
  const colorLayers = ['base', 'gradient', 'bloom'];
  button(layerHeading, 'Bật/tắt cả ba', 'Toggle all three', () => {
    const enabled = colorLayers.some(name => !draft()[name]);
    edit(Object.fromEntries(colorLayers.map(name => [name, enabled])));
  });
  const toggles = el('div', layerGroup, 'reskin-layers');
  for (const name of colorLayers) addToggle(toggles, name, ...layerLabels[layers.indexOf(name)]);

  function addField(parent, [name, vi, en, min, max, step], className) {
    const wrapper = el('label', parent, className);
    label(el('span', wrapper), vi, en);
    const input = el('input', wrapper);
    input.dataset.reskinField = name;
    fields.set(name, input);
    input.type = min === undefined ? 'color' : 'range';
    if (min !== undefined) {
      Object.assign(input, { min, max, step });
      outputs.set(name, el('output', wrapper));
    }
    input.oninput = () => {
      if (name === 'background') {
        scene.background = input.value;
        preview();
      } else {
        const updates = { [name]: min === undefined ? input.value : input.valueAsNumber };
        if (['shine', 'size', 'azimuth', 'elevation'].includes(name)) updates.specular = true;
        if (name === 'rimLight' || name === 'rimPower') updates.rim = true;
        if (name === 'shadowOpacity') updates.shadow = true;
        edit(updates);
      }
    };
  }
  function addFields(parent, definitions, className = '') {
    const grid = el('div', parent, `slider-grid ${className}`);
    for (const definition of definitions) addField(grid, definition);
  }
  const advanced = details(controls, 'Tinh chỉnh màu và glow', 'Color and glow settings');
  addFields(advanced, materialFields.slice(1));
  button(el('div', advanced, 'toolbar'), 'Đặt lại bản thử', 'Reset draft', () => {
    drafts.delete(key);
    selectedPreset = '';
    if (isKnownAsset(key)) edit(skinDefaults);
    else { redraw(); preview(); }
  });

  get('reskin-export').onclick = async () => {
    const ok = await saveFile(`${key}.reskin.json`, JSON.stringify({ version: 1, asset: key, skin: draft() }, null, 2));
    if (!ok) report('Không tải được tệp JSON.', 'Could not download the JSON file.');
  };
  get('reskin-import').onclick = () => get('reskin-file').click();
  get('reskin-file').onchange = async event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 65536) throw new Error('Reskin file is too large');
      const value = JSON.parse(await file.text());
      if (value?.version !== 1 || !isKnownAsset(value.asset) || !value.skin || typeof value.skin !== 'object') throw new Error('Invalid reskin');
      drafts.set(value.asset, normalizeSkin(value.skin));
      await selectAsset(value.asset);
      report('Đã đọc JSON. Chọn Lưu model để giữ mẫu này.', 'JSON loaded. Choose Save model to keep it.');
    } catch {
      report('Tệp JSON reskin không hợp lệ hoặc model chưa tải được.', 'Invalid reskin JSON or the model could not be loaded.');
    }
  };
  get('reskin-glsl').onclick = async () => {
    const ok = await copyText(skinGLSL) || await saveFile('smashfest-reskin.glsl', skinGLSL, 'text/plain');
    report(ok ? 'Đã xuất mã GLSL.' : 'Không xuất được GLSL.', ok ? 'GLSL exported.' : 'Could not export GLSL.');
  };
  applyStatic(finish);
  applyStatic(panel);
  onLanguage(redraw);
  return {
    getDraft: () => key ? { ...draft() } : null,
    editDraft: edit,
    select(asset, custom = false) {
      if (key === customKey) drafts.delete(customKey);
      const next = custom ? customKey : asset;
      const changed = key !== next;
      key = next;
      if (changed) selectedPreset = '';
      redraw();
      if (key) preview();
    },
    refresh() { redraw(); if (key) preview(); },
  };
}
