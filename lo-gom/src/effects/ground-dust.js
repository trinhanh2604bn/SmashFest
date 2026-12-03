// Sand thrown up where something lands: the game's GrassHitParticle (ParticleType.BallGroundHit, played by
// Ball.OnHitGround when the ball first reaches the sand) and ObjectGrassHitParticle (ObjectGroundHit, played by
// BasicObject.OnGroundHit when an object breaks on the sand). The two differ only in the smoke's size.
// Unity units, world axes (both prefabs sit unrotated; the smoke's own transform lays its circle flat):
//   Smoke           20–30 additive smoke_13 puffs from the outer 37% of a flat .4-unit ring, rising 1–2 units/s,
//                   1.5–2 units (ball) or 1–1.5 (object), growing from nothing over .35–.5 s, cream, at most
//                   20–29% opaque at a fifth of their life, turning π/2–π rad/s.
//   GrassExplosion  3–5 sand grains (Ice_03 / Ice_05) from a .3-unit half sphere, thrown x ±3, y 2–5 units/s,
//                   gravity .8–1, .05–.1 units, shrinking to nothing over .3–.4 s, fading from half their life.
//   GrassPieces     2–4 more from the upper half of a .4-unit ring, x ±2, y 4–6 units/s, over .3–.45 s.
// tuning.groundFx* : Size scales the whole puff, Amount the number of particles, Speed plays it faster or slower,
// Glow its opacity, Hue/Tint mixes in a colour.
import { Vector3 } from 'three';
import smokeUrl from './smoke_13.png?url';
import grainA from './ground/Ice_03.png?url';
import grainB from './ground/Ice_05.png?url';
import { amount, count, createSpriteBursts, srgb, unit } from './sprite-bursts.js';
import { tuning } from '../tuning.js';

const basis = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };
const sand = srgb(1, .757, .41);
const fxLook = () => ({ speed: tuning.groundFxSpeed, glow: tuning.groundFxGlow, hue: tuning.groundFxHue, tint: tuning.groundFxTint });
const smokeColors = [[0, srgb(1, .876, .73)], [1, srgb(.995, .913, .746)]];

export function createGroundDust(scene) {
  const engine = createSpriteBursts(scene);

  // point: on the sand; ball: the ball's bigger puff rather than an object's.
  function play(point, time, { ball = false } = {}) {
    const smoke = engine.layer(smokeUrl, { additive: true, order: 6 });
    const grains = [engine.layer(grainA, { order: 6 }), engine.layer(grainB, { order: 6 })];
    const pick = () => grains[Math.floor(Math.random() * grains.length)];
    const particles = [];
    const emit = (spec, n) => engine.emit(particles, spec, point, basis, unit * tuning.groundFxSize, amount(n, tuning.groundFxAmount));
    emit({ layer: smoke, ring: .4, band: .37, flat: true, velocity: [[0, 0], [1, 2], [0, 0]], life: [.35, .5],
      size: ball ? [1.5, 2] : [1, 1.5], spin: [Math.PI / 2, Math.PI], colorKeys: smokeColors,
      alphaKeys: [[0, 0], [.2, .245], [1, 0]], sizeKeys: [[0, 0], [1, 1]] }, count(20, 30));
    const grain = { pick, color: sand, gravity: [.8, 1], size: [.05, .1], spin: [Math.PI, Math.PI * 2.7],
      alphaKeys: [[0, 1], [.5, 1], [1, 0]] };
    emit({ ...grain, sphere: .3, velocity: [[-3, 3], [2, 5], [0, 0]], life: [.3, .4], sizeKeys: [[0, 1], [1, 0]] }, count(3, 5));
    emit({ ...grain, ring: .4, arc: 180, velocity: [[-2, 2], [4, 6], [0, 0]], life: [.3, .45] }, count(2, 4));
    engine.add(particles, time, fxLook);
  }

  return { play, draw: engine.draw, clear: engine.clear, dispose: engine.dispose };
}
