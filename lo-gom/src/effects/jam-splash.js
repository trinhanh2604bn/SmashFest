// A jam jar bursting: the game's JamJar_<Flavor>_ExplodeParticle prefab (ZIP: Assets/GameObject), rebuilt from its
// nine particle systems. Unity units (one jar is 1 unit wide) and the emitter's own axes: x to the right of the
// screen, y up, z away from the camera. Every system bursts once at the jar's centre.
//   SplahImage      1 Splash01 splat, 1.3 units, at y .3, growing from half size; gone after .2 s (fades from 50%).
//   SplahExplosion  15–20 Drop02 beads thrown out across the screen from a .46-unit ring at 6–8 units/s,
//                   .1–.2 units, falling (gravity .8–1), shrinking to nothing over .3–.5 s.
//   SplahDrop       two bursts (0 s and .04 s) of 15–20 flavour drops (DropRed, DropBlue…) from y −.29 in a 35°
//                   cone tipped 140° back (up and toward the camera), 5–8 units/s, .2–.3 units, stretched along
//                   their flight; .5–.7 s, shrinking to a quarter by 77% of their life, then to nothing.
//   SplahDrop01     20–30 more in a 70° cone tipped 115°, 3–5 units/s, .2–.25 units.
//   GlassPieces     8–12 / 3–5 / 2–3 glass shards (Glass01–06 of the flavour), .05–.2 / .2–.4 / .5–.6 units,
//                   from a .4-unit ring at 3–7 units/s, spinning, gravity 1–1.2, 71% opaque, fading from half
//                   of their .6–.9 s and shrinking from 70%.
//   Smoke           15–20 additive smoke_13 puffs on a flat .4-unit ring, 1–1.5 units, in the jam colour, rising
//                   to 31% at a fifth of their .35–.5 s.
//   Spark           15–20 additive glow01 streaks, 3–5 units/s, .05–.1 units, stretched twice their width.
// A jar that breaks on the sand (the _Ground_ prefab) has no SplahExplosion. A 1×3 jar repeats the splash at both
// ends with fuller drop bursts (30, 30 and 40).
// tuning.jamFx* : Size scales the whole burst (see play()), Amount the number of particles, Speed plays it faster
// or slower, Glow its opacity, Hue/Tint mixes in a colour over every flavour.
import splashUrl from './jam/Splash01.webp?url';
import beadUrl from './jam/Drop02.webp?url';
import smokeUrl from './smoke_13.png?url';
import glowUrl from './glow01.png?url';
import { tuning } from '../tuning.js';
import { amount, count, createSpriteBursts, srgb, unit } from './sprite-bursts.js';
import { Vector3 } from 'three';

const sprites = import.meta.glob('./jam/*.webp', { eager: true, query: '?url', import: 'default' });
const spriteUrl = name => sprites[`./jam/${name}.webp`];

// Start colours of each flavour's prefab: the splat, beads and smoke; the drops; the glass.
const flavours = {
  Blueberry: { drop: 'DropBlue', glass: 'Blueberry', jam: srgb(0, .612, 1), drops: srgb(.325, .737, 1), shards: srgb(.646, .92, 1) },
  Grapes: { drop: 'DropPink', glass: 'Grapes', jam: srgb(.945, 0, 1), drops: srgb(.98, .667, 1), shards: srgb(.98, .667, 1) },
  Honey: { drop: 'DropYellow', glass: 'Honey', jam: srgb(1, .773, 0), drops: srgb(1, .82, .318), shards: srgb(1, .941, .647) },
  Strawberry: { drop: 'DropRed', glass: 'Strawberry', jam: srgb(1, 0, .345), drops: srgb(1, .714, .812), shards: srgb(1, .675, .727) },
  Apricot: { drop: 'DropOrange', glass: 'Honey', jam: srgb(1, .506, 0), drops: srgb(1, .747, .486), shards: srgb(1, .872, .647) },
  Plum: { drop: 'DropPlum', glass: 'Blueberry', jam: srgb(.416, .22, .859), drops: srgb(.71, .58, 1), shards: srgb(1, .825, .741) },
};
const fxLook = () => ({ speed: tuning.jamFxSpeed, glow: tuning.jamFxGlow, hue: tuning.jamFxHue, tint: tuning.jamFxTint });
const sparkColor = srgb(1, .664, 0);

