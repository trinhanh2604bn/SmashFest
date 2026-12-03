import { DataTexture, EquirectangularReflectionMapping, LinearFilter, LinearSRGBColorSpace } from 'three';
import studioHDR from '../models/studio_small_03_1k.hdr?url';
import { cameraRanges, studioRanges } from './asset-edit.js';
import { onLanguage, tx } from './i18n.js';

export const studioRigs = {
  original: { key: 2.5, fill: 1.6, color: '#fff2cf' },
  soft: { key: 1.9, fill: 2, color: '#fff9ef', position: [-3, 7, 6] },
  daylight: { key: 3.25, fill: 1.15, color: '#ffe0ad', position: [-5, 8, 3] },
  rim: { key: 3.2, fill: .8, color: '#c1deff', position: [4, 5, -5] },
};
const defaults = { rig: 'original', environment: 'original', key: 2.5, fill: 1.6, reflection: 1 };
const cameraDefaults = { orbit: 1, zoom: 1, fov: 39 };
const labels = {
  key: ['Cường độ đèn chính', 'Key light intensity'],
  fill: ['Cường độ đèn phụ', 'Fill light intensity'],
  reflection: ['Cường độ phản chiếu', 'Reflection intensity'],
  orbit: ['Độ nhạy xoay', 'Orbit sensitivity'],
  zoom: ['Độ nhạy thu phóng', 'Zoom sensitivity'],
  fov: ['Góc mở camera', 'Field of view'],
};
const get = id => document.getElementById('asset-' + id);

async function decodeHDR(buffer) {
  // Bound allocation before decode. 2K–4K reflections are enough in this preview.
  const header = new TextDecoder().decode(buffer.slice(0, 4096));
  const dimensions = header.match(/^-Y (\d+) \+X (\d+)\r?$/m);
  if (!dimensions || +dimensions[1] < 1 || +dimensions[2] < 1 || +dimensions[1] > 2048 || +dimensions[2] > 4096)
    throw new Error('Unsupported HDRI dimensions');
  const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
  const { data, width, height, type } = new HDRLoader().parse(buffer);
  const texture = new DataTexture(data, width, height, undefined, type);
  texture.mapping = EquirectangularReflectionMapping;
  texture.colorSpace = LinearSRGBColorSpace;
  texture.minFilter = texture.magFilter = LinearFilter;
  texture.flipY = true;
  texture.needsUpdate = true;
  return texture;
}

export function createAssetStudio(onLighting, onCamera) {
  let lighting = { ...defaults }, camera = { ...cameraDefaults };
  let studioTexture, customTexture, textureJob = 0;
  let message = ['', ''];
  const rig = get('light-rig'), environment = get('environment');
  const options = new Map();
  const redraw = () => {
    rig.value = lighting.rig;
    environment.value = lighting.environment;
    for (const [key, { range, caption }] of options) {
      const value = lighting[key] ?? camera[key];
      range.value = value;
      const name = tx(...labels[key]);
      range.setAttribute('aria-label', name);
      caption.textContent = name + ' · ' + (key === 'fov' ? value + '°' : value.toFixed(2));
    }
    get('studio-status').textContent = tx(...message);
  };
  function note(vi, en) {
    message = [vi, en];
    redraw();
  }
  function editLight(update) {
    if (update.rig) {
      const { key, fill } = studioRigs[update.rig];
      update = { key, fill, ...update };
    }
    lighting = { ...lighting, ...update };
    redraw();
    onLighting(update);
  }
  function editCamera(update) {
    camera = { ...camera, ...update };
    redraw();
    onCamera(camera);
  }
  function addRanges(ranges, container, edit) {
    for (const [key, [min, max]] of Object.entries(ranges)) {
      const field = document.createElement('label');
      const range = document.createElement('input'), caption = document.createElement('span');
      range.id = 'asset-studio-' + key;
      range.type = 'range'; range.min = min; range.max = max;
      range.step = key === 'fov' ? 1 : .01;
      range.oninput = () => edit({ [key]: Number(range.value) });
      field.append(caption, range);
      get(container).append(field);
      options.set(key, { range, caption });
    }
  }
  addRanges(studioRanges, 'studio-sliders', editLight);
  addRanges(cameraRanges, 'camera-sliders', editCamera);
  rig.onchange = () => editLight({ rig: rig.value });
  environment.onchange = async () => {
    const name = environment.value, token = ++textureJob;
    if (name !== 'studio' || studioTexture) {
      editLight({ environment: name });
      note('', '');
      return;
    }
    note('Đang tải HDRI Studio Small 03…', 'Loading Studio Small 03 HDRI…');
    try {
      const response = await fetch(studioHDR);
      if (!response.ok) throw new Error('Could not load studio HDRI');
      const buffer = studioHDR.endsWith('.json')
        ? Uint8Array.from(atob(await response.json()), ch => ch.charCodeAt(0)).buffer
        : await response.arrayBuffer();
      const texture = await decodeHDR(buffer);
      if (token !== textureJob) { texture.dispose(); return; }
      studioTexture = texture;
      editLight({ environment: name });
      note('Đã bật HDRI Studio Small 03 (CC0).', 'Studio Small 03 HDRI active (CC0).');
    } catch {
      if (token === textureJob) note('Không tải được HDRI studio.', 'Could not load the studio HDRI.');
    }
  };
  get('hdr-load').onclick = () => get('hdr-file').click();
  get('hdr-file').onchange = async ({ target }) => {
    const file = target.files[0];
    target.value = '';
    if (!file) return;
    const token = ++textureJob;
    if (file.size > 40 * 1024 * 1024) {
      note('Chọn HDRI tối đa 40 MB.', 'Choose an HDRI up to 40 MB.');
      return;
    }
    note('Đang đọc HDRI…', 'Reading HDRI…');
    try {
      const texture = await decodeHDR(await file.arrayBuffer());
      if (token !== textureJob) { texture.dispose(); return; }
      customTexture?.dispose();
      customTexture = texture;
      let option = environment.querySelector('[value="custom"]');
      if (!option) environment.append(option = new Option('', 'custom'));
      option.textContent = file.name;
      editLight({ environment: 'custom' });
      note('Đã nhập môi trường phản chiếu.', 'Reflection environment imported.');
    } catch {
      if (token === textureJob) note('Không đọc được HDRI .hdr. Dùng ảnh equirectangular đến 4096 × 2048.',
        'Could not read the .hdr file. Use an equirectangular image up to 4096 × 2048.');
    }
  };
  get('studio-reset').onclick = () => {
    textureJob++;
    editCamera(cameraDefaults);
    editLight(defaults);
    note('', '');
  };
  onLanguage(redraw);
  redraw();
  return {
    defaultLighting: defaults,
    getLighting: () => lighting,
    getCamera: () => camera,
    getTexture: name => name === 'studio' ? studioTexture : customTexture,
    syncModelLevels(skin) {
      lighting = { ...lighting, key: skin.keyLight, fill: skin.fillLight, reflection: skin.reflectionLight };
      redraw();
    },
    editLight,
    editCamera,
    close() { textureJob++; note('', ''); },
  };
}
