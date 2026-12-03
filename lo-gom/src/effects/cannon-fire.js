// The cannon's shot: the game's CannonExplodeParticle (Gameplay.unity, a child of the barrel's Bone.003), rebuilt
// from its eight particle systems. Its sizes are scaled by the bone's lossy scale (.5, scaling mode Hierarchy).
// Unity units along the emitter's axes: z out of the barrel, x and y across it. Every system bursts once.
//   SmokeMuzzle    1–2 additive muzzle_02 flames, size 12, growing from nothing over .2–.25 s; orange-red to
//                  orange, 71% opaque from a fifth to half of their life.
//   Dots           3–5 additive circle_05 sparks in a 10° cone (radius .2), 2 units/s, .1–.15, stretched;
//                  orange through cream, fading and shrinking over .25–.3 s.
//   Lines          8–12 streaks in a 20° cone, 2 units/s, .1–.2, stretched; red through yellow, .15–.25 s.
//   SmokeMidLong   80 smoke_13 glows a second for .2 s, still, .6–.8; red to yellow, shrinking to 40%.
//   SmokeOutTop/Bottom  25–35 additive smoke_13 puffs each from a .1 ring, .5 units/s, .5–.8; lilac to cream, 39%.
//   SmokeMid       5–8 smoke_13 glows straight out at 2–3 units/s, 1.2–1.5, growing from a fifth.
//   SmokeMidDark   5–8 dark brown smoke_13 puffs (normal blend), 2–3 units/s, .6–1, growing from a fifth.
// tuning.cannonFx* : Size scales the whole burst, Amount the number of particles, Speed plays it faster or
// slower, Glow its opacity, Hue/Tint mixes in a colour; FlameSize is the big muzzle flame alone.
import { Vector3 } from 'three';
import muzzleUrl from './cannon/muzzle_02.webp?url';
import circleUrl from './cannon/circle_05.webp?url';
import smokeUrl from './smoke_13.png?url';
import { tuning } from '../tuning.js';
import { amount, count, createSpriteBursts, srgb, unit } from './sprite-bursts.js';

const lossyScale = .5;
// SmokeMuzzle's start size is 12, which at the bone's scale makes a 4 m flame that hides the whole cannon; in the
// recording the flame is about one and a half barrels wide.
const flameSize = 3;
// In the recording the fire hangs about half a barrel ahead of the rim (the bone sits past the mouth we measure).
const ahead = .8;
const fxLook = () => ({ speed: tuning.cannonFxSpeed, glow: tuning.cannonFxGlow, hue: tuning.cannonFxHue, tint: tuning.cannonFxTint });
const red = srgb(1, 0, .02);
const yellow = srgb(1, .83, 0);

export function createCannonFire(scene) {
  const engine = createSpriteBursts(scene);
  const basis = { x: new Vector3(), y: new Vector3(), z: new Vector3() };
  const worldUp = new Vector3(0, 1, 0);

  // point: the barrel's mouth; direction: out of the barrel.
  function play(point, direction, time) {
    basis.z.copy(direction).normalize();
    basis.x.crossVectors(worldUp, basis.z);
    if (basis.x.lengthSq() < 1e-6) basis.x.set(1, 0, 0);
    basis.x.normalize();
    basis.y.crossVectors(basis.z, basis.x);
    const scale = unit * lossyScale * tuning.cannonFxSize;
    const core = engine.layer(smokeUrl, { additive: true, order: 12 });
    const glow = engine.layer(smokeUrl, { additive: true, order: 11 });
    const dark = engine.layer(smokeUrl, { order: 11 });
    const flame = engine.layer(muzzleUrl, { additive: true, order: 12 });
    const spark = engine.layer(circleUrl, { additive: true, velocityScale: .05 * unit, order: 13 });
    const particles = [];
    const origin = point.clone().addScaledVector(basis.z, ahead * scale);
    const emit = (spec, n) => engine.emit(particles, spec, origin, basis, scale, amount(n, tuning.cannonFxAmount));
    emit({ layer: dark, life: [.15, .2], size: [.6, 1], cone: [0, 0], speed: [2, 3],
      colorKeys: [[0, srgb(.51, .21, 0)], [1, srgb(.18, .1, 0)]], alphaKeys: [[0, 1], [.5, 1], [1, 0]], sizeKeys: [[0, .2], [1, .85]] }, count(5, 8));
    for (let i = 0; i < 16; i++) {
      emit({ layer: core, life: [.2, .25], size: [.6, .8], delay: i / 80,
        colorKeys: [[0, red], [.55, yellow]], alphaKeys: [[0, 0], [.2, 1], [1, 0]], sizeKeys: [[0, 1], [1, .4]] }, 1);
    }
    const outward = { layer: glow, ring: .1, speed: [.5, .5], life: [.3, .35], size: [.5, .8],
      colorKeys: [[0, srgb(.97, .66, 1)], [1, srgb(1, .96, .64)]], alphaKeys: [[0, 0], [.2, .39], [1, 0]], sizeKeys: [[0, 1], [.65, .79], [1, 0]] };
    emit(outward, count(25, 35));
    emit(outward, count(25, 35));
    emit({ layer: core, cone: [0, 0], speed: [2, 3], life: [.15, .25], size: [1.2, 1.5],
      colorKeys: [[0, red], [.55, yellow]], alphaKeys: [[0, 0], [.2, 1], [1, 0]], sizeKeys: [[0, .2], [1, 1]] }, count(5, 8));
    emit({ layer: flame, life: [.2, .25], size: [flameSize * tuning.cannonFlameSize, flameSize * tuning.cannonFlameSize],
      colorKeys: [[0, srgb(1, .44, .32)], [.55, srgb(1, .74, .21)]], alphaKeys: [[0, 0], [.2, .71], [.5, .71], [1, 0]], sizeKeys: [[0, 0], [1, 1]] }, count(1, 2));
    emit({ layer: spark, cone: [10, 0], radius: .2, speed: [2, 2], life: [.25, .3], size: [.1, .15], stretch: 2,
      colorKeys: [[0, srgb(1, .68, 0)], [.5, srgb(1, .88, .63)], [1, srgb(1, .68, 0)]], alphaKeys: [[0, 1], [1, 0]], sizeKeys: [[0, 1], [1, 0]] }, count(3, 5));
    emit({ layer: spark, cone: [20, 0], speed: [2, 2], life: [.15, .25], size: [.1, .2], stretch: 3,
      colorKeys: [[0, red], [.55, srgb(1, .77, 0)], [1, red]], alphaKeys: [[0, 0], [.1, 1], [.59, 1], [1, 0]], sizeKeys: [[0, 1], [.62, .61], [1, 0]] }, count(8, 12));
    engine.add(particles, time, fxLook);
  }

  return { play, draw: engine.draw, clear: engine.clear, dispose: engine.dispose };
}
