// Model loading that works inside a locked-down page (a claude.ai Artifact): the only request is a fetch of
// the model file itself, published next to the page. The Artifact build ships models as glTF JSON with
// their binary chunk inline (scripts/artifact-page.mjs, since .glb files are not served); that JSON is
// turned back into a GLB in memory, so no data: or blob: URL is ever fetched. Textures load through image
// elements rather than fetch for the same reason.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const gltfLoader = new GLTFLoader();
gltfLoader.register(parser => {
  parser.textureLoader = new THREE.TextureLoader(parser.options.manager);
  return { name: 'image_element_textures' };
});

// glTF JSON whose first buffer is a base64 data URI -> the same model as a GLB.
function toGlb(json) {
  const uri = json.buffers?.[0]?.uri;
  let bin = new Uint8Array(0);
  if (uri?.startsWith('data:')) {
    const raw = atob(uri.slice(uri.indexOf(',') + 1));
    bin = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bin[i] = raw.charCodeAt(i);
    delete json.buffers[0].uri;
  }
  const text = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = Math.ceil(text.length / 4) * 4;
  const binLength = Math.ceil(bin.length / 4) * 4;
  const total = 20 + jsonLength + (bin.length ? 8 + binLength : 0);
  const out = new ArrayBuffer(total);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  view.setUint32(0, 0x46546c67, true); // 'glTF'
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true); // 'JSON'
  bytes.set(text, 20);
  bytes.fill(0x20, 20 + text.length, 20 + jsonLength);
  if (bin.length) {
    const at = 20 + jsonLength;
    view.setUint32(at, binLength, true);
    view.setUint32(at + 4, 0x004e4942, true); // 'BIN'
    bytes.set(bin, at + 8);
  }
  return out;
}

export async function loadGltf(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url} (${response.status})`);
  let data = await response.arrayBuffer();
  if (new TextDecoder().decode(new Uint8Array(data, 0, 4)) !== 'glTF') data = toGlb(JSON.parse(new TextDecoder().decode(data)));
  return gltfLoader.parseAsync(data, '');
}
