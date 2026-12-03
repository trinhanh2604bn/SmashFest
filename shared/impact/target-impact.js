import { Box, ContactMaterial, ConvexPolyhedron, Material, SAPBroadphase, Vec3 } from 'cannon-es';
import { installFastSeparatingAxis } from './fast-sat.js';
import { installFrictionAverageFix } from './friction-average.js';

export const shotFractureEnergy = 26;
export const gravity = 9.81;
export const shotMass = .26;
export const landingHold = .20;
export const landingFade = .24;
export const floorGroup = 2;
export const groundFragments = {
  // ParticleObject and PhysicsMat values from Ingredients/physics.json.
  mass: .05, bounce: .02, damping: .3, gravityScale: 1.5, inheritance: .5, friction: .6,
  hold: .40, fade: .40, scatterFraction: .008,
};

const torque = new Vec3();
const angularResponse = new Vec3();

function rotationalInverseMass(body, offset, normal) {
  if (!body.invMass) return 0;
  offset.cross(normal, torque);
  body.invInertiaWorld.vmult(torque, angularResponse);
  return torque.dot(angularResponse);
}

export function measureContact(contact, minimumSpeed) {
  const speed = contact.getImpactVelocityAlongNormal();
  if (speed < minimumSpeed) return null;
  const { bi, bj, ri, rj, ni } = contact;
  const inverseMass = bi.invMass + bj.invMass
    + rotationalInverseMass(bi, ri, ni) + rotationalInverseMass(bj, rj, ni);
  // Contact energy at an edge includes the energy that goes into rotation.
  return inverseMass > 0 ? { speed, energy: .5 * speed * speed / inverseMass } : null;
}

export function configureImpactWorld(world) {
  // Same contacts as Cannon's own test, about five times faster for two jars (see fast-sat.js).
  installFastSeparatingAxis();
  // Averaged friction acts where the bodies touch, so turning tables carry what stands on them.
  installFrictionAverageFix();
  // Sweep along the table instead of testing every pair in a large pile of targets and shards.
  world.broadphase = new SAPBroadphase(world);
  world.broadphase.useBoundingBoxes = true;
  world.narrowphase.enableFrictionReduction = true;
  world.solver.iterations = 24;
  const target = new Material('target');
  const floor = new Material('ground');
  const deck = new Material('deck');
  const ball = new Material('ball');
  const airborne = new Material('airborne-fragment');
  const fragment = new Material('ground-fragment');
  // A jar's base grips the wood more than two curved jar walls grip each other.
  for (const [other, friction, restitution] of [[target, .36, 0], [deck, .78, 0], [ball, .20, .02]]) {
    world.addContactMaterial(new ContactMaterial(other, target, { friction, restitution }));
  }
  world.addContactMaterial(new ContactMaterial(floor, target, {
    friction: .72,
    restitution: 0,
    contactEquationStiffness: 8e5,
    contactEquationRelaxation: 7,
  }));
  world.addContactMaterial(new ContactMaterial(floor, fragment, {
    friction: groundFragments.friction,
    restitution: groundFragments.bounce,
  }));
  world.addContactMaterial(new ContactMaterial(floor, ball, { friction: .45, restitution: .24 }));
  world.addContactMaterial(new ContactMaterial(deck, ball, { friction: .28, restitution: .16 }));
  world.addContactMaterial(new ContactMaterial(target, airborne, { friction: .14, restitution: 0 }));
  world.addContactMaterial(new ContactMaterial(deck, airborne, { friction: .43, restitution: .02 }));
  // Ice blocks of the original levels: their physic material has 0.05 friction against everything.
  const ice = new Material('ice');
  for (const other of [target, deck, ball, airborne, ice]) {
    world.addContactMaterial(new ContactMaterial(other, ice, { friction: .05, restitution: 0 }));
  }
  world.addContactMaterial(new ContactMaterial(floor, ice, {
    friction: .72, restitution: 0, contactEquationStiffness: 8e5, contactEquationRelaxation: 7,
  }));
  return { target, floor, deck, ball, airborne, fragment, ice };
}

export function applyJarInertia(body, profile) {
  // Approximate the ceramic shell by the two tapered walls and end discs of the collider.
  // All moments use the body origin so contacts, transforms and replay share a reference.
  let area = 0;
  let axialMoment = 0;
  let transverseMoment = 0;
  function addSurface(height, radiusSquared, weight) {
    area += weight;
    axialMoment += weight * radiusSquared;
    transverseMoment += weight * (height * height + radiusSquared / 2);
  }

  const wallSamples = 4;
  for (let ring = 1; ring < profile.length; ring++) {
    const lower = profile[ring - 1];
    const upper = profile[ring];
    const dy = upper.y - lower.y;
    const dr = upper.radius - lower.radius;
    const sampleLength = Math.hypot(dy, dr) / wallSamples;
    for (let sample = 0; sample < wallSamples; sample++) {
      const offset = (sample + .5) / wallSamples;
      const radius = lower.radius + dr * offset;
      addSurface(lower.y + dy * offset, radius * radius, radius * sampleLength);
    }
  }
  for (const end of [profile[0], profile.at(-1)]) {
    const disc = end.radius * end.radius / 2;
    addSurface(end.y, disc, disc);
  }
  if (area <= 0) return;

  const scale = body.mass / area;
  const axial = axialMoment * scale;
  const transverse = transverseMoment * scale;
  body.inertia.set(transverse, axial, transverse);
  body.invInertia.set(1 / transverse, 1 / axial, 1 / transverse);
  body.updateInertiaWorld(true);
}

export function makeTargetShape(width, height, jarProfile) {
  if (!jarProfile) return new Box(new Vec3(width / 2, height / 2, width / 2));

  const sides = 8;
  // Offset by half a step so a flat face, not a vertical edge, faces the cannon (+z). Cannon's
  // sphere test can miss a ball that meets the hull right on a vertical edge.
  const vertices = jarProfile.flatMap(({ y, radius }) => Array.from({ length: sides }, (_, i) => {
    const angle = (i + .5) * 2 * Math.PI / sides;
    return new Vec3(radius * Math.cos(angle), y, radius * Math.sin(angle));
  }));
  const bottom = Array.from({ length: sides }, (_, i) => i);
  const faces = [bottom, bottom.map(i => 3 * sides - 1 - i)];
  for (let ring = 0; ring < 2; ring++) {
    const start = ring * sides;
    for (let i = 0; i < sides; i++) {
      const current = start + i;
      const next = start + (i + 1) % sides;
      faces.push([current, current + sides, next + sides, next]);
    }
  }
  const hull = new ConvexPolyhedron({ vertices, faces });
  // Opposite directions test the same separating axis.
  const distinctAxes = axes => axes.filter((axis, index) =>
    !axes.slice(0, index).some(previous => Math.abs(axis.dot(previous)) > 1 - 1e-8));
  hull.uniqueEdges = distinctAxes(hull.uniqueEdges);
  hull.uniqueAxes = distinctAxes(hull.faceNormals);
  return hull;
}

// Cannon balls collide as an icosahedron. Cannon's sphere-versus-hull test can let a ball slip through a
// target when it meets a hull edge (common for shots that drop onto a tier from above); hull-versus-hull
// uses separating axes and holds.
export function makeBallShape(radius) {
  const t = (1 + Math.sqrt(5)) / 2;
  const scale = radius / Math.hypot(1, t);
  const vertices = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map(([x, y, z]) => new Vec3(x * scale, y * scale, z * scale));
  const faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  return new ConvexPolyhedron({ vertices, faces });
}
