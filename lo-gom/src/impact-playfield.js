import { tuning } from './tuning.js';
import { Box3, Group, Vector3 } from 'three';
import { Body, Box, Ray, Vec3 } from 'cannon-es';
import { disposeGroup, targetWidth } from './arena.js';
import { makeFittedModel } from './models.js';
import { metalTargets } from './metal-catalog.js';
import { getReskin, refreshReskin, reskinKey, trackReskin } from './reskins.js';
import { createJarLiquidPool } from './effects/jar-liquid.js';
import { createJamSplash } from './effects/jam-splash.js';
import { TargetVisual } from '../../shared/impact/target-visual.js';
import {
  applyJarInertia, floorGroup, groundFragments, landingFade, landingHold,
  makeTargetShape, measureContact, shotFractureEnergy,
} from '../../shared/impact/target-impact.js';

// Impact energy that chips a target (tuning.chipEnergy, 16) and breaks one outright (tuning.fractureEnergy, 64).
const chipEnergy = () => tuning.chipEnergy;
const directFractureEnergy = () => tuning.fractureEnergy;
const tableDebris = { settle: .25, coast: .9, maxAge: 3.2, hold: .26, fade: .36 };

function contactCue(body, { bi, ri, rj, ni }) {
  const first = bi === body;
  return {
    point: body.position.vadd(first ? ri : rj),
    normal: first ? ni.clone() : ni.negate(),
  };
}

function fit(asset, broken = false, ground = false) {
  const { modelKey, height } = asset;
  const key = ground && asset.groundBroken ? `${modelKey}-ground` : broken ? `${modelKey}-damaged` : modelKey;
  const model = makeFittedModel(key, asset.width, height, asset.depth, modelKey);
  if (!model) throw new Error(`Missing target GLB: ${key}`);
  return model;
}

function measureJarProfile(model, height) {
  const halfHeight = height / 2;
  const base = { y: -halfHeight, radius: 0 };
  const lid = { y: halfHeight, radius: 0 };
  const shoulder = { y: 0, radius: 0 };
  const endBand = height * .035;
  const point = new Vector3();
  model.updateMatrixWorld(true);
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const vertices = mesh.geometry.attributes.position;
    for (let index = 0; index < vertices.count; index++) {
      point.fromBufferAttribute(vertices, index).applyMatrix4(mesh.matrixWorld);
      const radius = Math.hypot(point.x, point.z);
      if (point.y <= base.y + endBand) base.radius = Math.max(base.radius, radius);
      else if (point.y >= lid.y - endBand) lid.radius = Math.max(lid.radius, radius);
      else if (radius > shoulder.radius) Object.assign(shoulder, { y: point.y, radius });
    }
  });
  return [base, shoulder, lid];
}

function fittedFragments(model) {
  const parts = [];
  model.updateMatrixWorld(true);
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    const view = mesh.clone(false);
    mesh.matrixWorld.decompose(view.position, view.quaternion, view.scale);
    const bounds = new Box3().setFromObject(view);
    const offset = bounds.getCenter(new Vector3());
    view.position.sub(offset);
    const root = new Group();
    root.add(view);
    parts.push({ view: root, offset, size: bounds.getSize(new Vector3()) });
  });
  return parts;
}

