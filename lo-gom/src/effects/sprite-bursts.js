// A small Unity-style particle engine for one-shot bursts: every particle is a camera-facing sprite (or a
// stretched billboard along its flight), flies ballistically and follows its system's size, colour and alpha
// curves. One instanced quad batch per texture keeps a burst of a few hundred sprites to a handful of draws.
// Used by the jam jar burst (jam-splash.js), the cannon's muzzle fire (cannon-fire.js) and the sand puff
// (ground-dust.js). Each burst can take a live look: speed (time scale), glow (alpha), and a tint (hue in degrees
// mixed in by `tint`, 0 = as built), read every frame so the Tuning tab's sliders show at once.
import {
  AdditiveBlending, Color, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4,
  NormalBlending, PlaneGeometry, ShaderMaterial, SRGBColorSpace, TextureLoader, Vector3,
} from 'three';

export const unit = .706;
const gravity = 9.81;
const capacity = 640;
export const random = (min, max) => min + Math.random() * (max - min);
export const count = (min, max) => Math.round(random(min, max));
// n particles times an Amount slider; a fraction left over becomes one more particle that often.
export const amount = (n, factor = 1) => {
  if (n <= 1) return factor > 0 ? n : 0;   // a single sprite (the jam splat) stays as long as the effect is on
  const x = n * Math.max(0, factor); return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0); };
export const srgb = (r, g, b) => new Color().setRGB(r, g, b, SRGBColorSpace);

const vertexShader = /* glsl */`
  attribute vec3 iCenter;
  attribute vec3 iVelocity;
  attribute vec4 iShape;   // width, height, rotation, stretch (0: plain billboard; else length scale)
  attribute vec4 iColor;
  uniform float velocityScale;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vUv = uv;
    vColor = iColor;
    vec4 center = modelViewMatrix * vec4(iCenter, 1.0);
    vec2 corner = position.xy;
    if (iShape.w > 0.0) {
      // Stretched billboard: the sprite's length follows its flight on screen (Unity: size * lengthScale + speed * velocityScale).
      vec3 flight = (modelViewMatrix * vec4(iVelocity, 0.0)).xyz;
      vec2 along = length(flight.xy) > 1e-5 ? normalize(flight.xy) : vec2(0.0, 1.0);
      vec2 across = vec2(along.y, -along.x);
      float stretched = iShape.x * iShape.w + length(iVelocity) * velocityScale;
      center.xy += across * corner.x * iShape.x + along * corner.y * stretched;
    } else {
      float s = sin(iShape.z), c = cos(iShape.z);
      vec2 size = corner * iShape.xy;
      center.xy += vec2(c * size.x - s * size.y, s * size.x + c * size.y);
    }
    gl_Position = projectionMatrix * center;
  }`;
const fragmentShader = /* glsl */`
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec4 vColor;
  void main() {
    vec4 texel = texture2D(map, vUv);
    gl_FragColor = vec4(texel.rgb * vColor.rgb, texel.a * vColor.a);
    if (gl_FragColor.a < .003) discard;
    #include <colorspace_fragment>
  }`;

// Piecewise-linear curve through [time, value] keys (times 0–1), like a Unity curve or gradient.
function curve(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i];
      return a + (b - a) * (t - t0) / Math.max(1e-6, t1 - t0);
    }
  }
  return keys[keys.length - 1][1];
}
const tint = new Color();
function gradient(keys, t, out) {
  if (t <= keys[0][0]) return out.copy(keys[0][1]);
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const [t0, a] = keys[i - 1], [t1, b] = keys[i];
      return out.copy(a).lerp(b, (t - t0) / Math.max(1e-6, t1 - t0));
    }
  }
  return out.copy(keys[keys.length - 1][1]);
}