export function createJamSplash(scene, camera) {
  const engine = createSpriteBursts(scene);
  const right = new Vector3();
  const away = new Vector3();
  const up = new Vector3(0, 1, 0);
  const basis = { x: right, y: up, z: away };
  const layer = (url, options = {}) => engine.layer(url, { ...options, velocityScale: (options.velocityScale ?? .05) * unit });
  const emit = (list, spec, origin, scale, n) => engine.emit(list, spec, origin, basis, scale, amount(n, tuning.jamFxAmount));

  // point: the jar's centre (or where it hit the sand); axis: its long side for a 1×N jar; length: N.
  function play({ point, flavour, length = 1, axis = null, onGround = false, size = 1 }, time) {
    const look = flavours[flavour] ?? flavours.Strawberry;
    camera.getWorldDirection(away);
    away.y = 0;
    if (away.lengthSq() < 1e-6) away.set(0, 0, -1);
    away.normalize();
    right.set(-away.z, 0, away.x);
    // The prefab's own size: its root and every system are at scale 1 (scalingMode Local), so tuning.jamFxSize
    // defaults to 1; it scales sizes, speeds and distances together.
    const scale = unit * size * tuning.jamFxSize;
    const splat = layer(splashUrl, { order: 9 });
    const bead = layer(beadUrl);
    const drop = layer(spriteUrl(look.drop), { velocityScale: .05 });
    const drop01 = layer(spriteUrl(look.drop), { velocityScale: .04 });
    const glass = Array.from({ length: 6 }, (_, i) => layer(spriteUrl(`Glass0${i + 1}_${look.glass}`), { order: 8 }));
    const smoke = layer(smokeUrl, { additive: true, velocityScale: .12, order: 7 });
    const spark = layer(glowUrl, { additive: true, velocityScale: .01, order: 10 });
    const pickGlass = () => glass[Math.floor(Math.random() * glass.length)];
    const big = length >= 3;
    const particles = [];
    const centres = big && axis
      ? [-1, 1].map(side => point.clone().addScaledVector(axis, side * (length - 1) / 2 * scale))
      : [point];
    for (const centre of centres) {
      emit(particles, { layer: splat, color: look.jam, life: [.2, .2], size: [1.3, 1.3], y: .3, kind: 'splat' }, centre, scale, 1);
      if (!onGround) emit(particles, { layer: bead, color: look.jam, ring: .46, speed: [6, 8], life: [.3, .5], size: [.1, .2],
        gravity: [.8, 1], kind: 'shrink' }, centre, scale, count(15, 20));
      const drops = { color: look.drops, y: -.29, life: [.5, .7], gravity: [.8, 1], stretch: 1, kind: 'drop' };
      emit(particles, { ...drops, layer: drop, cone: [35, -140], speed: [5, 8], size: [.2, .3] }, centre, scale, big ? 30 : count(15, 20));
      emit(particles, { ...drops, layer: drop, cone: [35, -140], speed: [5, 8], size: [.2, .3], delay: .04 }, centre, scale, big ? 30 : count(15, 20));
      emit(particles, { ...drops, layer: drop01, cone: [70, -115], radius: .2, speed: [3, 5], size: [.2, .25] }, centre, scale, big ? 40 : count(20, 30));
      const shards = { pick: pickGlass, color: look.shards, alpha: .706, ring: .4, speed: [3, 7], life: [.6, .9], gravity: [1, 1.2],
        spin: [Math.PI, Math.PI * 2.5], kind: 'glass' };
      emit(particles, { ...shards, size: [.05, .2] }, centre, scale, count(8, 12));
      emit(particles, { ...shards, size: [.2, .4] }, centre, scale, count(3, 5));
      emit(particles, { ...shards, size: [.5, .6] }, centre, scale, count(2, 3));
    }
    emit(particles, { layer: smoke, color: look.jam, ring: .4, flat: true, life: [.35, .5], size: [1, 1.5], spin: [Math.PI / 2, Math.PI],
      kind: 'smoke' }, point, scale, count(15, 20));
    emit(particles, { layer: spark, color: sparkColor, ring: .06, speed: [3, 5], life: [.3, .5], size: [.05, .1], stretch: 2,
      kind: 'spark' }, point.clone().setY(point.y + .3 * scale), scale, count(15, 20));
    engine.add(particles, time, fxLook);
  }

  return { play, draw: engine.draw, clear: engine.clear, dispose: engine.dispose };
}