// onLanded(target, fractured, point) runs when a target first reaches the sand, onBroken(target) on a shot break.
export function createImpactPlayfield({ scene, camera, world, floor, surfaces, feedback, deckTop, step, onScored, onLanded, onBroken }) {
  const assets = new Map();
  const byBody = new Map();
  const floorDebris = new Set();
  const landingCues = new Set();
  const skitterCues = new Set();
  const neighborCueTimes = new Map();
  let supportByBody = new Map();
  const grounded = new Set();
  let items = [];
  let targets = [];
  let deck;
  let decks = new Set();
  let deckStartY;
  let time = 0;
  let lastImpact = -Infinity;
  let settling = false;
  let nextId = 0;
  let liquidPool;
  // The game itself shows the original jam burst; the workshop demo (no camera) keeps the modelled splash.
  const jamSplash = camera ? createJamSplash(scene, camera) : null;
  const jarLength = new Vec3();
  const surfaceRay = new Ray();
  surfaceRay.mode = Ray.CLOSEST;
  surfaceRay.skipBackfaces = true;

  // A target is either a catalog index (the workshop's metal set) or a spec from original-catalog.js.
  function prepareAsset(assetIndex, original) {
    const cacheKey = original ? `${original.key}:${original.width}:${original.height}:${original.depth}` : assetIndex;
    if (!assets.has(cacheKey)) {
      const spec = original ?? metalTargets[assetIndex];
      const asset = { ...spec, modelKey:spec.key, color:parseInt(spec.color.slice(1),16), wood:!!spec.wood };
      if (asset.shape !== 'box') asset.jarProfile = measureJarProfile(fit(asset), asset.height);
      asset.parts = fittedFragments(fit(asset, true));
      asset.groundParts = asset.groundBroken ? fittedFragments(fit(asset, true, true)) : asset.parts;
      assets.set(cacheKey, asset);
    }
    return assets.get(cacheKey);
  }

  function targetCue(kind, target, point, strength, options = {}) {
    feedback.emit(kind, point, time, { strength, color: target.asset.color, wood: target.asset.wood, ...options });
  }

  function attach(item) {
    world.addBody(item.body);
    byBody.set(item.body, item);
    item.view.position.copy(item.body.position);
    item.view.quaternion.copy(item.body.quaternion);
    scene.add(item.view);
  }

  function remove(item, wake = true) {
    supportByBody.delete(item.body);
    grounded.delete(item.body);
    for (const [upper, supports] of supportByBody) {
      if (!supports.delete(item.body)) continue;
      const supported = byBody.get(upper);
      if (wake && supported && item.shotId && !supported.shotId) supported.shotId = item.shotId;
      if (wake && supported && upper.sleepState === Body.SLEEPING) wakeResting(supported);
      if (!supports.size) supportByBody.delete(upper);
    }
    byBody.delete(item.body);
    floorDebris.delete(item.body);
    world.removeBody(item.body);
    item.visual.dispose();
    disposeGroup(item.view);
  }

  function markLanding(item, point, speed, fractured = false) {
    item.landedAt = time;
    if (item.part === undefined) onLanded?.(item, fractured, point);
    if (item.part === undefined) scoreTarget(item);
    if (landingCues.has(item.id)) return;
    landingCues.add(item.id);
    lastImpact = time;
    const strength = Math.min(1, .32 + speed * .12) * (item.asset.jar ? .48 : 1);
    targetCue('ground', item, { x: point.x, y: .025, z: point.z }, strength);
  }

  function scoreTarget(item) {
    if (!item.shotId || item.scored) return;
    item.scored = true;
    onScored?.(item.shotId);
  }

  function liftToFloor(body) {
    body.updateAABB();
    body.position.y += Math.max(0, .008 - body.aabb.lowerBound.y);
    body.aabbNeedsUpdate = true;
  }

  function landFragment(item, point) {
    const { body } = item;
    item.groundShard = true;
    body.material = surfaces.fragment;
    body.collisionFilterMask = floorGroup;
    floorDebris.add(body);
    markLanding(item, point, Math.max(0, -body.velocity.y));
  }

  function groundImpact(item, point, measured) {
    const { body } = item;
    const speed = Math.max(0, measured?.speed ?? 0, -body.velocity.y);
    item.ground = {
      speed, energy: measured?.energy ?? .5 * body.mass * speed * speed,
      x: body.velocity.x, z: body.velocity.z, point,
    };
  }

  function spillJar(target, ground, strike) {
    const { asset, body } = target;
    if (jamSplash) {
      // JamJar_<Flavor>_ExplodeParticle at the jar, or its _Ground_ version where it hits the sand.
      const flavour = /JamJar_([A-Za-z]+)_3DParticle/.exec(asset.broken ?? '')?.[1];
      const sizes = [asset.width, asset.height, asset.depth];
      const long = sizes.indexOf(Math.max(...sizes));
      const length = Math.max(1, Math.round(sizes[long] / .706));
      jarLength.set(long === 0 ? 1 : 0, long === 1 ? 1 : 0, long === 2 ? 1 : 0);
      const axis = body.quaternion.vmult(jarLength);
      const at = ground ? new Vector3(ground.point.x, Math.min(body.position.y, asset.height / 2), ground.point.z)
        : new Vector3(body.position.x, body.position.y, body.position.z);
      jamSplash.play({ point: at, flavour, length, axis: new Vector3(axis.x, axis.y, axis.z), onGround: Boolean(ground) }, time);
      return;
    }
    const hit = ground?.point ?? body.position;
    const point = new Vec3(hit.x, .016, hit.z);
    const span = Math.sqrt(asset.width * asset.depth);
    const x = ground ? ground.x : body.position.x - (strike?.point.x ?? body.position.x);
    const z = ground ? ground.z : body.position.z - (strike?.point.z ?? body.position.z);
    const directionScale = (ground ? .68 : .56) / Math.max(ground ? 1.4 : .17, Math.hypot(x, z));
    const onGround = Boolean(ground);
    let anchor;
    if (!ground) {
      surfaceRay.from.copy(body.position);
      surfaceRay.to.set(hit.x, -.025, hit.z);
      surfaceRay.result.reset();
      surfaceRay.updateDirection();
      surfaceRay.intersectBodies([...decks]);
      const surface = surfaceRay.result.body;
      if (surface) {
        point.y = surfaceRay.result.hitPointWorld.y + .016;
        const local = surface.pointToLocalFrame(point);
        const worldPoint = new Vec3();
        anchor = (puddle, origin) => {
          surface.pointToWorldFrame(local, worldPoint);
          puddle.position.set((worldPoint.x - origin.position.x) / span, (worldPoint.y - origin.position.y) / span,
            (worldPoint.z - origin.position.z) / span);
          puddle.quaternion.copy(surface.quaternion);
        };
      }
    }
    liquidPool ??= createJarLiquidPool(scene);
    liquidPool.play({
      point, span, height: Math.max(.05, body.position.y - point.y) * (onGround ? .68 : 1),
      color: asset.color, skin: getReskin(reskinKey(asset)), anchor, now: time,
      onGround, directionX: x * directionScale, directionZ: z * directionScale,
      onLand: () => feedback.playJarLiquid(point.x, Math.min(1, .48 + .42 * span), onGround),
    });
  }

  function split(target, ground = null, strike = null) {
    const original = target.body;
    const { asset } = target;
    const parts = ground ? asset.groundParts : asset.parts;
    if (asset.jar) spillJar(target, ground, strike);
    const scatter = ground ? Math.min(.9, Math.sqrt(
      2 * ground.energy * groundFragments.scatterFraction / (parts.length * groundFragments.mass),
    )) : .24;

    return parts.map(({ view: template, offset, size }, part) => {
      const position = original.pointToWorldFrame(new Vec3(offset.x, offset.y, offset.z));
      const velocity = original.getVelocityAtWorldPoint(position, new Vec3());
      const angularVelocity = original.angularVelocity.clone();
      const radial = position.vsub(original.position);
      radial.y = 0;
      if (radial.lengthSquared() < .001) radial.set(Math.cos(part * 2.4), 0, Math.sin(part * 2.4));
      radial.normalize();
      if (ground) {
        velocity.set(
          ground.x * groundFragments.inheritance + radial.x * scatter,
          Math.max(0, ground.speed - 2) * groundFragments.bounce,
          ground.z * groundFragments.inheritance + radial.z * scatter,
        );
        angularVelocity.scale(groundFragments.inheritance, angularVelocity);
        angularVelocity.x += radial.z * scatter * 4;
        angularVelocity.z -= radial.x * scatter * 4;
      } else {
        velocity.scale(.72, velocity);
        angularVelocity.scale(.72, angularVelocity);
        velocity.addScaledVector(scatter, radial, velocity);
      }
      const body = new Body({
        mass: groundFragments.mass,
        position,
        quaternion: original.quaternion.clone(),
        velocity,
        angularVelocity,
        shape: new Box(new Vec3(
          Math.max(.025, size.x * (ground ? .46 : .27)),
          Math.max(.025, size.y * (ground ? .46 : .29)),
          Math.max(.025, size.z * (ground ? .46 : .27)),
        )),
        material: ground ? surfaces.fragment : surfaces.airborne,
        collisionFilterGroup: 4,
        collisionFilterMask: ground ? floorGroup : 1 | floorGroup,
        linearDamping: ground ? groundFragments.damping : .1,
        angularDamping: ground ? groundFragments.damping : .15,
      });
      const view = trackReskin(template.clone(true), reskinKey(asset));
      const item = {
        id: target.id, shotId: target.shotId, asset, body, view, visual: new TargetVisual(view), part,
        landedAt: ground ? time : null, groundShard: Boolean(ground),
        bornAt: time, restSince: null, coastSince: null, tableContactAt: -Infinity,
      };
      if (ground) {
        liftToFloor(body);
        floorDebris.add(body);
      } else {
        body.addEventListener('collide', ({ body: other, contact }) => {
          if (other !== floor || item.landedAt !== null) return;
          landFragment(item, contactCue(body, contact).point);
        });
      }
      body.previousPosition.copy(body.position);
      body.previousQuaternion.copy(body.quaternion);
      attach(item);
      return item;
    });
  }

  function add({ assetIndex, original, position, yaw = 0, quaternion }) {
    const asset = prepareAsset(assetIndex, original);
    const { height, jarProfile } = asset;
    const body = new Body({
      mass: asset.massUnits !== undefined
        ? asset.massUnits * tuning.massScale * (asset.stone ? tuning.stoneMass : asset.wood ? tuning.woodMass : 1)
        : (asset.shape === 'box' ? 1.25 : .85) * asset.width / targetWidth,
      shape: jarProfile ? makeTargetShape(asset.width, height, jarProfile) : new Box(new Vec3(asset.width/2,height/2,asset.depth/2)),
      material: asset.ice ? surfaces.ice : surfaces.target,
      position,
      linearDamping: .08, angularDamping: .12, sleepSpeedLimit: .12, sleepTimeLimit: .65,
    });
    if (jarProfile) applyJarInertia(body, jarProfile);
    if (quaternion) body.quaternion.copy(quaternion);
    else if (yaw) body.quaternion.setFromEuler(0, yaw, 0);
    const slot = new Group().add(fit(asset));
    const view = trackReskin(new Group().add(slot), reskinKey(asset), slot);
    const item = {
      id: nextId++, asset, body, view, slot, visual: new TargetVisual(view),
      landedAt: null, chipped: false, ground: null, hit: null, neighbor: null,
      startY: position.y, scored: false,
    };
    body.addEventListener('collide', ({ body: other, contact }) => {
      if (settling || item.landedAt !== null) return;
      if (other === floor) {
        groundImpact(item, contactCue(body, contact).point, measureContact(contact, .01));
      } else if (other.isShot && (!other.hitBody || other.hitBody === body)) {
        const impact = measureContact(contact, .25);
        if (impact && impact.energy > (item.hit?.energy ?? 0)) {
          other.hitBody = body;
          item.shotId = other.shotId;
          other.contactAt ??= time;
          item.hit = { ...impact, ...contactCue(body, contact) };
        }
      } else {
        const neighbor = byBody.get(other);
        if (!neighbor) return;
        const impact = measureContact(contact, .65);
        if (impact && impact.energy > (item.neighbor?.energy ?? 0)) {
          item.neighbor = { neighbor, ...impact, ...contactCue(body, contact) };
        }
      }
    });
    attach(item);
    items.push(item);
    targets.push(item);
    return item;
  }

  function wakeResting(item) {
    item.body.wakeUp();
    item.restMark = undefined;
    item.restWindows = 0;
  }

  function isSupportAnchor(body) {
    return decks.has(body) || body.type === Body.STATIC || body.type === Body.KINEMATIC;
  }

  function supportCanStillTouch(lower, upper) {
    if (lower.aabbNeedsUpdate) lower.updateAABB();
    if (upper.aabbNeedsUpdate) upper.updateAABB();
    const { lowerBound: a, upperBound: b } = lower.aabb;
    const { lowerBound: c, upperBound: d } = upper.aabb;
    const slop = .025;
    return a.x <= d.x && b.x >= c.x && a.z <= d.z && b.z >= c.z && b.y + slop >= c.y && a.y <= d.y;
  }

  function trackSupports(asleep) {
    const previous = supportByBody;
    supportByBody = new Map();
    for (const { enabled, bi, bj, ni } of world.contacts) {
      if (!enabled || Math.abs(ni.y) < .45) continue;
      const [lower, upper] = ni.y > 0 ? [bi, bj] : [bj, bi];
      const item = byBody.get(upper);
      const support = byBody.get(lower);
      if (!item || item.landedAt !== null) continue;
      if (!isSupportAnchor(lower) && (!support || support.part !== undefined || support.landedAt !== null)) continue;
      if (item.part !== undefined) {
        item.tableContactAt = time;
        continue;
      }
      if (!supportByBody.has(upper)) supportByBody.set(upper, new Set());
      supportByBody.get(upper).add(lower);
    }
    for (const [upper, oldSupports] of previous) {
      const current = supportByBody.get(upper) ?? new Set();
      for (const lower of oldSupports) {
        // Preserve a confirmed contact only if Cannon could have skipped it and the bounds still touch.
        const lowerItem = byBody.get(lower);
        const skipped = lower.type === Body.STATIC || (asleep.has(lower) && lower.sleepState === Body.SLEEPING);
        const valid = isSupportAnchor(lower) || (lowerItem && lowerItem.landedAt === null);
        if (asleep.has(upper) && upper.sleepState === Body.SLEEPING && skipped && valid && supportCanStillTouch(lower, upper)) {
          current.add(lower);
        }
      }
      if (current.size) supportByBody.set(upper, current);
      const supported = byBody.get(upper);
      if (supported && !supported.shotId) {
        for (const lower of oldSupports) {
          const source = byBody.get(lower);
          if (!current.has(lower) && source?.shotId) {
            supported.shotId = source.shotId;
            break;
          }
        }
      }
      if (supported && upper.sleepState === Body.SLEEPING && [...oldSupports].some(lower => !current.has(lower))) {
        wakeResting(supported);
      }
    }

    // A stack can only stay asleep if a chain of contacts connects it to a real support.
    grounded.clear();
    const queue = [];
    const above = new Map();
    for (const [upper, supports] of supportByBody) {
      for (const lower of supports) {
        if (isSupportAnchor(lower)) {
          if (!grounded.has(upper)) { grounded.add(upper); queue.push(upper); }
        } else {
          let supported = above.get(lower);
          if (!supported) above.set(lower, supported = []);
          supported.push(upper);
        }
      }
    }
    for (let index = 0; index < queue.length; index++) {
      for (const upper of above.get(queue[index]) ?? []) {
        if (!grounded.has(upper)) { grounded.add(upper); queue.push(upper); }
      }
    }
    for (const target of targets) {
      if (target.landedAt === null && target.body.sleepState === Body.SLEEPING && !grounded.has(target.body)) wakeResting(target);
    }
  }

  function chip(item) {
    const model = fit(item.asset, true);
    disposeGroup(item.slot.children[0]);
    item.slot.add(model);
    refreshReskin(item.view, reskinKey(item.asset));
    item.chipped = true;
  }

  function updateTarget(item) {
    if (item.ground) {
      const ground = item.ground;
      item.ground = null;
      // Reaching the sand completes a fall even after a slow slide or a gentle landing.
      markLanding(item, ground.point, ground.speed, true);
      if (!item.asset.jar) {
        targetCue('fracture', item, { x: ground.point.x, y: .065, z: ground.point.z },
          Math.min(.72, .32 + ground.speed * .075), { grounded: true });
      }
      return split(item, ground);
    }
    // OpeningRocket: the target goes to pieces at once, and its blast (FirstHitBoomPower) pushes what is near it.
    if (item.blast) {
      const blast = item.blast;
      item.blast = null;
      scoreTarget(item);
      lastImpact = time;
      for (const other of targets) {
        if (other === item || other.landedAt !== null) continue;
        const away = other.body.position.vsub(item.body.position);
        const distance = away.length();
        if (distance > blast.radius || distance < 1e-4) continue;
        away.scale((1 - distance / blast.radius) * blast.power / distance, away);
        away.y += Math.abs(away.x + away.z) * .25;
        other.body.wakeUp();
        other.body.velocity.vadd(away, other.body.velocity);
        other.shotId ??= item.shotId;
      }
      if (!item.asset.jar) targetCue('fracture', item, blast.point, 1, { normal: blast.normal });
      onBroken?.(item);
      return split(item, null, blast);
    }
    const carriesLoad = [...supportByBody.values()].some(supports => supports.has(item.body));
    if (item.hit) {
      const hit = item.hit;
      scoreTarget(item);
      item.hit = null;
      lastImpact = time;
      // The original game's ball breaks only paint jars, every time; other objects break on the sand.
      const breaks = item.asset.parts.length > 1 && (item.asset.original ? item.asset.jar
        : hit.energy >= shotFractureEnergy && (carriesLoad || item.chipped || hit.energy >= directFractureEnergy()));
      // An original object struck whole shows the game's own first-hit flash instead (hit-effect.js).
      if ((breaks && !item.asset.jar) || !item.asset.original) {
        targetCue(breaks ? 'fracture' : 'hit', item, hit.point,
          Math.min(1, .28 + .66 * Math.sqrt(hit.energy / shotFractureEnergy)), { normal: hit.normal });
      }
      if (breaks) {
        onBroken?.(item);
        return split(item, null, hit);
      }
      if (!item.chipped && hit.energy >= chipEnergy()) chip(item, hit);
    }
    if (item.neighbor) {
      const contact = item.neighbor;
      const { neighbor, energy, point, normal } = contact;
      item.neighbor = null;
      const pair = item.id < neighbor.id ? `${item.id}:${neighbor.id}` : `${neighbor.id}:${item.id}`;
      if (energy >= .28 && time - (neighborCueTimes.get(pair) ?? -Infinity) >= .12) {
        neighborCueTimes.set(pair, time);
        lastImpact = time;
        targetCue('neighbor', item, point, Math.min(.62, .22 + Math.sqrt(energy) * .23), { normal });
      }
      if (!item.chipped && !carriesLoad && energy >= (item.asset.wood ? 9 : 5)) chip(item, contact);
    }
    return null;
  }

  function updateDebris(item) {
    const { body } = item;
    if (item.landedAt === null) {
      const aboveDeck = body.position.y >= deckTop + deck.position.y - deckStartY - .06;
      const onDeck = time - item.tableContactAt <= .08;
      const speedSquared = (onDeck ? body.velocity.vsub(deck.velocity) : body.velocity).lengthSquared();
      const resting = aboveDeck && speedSquared <= .16 ** 2
        && body.angularVelocity.lengthSquared() <= .55 ** 2;
      const coasting = onDeck && speedSquared <= .65 ** 2;
      item.restSince = resting ? item.restSince ?? time : null;
      item.coastSince = coasting ? item.coastSince ?? time : null;
      if ((item.restSince !== null && time - item.restSince >= tableDebris.settle)
        || (item.coastSince !== null && time - item.coastSince >= tableDebris.coast)
        || time - item.bornAt >= tableDebris.maxAge) {
        item.landedAt = time;
      }
      return;
    }
    if (!item.groundShard || time - item.landedAt <= .025 || skitterCues.has(item.id)) return;
    const { velocity, position } = body;
    const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
    if (horizontalSpeed > .27) {
      skitterCues.add(item.id);
      targetCue('skitter', item, { x: position.x, y: .03, z: position.z },
        Math.min(.53, horizontalSpeed * .55),
        { normal: { x: velocity.x / horizontalSpeed, y: 0, z: velocity.z / horizontalSpeed } });
    }
  }

  function tick(now, settlingStage = false) {
    time = now;
    settling = settlingStage;
    const asleep = new Set(world.bodies.filter(body => body.sleepState === Body.SLEEPING));
    for (const body of floorDebris) body.force.y += body.mass * world.gravity.y * (groundFragments.gravityScale - 1);
    world.step(step);
    // collide fires only when a pair first touches. Contacts made during warmup must also
    // be consumed once play starts, including bodies already asleep on the sand.
    if (!settling) {
      for (const contact of world.contacts) {
        if (!contact.enabled) continue;
        const body = contact.bi === floor ? contact.bj : contact.bj === floor ? contact.bi : null;
        const item = byBody.get(body);
        if (!item || item.landedAt !== null) continue;
        const { point } = contactCue(body, contact);
        if (item.part !== undefined) landFragment(item, point);
        else if (!item.ground) groundImpact(item, point);
      }
    }
    // Resolve the source before a landing or a fracture consumes this frame's contact.
    for (const item of targets) {
      const contact = item.neighbor;
      if (!item.shotId && contact?.neighbor.shotId && contact.energy >= .28) {
        item.shotId = contact.neighbor.shotId;
      }
      if (contact?.energy >= 1 && item.shotId) scoreTarget(item);
    }
    trackSupports(asleep);
    if (settling) return;
    const fragments = [];
    items = items.filter(item => {
      const { body } = item;
      if (item.part === undefined && item.shotId && !item.scored) {
        const drop = item.startY + deck.position.y - deckStartY - body.position.y;
        const tilt = body.quaternion.x ** 2 + body.quaternion.z ** 2;
        if (drop > item.asset.height * .28 || tilt > .12) scoreTarget(item);
      }
      // Use the hull's bottom: a long or tilted target can cross the sand while its centre
      // stays above zero. This also recovers sleeping contacts omitted by the solver.
      if (body.aabbNeedsUpdate) body.updateAABB();
      if (item.landedAt === null && body.aabb.lowerBound.y <= .001) {
        const point = { x: body.position.x, y: 0, z: body.position.z };
        if (item.part !== undefined) landFragment(item, point);
        else if (!item.ground) groundImpact(item, point);
        liftToFloor(body);
        body.velocity.y = Math.max(0, body.velocity.y);
      }
      if (item.part !== undefined) updateDebris(item);
      else if (item.landedAt === null && (item.hit || item.ground || item.neighbor || item.blast)) {
        const pieces = updateTarget(item);
        if (pieces) {
          fragments.push(...pieces);
          remove(item);
          return false;
        }
      }
      if (item.landedAt === null) return true;
      const timing = item.groundShard ? groundFragments
        : item.part === undefined ? { hold: landingHold, fade: landingFade } : tableDebris;
      const progress = (time - item.landedAt - timing.hold) / timing.fade;
      if (progress >= 1) {
        remove(item);
        return false;
      }
      if (progress > 0) item.visual.fade(1 - progress);
      return true;
    });
    items.push(...fragments);
    targets = items.filter(item => item.part === undefined);
  }

  return {
    get items() { return items; },
    get targets() { return targets; },
    get lastImpact() { return lastImpact; },
    hasSupport: body => grounded.has(body),
    // The first deck body steers settling and scoring; any of them supports targets.
    reset(deckBody, otherDecks = []) {
      supportByBody.clear();
      grounded.clear();
      items.forEach(item => remove(item, false));
      items = [];
      targets = [];
      deck = deckBody;
      decks = new Set([deckBody, ...otherDecks]);
      deckStartY = deck.position.y;
      nextId = 0;
      lastImpact = -Infinity;
      landingCues.clear();
      skitterCues.clear();
      neighborCueTimes.clear();
      feedback.clear();
      liquidPool?.clear();
      jamSplash?.clear();
    },
    add,
    // A rocket strikes target at point: it breaks on the next step and pushes neighbours within radius.
    explode(target, { point, normal, power, radius, shotId }) {
      if (!targets.includes(target) || target.landedAt !== null) return false;
      target.shotId ??= shotId;
      target.blast = { point, normal, power, radius, energy: power * power };
      target.body.wakeUp();
      return true;
    },
    step: tick,
    jamSplash,
    drawEffects: now => { liquidPool?.draw(now); jamSplash?.draw(now); },
    // The Tuning tab's Preview: a strawberry jar bursting at point.
    previewJam: (point, now) => jamSplash?.play({ point, flavour: 'Strawberry' }, now),
    disposeEffects: () => { liquidPool?.dispose(); jamSplash?.dispose(); },
  };
}