export function createSpriteBursts(scene) {
  const loader = new TextureLoader();
  const geometry = new PlaneGeometry(1, 1);
  const layers = new Map();
  const bursts = [];
  const identity = new Matrix4();

  // One instanced batch per texture and blend; created on first use. depthTest lets nearer models hide the sprites.
  function layer(url, { additive = false, velocityScale = .05, order = 9, depthTest = false } = {}) {
    const key = `${url}|${additive}|${velocityScale}|${order}|${depthTest}`;
    let entry = layers.get(key);
    if (entry) return entry;
    const map = loader.load(url, texture => { entry.aspect = texture.image.width / texture.image.height; });
    map.colorSpace = SRGBColorSpace;
    const material = new ShaderMaterial({
      uniforms: { map: { value: map }, velocityScale: { value: velocityScale } },
      vertexShader, fragmentShader, transparent: true, depthWrite: false, depthTest, side: DoubleSide,
      blending: additive ? AdditiveBlending : NormalBlending,
    });
    const instanced = geometry.clone();
    const attribute = (name, size) => {
      const value = new InstancedBufferAttribute(new Float32Array(capacity * size), size);
      value.setUsage(DynamicDrawUsage);
      instanced.setAttribute(name, value);
      return value;
    };
    const mesh = new InstancedMesh(instanced, material, capacity);
    for (let i = 0; i < capacity; i++) mesh.setMatrixAt(i, identity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    scene.add(mesh);
    entry = { mesh, map, material, aspect: 1, used: 0,
      center: attribute('iCenter', 3), velocity: attribute('iVelocity', 3), shape: attribute('iShape', 4), color: attribute('iColor', 4) };
    layers.set(key, entry);
    return entry;
  }

  // A direction inside a cone of half-angle `angle` around +z, the cone turned `tip` degrees about x.
  function cone(angle, tip) {
    const spread = Math.acos(1 - Math.random() * (1 - Math.cos(angle * Math.PI / 180)));
    const around = random(0, Math.PI * 2);
    const local = [Math.sin(spread) * Math.cos(around), Math.sin(spread) * Math.sin(around), Math.cos(spread)];
    const a = tip * Math.PI / 180;
    return [local[0], local[1] * Math.cos(a) - local[2] * Math.sin(a), local[1] * Math.sin(a) + local[2] * Math.cos(a)];
  }

  // Emits n particles of a system. basis: world vectors for the system's local x, y and z; scale: metres per unit.
  // Shape: ring (radius in the xy plane, flung outward; flat: in the xz plane, no speed) with band (the outer share
  // of the radius it emits from) and arc (degrees); sphere (radius, the half above xz); or cone [angle, tip] with an
  // optional radius. Motion: speed, velocity [[x], [y], [z]], gravity, life and size ([min, max]); y offset; spin.
  // Look: a fixed colour and alpha with a named fade (kind), or colorKeys / alphaKeys / sizeKeys curves.
  function emit(list, spec, origin, basis, scale, n) {
    const toWorld = (x, y, z) => new Vector3()
      .addScaledVector(basis.x, x).addScaledVector(basis.y, y).addScaledVector(basis.z, z);
    for (let i = 0; i < n; i++) {
      let px = 0, py = 0, pz = 0, dx = 0, dy = 0, dz = 0;
      if (spec.ring !== undefined) {
        const angle = random(0, (spec.arc ?? 360) * Math.PI / 180), c = Math.cos(angle), s = Math.sin(angle);
        const r = spec.ring * (spec.band ? 1 - spec.band * Math.random() : 1);
        if (spec.flat) { px = c * r; pz = s * r; } else { px = c * r; py = s * r; dx = c; dy = s; }
      } else if (spec.sphere) {
        // A hemisphere above the xz plane (Unity's sphere shape with a 180° arc): positions only.
        const u = random(-1, 1), a = random(0, Math.PI), r = spec.sphere * Math.cbrt(Math.random()), q = Math.sqrt(1 - u * u);
        px = r * q * Math.cos(a); py = r * q * Math.sin(a); pz = r * u;
      } else if (spec.cone) {
        [dx, dy, dz] = cone(spec.cone[0], spec.cone[1]);
        const r = (spec.radius ?? 0) * Math.sqrt(Math.random());
        px = dx * r; py = dy * r; pz = dz * r;
      }
      const speed = random(...(spec.speed ?? [0, 0]));
      // Unity's velocity over lifetime with constant random ranges per axis, added to the start speed.
      const [vx, vy, vz] = spec.velocity ? spec.velocity.map(range => random(...range)) : [0, 0, 0];
      list.push({
        spec,
        p: toWorld(px, py + (spec.y ?? 0), pz).multiplyScalar(scale).add(origin),
        v: toWorld(dx * speed + vx, dy * speed + vy, dz * speed + vz).multiplyScalar(scale),
        delay: spec.delay ?? 0, life: random(...spec.life), size: random(...spec.size) * scale,
        gravity: random(...(spec.gravity ?? [0, 0])) * gravity * scale,
        rotation: spec.spin ? random(0, Math.PI * 2) : 0,
        spin: spec.spin ? random(spec.spin[0], spec.spin[1]) * (Math.random() < .5 ? -1 : 1) : 0,
        layer: spec.pick ? spec.pick() : spec.layer,
      });
    }
  }

  // look: () => ({ speed, glow, hue, tint }), read each frame; omitted = as built.
  function add(particles, time, look = null) {
    bursts.push({ time, particles, look });
    if (bursts.length > 16) bursts.shift();
  }

  const position = new Vector3();
  const velocity = new Vector3();
  const mixed = new Color();
  const tintColor = new Color();
  function draw(time) {
    for (const entry of layers.values()) entry.used = 0;
    for (let b = bursts.length - 1; b >= 0; b--) {
      const burst = bursts[b];
      const look = burst.look?.() ?? null;
      const speed = look?.speed ?? 1, glow = look?.glow ?? 1, tintMix = look?.tint ?? 0;
      if (tintMix > 0) tintColor.setHSL(((look.hue ?? 0) % 360) / 360, 1, .6, SRGBColorSpace);
      let alive = false;
      for (const particle of burst.particles) {
        const t = (time - burst.time) * speed - particle.delay;
        if (t < 0) { alive = true; continue; }
        const age = t / particle.life;
        if (age >= 1) continue;
        alive = true;
        const { spec } = particle;
        let size = particle.size, alpha = spec.alpha ?? 1;
        switch (spec.kind) {
          case 'splat': size *= .5 + .5 * age; alpha *= age < .5 ? 1 : (1 - age) / .5; break;
          case 'shrink': size *= 1 - age; alpha *= age < .5 ? 1 : (1 - age) / .5; break;
          case 'drop': size *= age < .77 ? 1 - .75 * age / .77 : .25 * (1 - age) / .23; alpha *= age < .5 ? 1 : (1 - age) / .5; break;
          case 'glass': size *= age < .7 ? 1 : (1 - age) / .3; alpha *= age < .5 ? 1 : (1 - age) / .5; break;
          case 'smoke': size *= age * (2 - age); alpha = age < .2 ? .314 * age / .2 : .314 * (1 - age) / .8; break;
          case 'spark': size *= 1 - age; alpha *= age < .77 ? 1 : (1 - age) / .23; break;
          default:
            if (spec.sizeKeys) size *= curve(spec.sizeKeys, age);
            if (spec.alphaKeys) alpha *= curve(spec.alphaKeys, age);
        }
        let color = spec.colorKeys ? gradient(spec.colorKeys, age, tint) : spec.color;
        if (tintMix > 0) color = mixed.copy(color).lerp(tintColor, Math.min(1, tintMix));
        alpha *= glow;
        const entry = particle.layer;
        if (entry.used >= capacity || size <= 0) continue;
        position.copy(particle.p).addScaledVector(particle.v, t);
        position.y -= .5 * particle.gravity * t * t;
        velocity.copy(particle.v);
        velocity.y -= particle.gravity * t;
        const i = entry.used++;
        entry.center.setXYZ(i, position.x, position.y, position.z);
        entry.velocity.setXYZ(i, velocity.x, velocity.y, velocity.z);
        const w = spec.stretch ? size : size * Math.min(1, entry.aspect);
        const h = spec.stretch ? size : size / Math.max(1, entry.aspect);
        entry.shape.setXYZW(i, w, h, particle.rotation + particle.spin * t, spec.stretch ?? 0);
        entry.color.setXYZW(i, color.r, color.g, color.b, Math.min(2, Math.max(0, alpha)));
      }
      if (!alive) bursts.splice(b, 1);
    }
    for (const entry of layers.values()) {
      entry.mesh.count = entry.used;
      if (!entry.used) continue;
      for (const name of ['center', 'velocity', 'shape', 'color']) {
        entry[name].clearUpdateRanges();
        entry[name].addUpdateRange(0, entry.used * entry[name].itemSize);
        entry[name].needsUpdate = true;
      }
    }
  }

  function clear() {
    bursts.length = 0;
    for (const entry of layers.values()) entry.mesh.count = 0;
  }

  function dispose() {
    clear();
    for (const entry of layers.values()) {
      entry.mesh.removeFromParent();
      entry.mesh.geometry.dispose();
      entry.material.dispose();
      entry.map.dispose();
    }
    layers.clear();
    geometry.dispose();
  }

  return { layer, emit, add, draw, clear, dispose };
}
