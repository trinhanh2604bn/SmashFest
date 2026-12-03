import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { z } from 'zod';

const xyz = (lo, hi) => z.array(z.number().min(lo).max(hi)).length(3);
const unit = z.number().min(0).max(1);
const coordinates = z.number().min(-.5).max(.5);
const finish = z.strictObject({
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  roughness: unit.optional(),
  metalness: unit.optional(),
});
const transform = {
  name: z.string().trim().min(1).max(60),
  position: xyz(-8, 8).optional(),
  rotation: xyz(-360, 360).describe('XYZ rotation in degrees').optional(),
  size: xyz(.005, 8).describe('Local width, height and depth scale'),
  material: finish,
};
export const videoAssetSpec = z.strictObject({
  name: z.string().trim().min(1).max(72),
  parts: z.array(z.strictObject({
    ...transform,
    shape: z.enum(['box', 'sphere', 'cylinder', 'cone', 'ring', 'lathe', 'extrusion']),
    profile: z.array(z.array(coordinates).length(2)).min(2).max(24)
      .describe('Required for lathe: nonnegative radius and Y in bottom-to-top order. Add zero-radius end points to cap it.').optional(),
    outline: z.array(z.array(coordinates).length(2)).min(3).max(24)
      .describe('Required for extrusion: simple closed XY silhouette in outline order, with no repeated end point.').optional(),
  })).min(1).max(18),
});

function makeGeometry(part) {
  switch (part.shape) {
    case 'box': return new RoundedBoxGeometry(1, 1, 1, 2, .045);
    case 'sphere': return new T.SphereGeometry(.5, 24, 16);
    case 'cylinder': return new T.CylinderGeometry(.5, .5, 1, 28);
    case 'cone': return new T.ConeGeometry(.5, 1, 28);
    case 'ring': return new T.TorusGeometry(.36, .14, 12, 28);
    case 'lathe': {
      if (!part.profile?.some(([r]) => r > 0) ||
          part.profile.some(([r, y], index) => r < 0 || (index > 0 && y < part.profile[index - 1][1]))) {
        throw new Error(`Invalid lathe profile for "${part.name}"`);
      }
      return new T.LatheGeometry(part.profile.map(point => new T.Vector2(...point)), 32);
    }
    case 'extrusion': {
      if (!part.outline) throw new Error(`Missing outline for "${part.name}"`);
      const shape = new T.Shape(part.outline.map(point => new T.Vector2(...point)));
      shape.closePath();
      if (Math.abs(T.ShapeUtils.area(shape.getPoints())) < .0001) throw new Error(`Invalid outline for "${part.name}"`);
      return new T.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false }).translate(0, 0, -.5);
    }
  }
}

// GLTFExporter r180 reads its output Blob through FileReader. The MCP process has no browser DOM.
if (!globalThis.FileReader) {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then(result => {
        this.result = result;
        this.onloadend?.();
      });
    }
  };
}

export async function buildVideoAssetGlb(spec) {
  const asset = videoAssetSpec.parse(spec);
  const model = new T.Group();
  model.name = asset.name;
  try {
    for (const part of asset.parts) {
      const geometry = makeGeometry(part);
      const mesh = new T.Mesh(geometry, new T.MeshStandardMaterial({ roughness: .55, metalness: 0, ...part.material }));
      mesh.name = part.name;
      if (part.position) mesh.position.set(...part.position);
      if (part.rotation) mesh.rotation.set(...part.rotation.map(T.MathUtils.degToRad));
      mesh.scale.set(...part.size);
      model.add(mesh);
    }
    const box = new T.Box3().setFromObject(model);
    const size = box.getSize(new T.Vector3()).toArray().map(n => Math.round(n * 1000) / 1000);
    const glb = Buffer.from(await new GLTFExporter().parseAsync(model, { binary: true }));
    return { glb, name: asset.name, parts: asset.parts.length, bounds: size };
  } finally {
    for (const part of model.children) {
      part.geometry.dispose();
      part.material.dispose();
    }
  }
}
