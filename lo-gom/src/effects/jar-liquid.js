import {
  AnimationClip, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, MathUtils,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, SphereGeometry, VectorKeyframeTrack,
} from 'three';

const dropCount = 20;
const gravity = 19;
const splashPoolSize = 6;
const tiny = .001;
export const jarLiquidExportTime = .115;

// An irregular, gently domed footprint catches light without a texture or a custom shader.
function liquidFootprint() {
  const geometry = new SphereGeometry(1, 32, 12);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const angle = Math.atan2(z, x);
    const radius = 1 + .13 * Math.sin(3 * angle + .7) + .08 * Math.cos(5 * angle - .4);
    position.setXYZ(i, x * radius, position.getY(i), z * radius);
  }
  geometry.computeVertexNormals();
  geometry.normalizeNormals();
  return geometry;
}

// A curved membrane with uneven, tapered lobes. The shading travels with the mesh in glTF.
function splashMembrane() {
  const segments = 60;
  const rings = [
    { radius: .012, shade: .70 }, { radius: .44, shade: .80 },
    { radius: .77, shade: .58 }, { radius: .92, shade: .77 }, { radius: 1, shade: 1 },
  ];
  const positions = [], colors = [], indices = [];
  rings.forEach(({ radius, shade }, ring) => {
    for (let i = 0; i < segments; i++) {
      const angle = i * Math.PI * 2 / segments;
      const crest = Math.max(0, Math.cos(angle * 8 + .65 * Math.sin(angle * 3 + .8))) ** 1.8;
      const edge = .54 + .48 * crest + .085 * Math.cos(3 * angle - .2) + .04 * Math.sin(13 * angle);
      const lift = Math.sin(angle) > 0 ? 1 : .67;
      positions.push(radius * edge * Math.cos(angle), radius * edge * Math.sin(angle) * lift,
        radius * (.20 * Math.cos(angle * 2) + .13 * Math.sin(angle * 5)));
      const wash = Math.min(1, shade + .09 * crest + .065 * Math.sin(angle * 4.0 - .3));
      colors.push(wash, wash, wash);
      if (ring) {
        const point = ring * segments + i, next = ring * segments + (i + 1) % segments;
        indices.push(point - segments, next - segments, point, next - segments, next, point);
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function dropMeshGeometry() {
  const geometry = new SphereGeometry(1, 9, 7);
  const position = geometry.getAttribute('position');
  const colors = [];
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const tapered = .91 - .23 * y;
    position.setXYZ(i, x * tapered, y, z * tapered);
    const shade = .68 + .25 * MathUtils.smoothstep(-.55 * x + .5 * y + .45 * z, -.55, .8);
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createJarLiquid() {
  const group = new Group();
  group.name = 'SmashFestJarLiquid';
  const material = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false });
  const stain = new MeshStandardMaterial({ roughness: .63, transparent: true, opacity: .38, depthWrite: false });
  const dropGeometry = dropMeshGeometry();
  const membrane = splashMembrane();
  const puddleGeometry = liquidFootprint();
  const pool = new Mesh(puddleGeometry, stain);
  pool.name = 'SmashFestLiquidPuddle';
  const landing = new Group();
  landing.name = 'SmashFestLiquidLanding';
  landing.add(pool);
  const sheet = new Mesh(membrane, material);
  sheet.name = 'SmashFestLiquidSheet';
  const crest = new Mesh(membrane, material);
  crest.name = 'SmashFestLiquidCrest';
  group.add(landing, crest, sheet);
  const spots = [
    { x: -.70, z: .27, size: .069 }, { x: .45, z: -.68, size: .052 }, { x: .82, z: .38, size: .037 },
  ].map(({ x, z, size }, i) => {
    const mesh = new Mesh(dropGeometry, stain);
    mesh.name = `SmashFestLiquidSpot${i}`;
    landing.add(mesh);
    return { mesh, x, z, size };
  });
  const drops = Array.from({ length: dropCount }, (_, i) => {
    const mesh = new Mesh(dropGeometry, material);
    const angle = i * 2.399963 + .14 * Math.sin(i * 3.4);
    const x = Math.cos(angle), z = Math.sin(angle);
    mesh.name = `SmashFestLiquidDrop${i}`;
    mesh.rotation.set(z * .68, 0, -x * .68);
    group.add(mesh);
    return { mesh, x, z, origin: .22 + (i % 4) * .077, delay: .016 + (i % 6) * .014, lift: 1.55 + (i % 8) * .44,
      speed: 1.26 + (i % 7) * .28, radius: .025 + (i % 6) * .013, linger: .015 * (i % 5) };
  });
  const meshes = [pool, sheet, crest, ...spots.map(spot => spot.mesh), ...drops.map(drop => drop.mesh)];
  const tint = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  let height = .35, duration, arrival, grounded, driftX, driftZ, leavesStain;

  function configure(startHeight, { onGround = false, directionX = .18, directionZ = -.38 } = {}) {
    height = Math.max(.01, startHeight);
    grounded = onGround;
    driftX = directionX * 1.32;
    driftZ = directionZ * 1.32;
    leavesStain = grounded || height <= .93;
    arrival = grounded ? .065 : .085;
    duration = grounded ? .43 : .48;
    const yaw = Math.atan2(driftX, Math.abs(driftZ) + .8);
    sheet.rotation.set(-.09, yaw, grounded ? -.16 : .08);
    crest.rotation.set(.16, yaw + 1.12, grounded ? .22 : -.25);
    for (const drop of drops) {
      const velocity = drop.velocity = drop.lift * (grounded ? .71 : 1);
      drop.flight = (velocity + Math.sqrt(velocity ** 2 + 2 * gravity * height)) / gravity;
      drop.end = Math.min(drop.flight, (grounded ? .27 : .31) + drop.linger);
    }
  }
  function sample(seconds) {
    const growth = leavesStain ? MathUtils.smoothstep(seconds, .12, .36) : 0;
    const offsetX = driftX * .14 * growth, offsetZ = driftZ * .14 * growth;
    const width = grounded ? .38 : .32, depth = grounded ? .28 : .22;
    pool.position.set(offsetX, 0, offsetZ);
    pool.scale.set(Math.max(tiny, width * growth), Math.max(tiny, .008 * growth), Math.max(tiny, depth * growth));
    for (let i = 0; i < spots.length; i++) {
      const { mesh, x, z, size } = spots[i];
      const spread = leavesStain ? MathUtils.smoothstep(seconds, .17 + i * .018, .32 + i * .021) : 0;
      mesh.position.set(offsetX + x * spread * width * 1.75, -.003, offsetZ + z * spread * depth * 1.7);
      mesh.scale.set(Math.max(tiny, size * spread), Math.max(tiny, .006 * spread), Math.max(tiny, size * spread * .74));
    }
    const front = MathUtils.smoothstep(seconds, 0, .072) * (1 - MathUtils.smoothstep(seconds, .115, grounded ? .235 : .28));
    const back = MathUtils.smoothstep(seconds, .016, .092) * (1 - MathUtils.smoothstep(seconds, .125, grounded ? .25 : .29));
    const burstY = Math.max(.055, height + (grounded ? .48 : .66) * seconds - 3.75 * seconds ** 2);
    sheet.position.set(driftX * seconds * .76, burstY + .08 * front, driftZ * seconds * .76);
    crest.position.set(driftX * seconds * .49, burstY + .095, driftZ * seconds * .49);
    sheet.scale.set(Math.max(tiny, (grounded ? .88 : 1.13) * front), Math.max(tiny, (grounded ? .55 : .69) * front),
      Math.max(tiny, .41 * front));
    crest.scale.set(Math.max(tiny, (grounded ? .69 : .87) * back), Math.max(tiny, (grounded ? .58 : .64) * back),
      Math.max(tiny, .35 * back));
    for (const { mesh, x, z, origin, delay, velocity, speed, radius, flight, end } of drops) {
      const t = MathUtils.clamp(seconds - delay, 0, end);
      const reach = origin + speed * t * (grounded ? 1.17 : 1);
      const size = Math.max(tiny, radius * MathUtils.smoothstep(t, 0, .045)
        * (1 - MathUtils.smoothstep(t, Math.max(0, end - .10), end)));
      mesh.position.set(x * reach + driftX * t, Math.max(.016, height + velocity * t - .5 * gravity * t * t),
        z * reach + driftZ * t);
      const elongation = 1.42 + 1.25 * Math.abs(velocity - gravity * t) / Math.max(2.5, gravity * flight - velocity);
      mesh.scale.set(size, size * elongation, size);
    }
  }
  function setColor(color, skin) {
    material.color.set(color);
    if (skin?.base) material.color.multiply(tint.set(skin.tint));
    material.color.getHSL(hsl);
    material.color.setHSL(hsl.h, Math.min(.97, hsl.s * 1.23), Math.min(.66, hsl.l + .046));
    material.color.lerp(tint.set('#ffffff'), .08);
    stain.color.copy(material.color).multiplyScalar(.62);
  }
  function makeClip() {
    const count = Math.ceil(duration * 60);
    const times = Array.from({ length: count + 1 }, (_, i) => duration * i / count);
    const records = meshes.map(mesh => ({ mesh, positions: [], scales: [] }));
    for (const time of times) {
      sample(time);
      for (const { mesh, positions, scales } of records) {
        positions.push(mesh.position.x, mesh.position.y, mesh.position.z);
        scales.push(mesh.scale.x, mesh.scale.y, mesh.scale.z);
      }
    }
    return new AnimationClip('Jar liquid splash', duration, records.flatMap(({ mesh, positions, scales }) => [
      new VectorKeyframeTrack(mesh.name + '.position', times, positions),
      new VectorKeyframeTrack(mesh.name + '.scale', times, scales),
    ]));
  }

  configure(height);
  sample(0);
  return {
    group, landing, configure, sample, setColor, makeClip,
    get duration() { return duration; },
    get arrival() { return arrival; },
    hideSmallParts() { for (const mesh of meshes) mesh.visible = mesh.scale.x > .003; },
    dispose() {
      group.removeFromParent();
      material.dispose();
      stain.dispose();
      dropGeometry.dispose();
      puddleGeometry.dispose();
      membrane.dispose();
    },
  };
}

export function createJarLiquidPool(scene) {
  const slots = [];
  const fade = .13;

  function hide(slot) {
    slot.effect.group.visible = false;
    slot.stamp = null;
    slot.anchor = slot.onLand = null;
  }
  return {
    play({ point, span, height, color, skin, anchor, now, onGround, directionX, directionZ, onLand }) {
      let slot = slots.find(candidate => candidate.stamp === null);
      if (!slot && slots.length < splashPoolSize) {
        slot = { effect: createJarLiquid() };
        slots.push(slot);
        scene.add(slot.effect.group);
      }
      slot ??= slots.reduce((oldest, next) => next.stamp < oldest.stamp ? next : oldest);
      const { effect } = slot;
      slot.stamp = now;
      slot.anchor = anchor;
      slot.onLand = onLand;
      effect.setColor(color, skin);
      effect.configure(height / span, { onGround, directionX, directionZ });
      effect.group.position.set(point.x, point.y, point.z);
      effect.group.scale.setScalar(span);
      effect.group.visible = true;
      effect.landing.position.set(0, 0, 0);
      effect.landing.quaternion.identity();
      effect.landing.scale.setScalar(1);
      effect.sample(0);
      effect.hideSmallParts();
    },
    draw(now) {
      for (const slot of slots) {
        if (slot.stamp === null) continue;
        const { effect } = slot;
        const age = now - slot.stamp;
        const fadeAt = effect.duration;
        if (age >= fadeAt + fade) { hide(slot); continue; }
        effect.sample(Math.min(age, effect.duration));
        effect.hideSmallParts();
        effect.landing.scale.setScalar(1 - MathUtils.smoothstep(age, fadeAt, fadeAt + fade));
        slot.anchor?.(effect.landing, effect.group);
        if (slot.onLand && age >= effect.arrival) {
          const sound = slot.onLand;
          slot.onLand = null;
          sound();
        }
      }
    },
    clear() { slots.forEach(hide); },
    dispose() {
      for (const slot of slots) slot.effect.dispose();
      slots.length = 0;
    },
  };
}
