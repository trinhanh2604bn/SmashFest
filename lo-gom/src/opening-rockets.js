// Opening rockets: the Rocket prelevel booster (GameController.RocketPerPrelevel = 3) and the first-try streak's
// "fireworks" (one rocket per streak step, up to StreakHelper.MaxStreak = 3) fly in before the first shot.
// GameController.PlayOpeningRocketRoutine launches one every OpeningRocketSpawnInterval (0.1 s); each picks a
// target from the front layer of objects (BuildFrontLayerObjectCandidates: within FrontLayerDepth, 0.5 units, of
// the nearest), and OpeningRocket flies a curved climb (its quadratic leg), hovers with a slow turn (the wait),
// then dives (the quartic leg). Within 0.5 units of its target (HitProximitySqr = 0.25) it explodes: the target
// breaks and FirstHitBoomPower (3) pushes what is near it. The leg timings are this build's own: the dump keeps
// their names but not their values.
// Model: the ZIP's Rocket.glb (Ingredients/output/models), nose along +y. Sounds: Rocket_Intro, _Flight, _Hit.
import * as THREE from 'three';
import { unityScale } from './arena.js';
import { loadGltf } from './gltf-load.js';
import rocketUrl from './targets/Rocket.glb?url';
import glowUrl from './effects/glow01.png?url';

export const rocketTiming = { interval: .1, climb: .55, hover: .28, dive: .32, frontDepth: .5, hitDistance: .5, boom: 3 };

let template = null;
function loadRocket() {
  template ??= loadGltf(rocketUrl).then(gltf => {
    const model = gltf.scene;
    model.traverse(object => { if (object.isMesh) object.castShadow = true; });
    // About 1.1 units long in play.
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    model.scale.setScalar(1.1 * unityScale / Math.max(size.x, size.y, size.z));
    return model;
  });
  return template;
}

const up = new THREE.Vector3(0, 1, 0);
const ease = t => t * t * (3 - 2 * t);

// scene; sfx with play(name); playfield with targets and explode(); hitEffect with play(point, time).
export function createOpeningRockets({ scene, sfx, playfield, hitEffect }) {
  const glowTexture = new THREE.TextureLoader().load(glowUrl);
  glowTexture.colorSpace = THREE.SRGBColorSpace;
  let flights = [];
  let claimed = new Set();

  // GameController's TargetSelector: an unclaimed object of the front layer, else any object still standing.
  function pickTarget() {
    const standing = playfield.targets.filter(target => target.landedAt === null && !claimed.has(target));
    if (!standing.length) return null;
    const front = Math.min(...standing.map(target => target.body.position.z));
    const layer = standing.filter(target => target.body.position.z <= front + rocketTiming.frontDepth * unityScale);
    const pool = layer.length ? layer : standing;
    const target = pool[Math.floor(Math.random() * pool.length)];
    claimed.add(target);
    return target;
  }

  // count rockets from start (a THREE.Vector3 below the view) at time; resolves when the last one is done.
  async function launch(count, start, time) {
    if (count <= 0) return;
    const model = await loadRocket();
    sfx.play('RocketIntro');
    flights = Array.from({ length: count }, (_, index) => {
      const view = model.clone(true);
      view.visible = false;
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xff8a2a, blending: THREE.AdditiveBlending,
        transparent: true, depthWrite: false }));
      glow.scale.setScalar(.55 * unityScale / view.scale.x);
      glow.position.y = -.55 * unityScale / view.scale.y;
      view.add(glow);
      scene.add(view);
      const side = (index - (count - 1) / 2) * .9 * unityScale;
      return { view, glow, start: start.clone().add(new THREE.Vector3(side, 0, 0)), at: time + index * rocketTiming.interval,
        target: null, done: false };
    });
    await new Promise(resolve => { finishFlights = resolve; });
  }
  let finishFlights = null;

  const point = new THREE.Vector3();
  const previous = new THREE.Vector3();
  const control = new THREE.Vector3();
  const look = new THREE.Quaternion();

  function update(time) {
    if (!flights.length) return;
    for (const flight of flights) {
      if (flight.done || time < flight.at) continue;
      if (!flight.target) {
        flight.target = pickTarget();
        if (!flight.target) { flight.done = true; flight.view.visible = false; continue; }
        flight.view.visible = true;
        sfx.play('RocketFlight');
        // Hover point: above and in front of the target, a little to the side the rocket came from.
        const aim = flight.target.body.position;
        flight.hover = new THREE.Vector3(aim.x + (flight.start.x - aim.x) * .15, aim.y + 2.4 * unityScale, aim.z - 2.2 * unityScale);
      }
      const aim = flight.target.body.position;
      const t = time - flight.at;
      previous.copy(flight.view.position);
      if (t < rocketTiming.climb) {
        // Quadratic leg: a climbing curve from below the view to the hover point.
        const s = ease(t / rocketTiming.climb);
        control.set(flight.start.x, flight.hover.y + 1.5 * unityScale, (flight.start.z + flight.hover.z) / 2);
        point.copy(flight.start).multiplyScalar((1 - s) ** 2).addScaledVector(control, 2 * (1 - s) * s).addScaledVector(flight.hover, s * s);
      } else if (t < rocketTiming.climb + rocketTiming.hover) {
        // The wait: a small bob while the nose swings round to the target.
        const s = (t - rocketTiming.climb) / rocketTiming.hover;
        point.copy(flight.hover);
        point.y += Math.sin(s * Math.PI) * .12 * unityScale;
      } else {
        // Quartic leg: slow off the hover, fast into the target.
        const s = Math.min(1, (t - rocketTiming.climb - rocketTiming.hover) / rocketTiming.dive);
        point.lerpVectors(flight.hover, new THREE.Vector3(aim.x, aim.y, aim.z), s ** 4);
      }
      flight.view.position.copy(point);
      const heading = t < rocketTiming.climb + rocketTiming.hover
        ? (t < rocketTiming.climb ? point.clone().sub(previous) : new THREE.Vector3(aim.x, aim.y, aim.z).sub(point))
        : new THREE.Vector3(aim.x, aim.y, aim.z).sub(point);
      if (heading.lengthSq() > 1e-8) {
        look.setFromUnitVectors(up, heading.normalize());
        flight.view.quaternion.slerp(look, t < rocketTiming.climb ? 1 : .35);
      }
      flight.glow.material.opacity = .65 + Math.random() * .35;
      const close = point.distanceTo(new THREE.Vector3(aim.x, aim.y, aim.z)) <= rocketTiming.hitDistance * unityScale;
      if (close || t >= rocketTiming.climb + rocketTiming.hover + rocketTiming.dive) {
        flight.done = true;
        flight.view.visible = false;
        sfx.play('RocketHit');
        hitEffect.play(point, time);
        playfield.explode(flight.target, { point: { x: point.x, y: point.y, z: point.z }, normal: { x: 0, y: 0, z: -1 },
          power: rocketTiming.boom * unityScale, radius: 1.6 * unityScale, shotId: 0 });
      }
    }
    if (flights.every(flight => flight.done)) {
      for (const flight of flights) { scene.remove(flight.view); flight.glow.material.dispose(); }
      flights = [];
      claimed = new Set();
      finishFlights?.();
      finishFlights = null;
    }
  }

  function clear() {
    for (const flight of flights) { scene.remove(flight.view); flight.glow.material.dispose(); }
    flights = [];
    claimed = new Set();
    finishFlights?.();
    finishFlights = null;
  }

  return { launch, update, clear, get flying() { return flights.length > 0; } };
}
