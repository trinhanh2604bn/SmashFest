// The flash where a ball first strikes an object: ParticleType.BallObjectFirstHit, the game's
// CannonBallHitObjectParticle prefab (ZIP: Assets/GameObject), two additive particle systems drawn white:
//   Smoke: a burst of 10–20 smoke_13 puffs on a flat ring (radius .4 units, outer 37%), 1–1.5 units wide,
//   growing from nothing (t(2 − t)), turning 90–180°/s, rising 0–.5 units/s; alpha climbs to .59–.78 at a
//   fifth of their .35–.5 s, then falls to nothing.
//   Spark: 15–20 glow01 streaks flung out in the plane facing the camera at 3–5 units/s, .1–.2 units wide and
//   stretched to twice that along their flight (stretched billboards), shrinking (1 − t²); opaque until 77%
//   of their .2–.3 s, then gone.
// On top, so the hit reads at a glance on the bright sand, a glow01 flash 2.6 units across (its bright core
// about a third of that) pops for .12 s (this build's own addition). tuning.hitFxSize scales sizes and distances;
// hitFlashSize, hitSmokeSize, hitSparkSize and hitSparkReach each layer on top of it; tuning.hitFxGlow the brightness;
// hitFxAmount the number of puffs and sparks; hitFxSpeed plays it faster or slower; hitFlashTime the flash's length;
// hitFxHue / hitFxTint mix a colour into the white sprites.
import { AdditiveBlending, Color, Sprite, SpriteMaterial, TextureLoader, Vector3, SRGBColorSpace } from 'three';
import smokeUrl from './effects/smoke_13.png?url';
import glowUrl from './effects/glow01.png?url';
import { tuning } from './tuning.js';

const unit = .706;
// Room for the Amount slider at its top (×3 the prefab's 20).
const smokeMax = 60;
const sparkMax = 60;
const white = new Color(1, 1, 1);
const tint = new Color();
const tintColor = new Color();
const many = (min, max) => Math.min(60, Math.round(random(min, max) * Math.max(0, tuning.hitFxAmount)));
const effectLimit = 4;
const random = (min, max) => min + Math.random() * (max - min);

export function createHitEffect(scene) {
  const loader = new TextureLoader();
  const textures = [smokeUrl, glowUrl].map(url => {
    const texture = loader.load(url);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  });
  const [smokeTexture, glowTexture] = textures;
  const viewVelocity = new Vector3();
  const makeSprite = (map, spark) => {
    const material = new SpriteMaterial({ map, blending: AdditiveBlending, transparent: true, depthWrite: false, depthTest: false, toneMapped: false });
    const sprite = new Sprite(material);
    sprite.visible = false;
    // Drawn over the table so the hit always reads.
    sprite.renderOrder = 10;
    if (spark) {
      const velocity = new Vector3();
      sprite.userData.velocity = velocity;
      // Stretched billboard: the streak's long side follows its flight on screen.
      sprite.onBeforeRender = (_renderer, _scene, camera) => {
        viewVelocity.copy(velocity).transformDirection(camera.matrixWorldInverse);
        material.rotation = Math.atan2(-viewVelocity.x, viewVelocity.y);
      };
    }
    scene.add(sprite);
    return sprite;
  };
  const slots = Array.from({ length: effectLimit }, () => ({
    flash: makeSprite(glowTexture, false),
    smoke: Array.from({ length: smokeMax }, () => makeSprite(smokeTexture, false)),
    sparks: Array.from({ length: sparkMax }, () => makeSprite(glowTexture, true)),
    effect: null,
  }));
  let next = 0;

  function play({ x, y, z }, time) {
    const slot = slots[next];
    next = (next + 1) % effectLimit;
    const smoke = Array.from({ length: many(10, 20) }, () => {
      const angle = random(0, Math.PI * 2);
      const radius = .4 * random(.63, 1);
      return {
        life: random(.35, .5), size: random(1, 1.5), turn: random(Math.PI / 2, Math.PI) * (Math.random() < .5 ? -1 : 1),
        start: random(0, Math.PI * 2), x: Math.cos(angle) * radius, z: Math.sin(angle) * radius,
        rise: random(0, .5), peak: random(.5882353, .78431374),
      };
    });
    const sparks = Array.from({ length: many(15, 20) }, () => {
      const angle = random(0, Math.PI * 2);
      const from = .06 * Math.random();
      const speed = random(3, 5);
      return {
        life: random(.2, .3), size: random(.1, .2), speed,
        x: Math.cos(angle) * from, y: Math.sin(angle) * from, dx: Math.cos(angle), dy: Math.sin(angle),
      };
    });
    slot.effect = { x, y, z, time, smoke, sparks };
  }

  function draw(time) {
    const size = tuning.hitFxSize * unit;
    const glow = tuning.hitFxGlow;
    const speed = Math.max(.05, tuning.hitFxSpeed);
    tintColor.setHSL((tuning.hitFxHue % 360) / 360, 1, .6, SRGBColorSpace);
    tint.copy(white).lerp(tintColor, Math.min(1, tuning.hitFxTint));
    for (const slot of slots) {
      const effect = slot.effect;
      // Seconds into the effect at its own speed.
      const elapsed = effect ? (time - effect.time) * speed : Infinity;
      const flashAge = effect ? elapsed / Math.max(.01, tuning.hitFlashTime) : 1;
      for (const sprite of [slot.flash, ...slot.smoke, ...slot.sparks]) sprite.material.color.copy(tint);
      slot.flash.visible = flashAge >= 0 && flashAge < 1 && size > 0;
      if (slot.flash.visible) {
        slot.flash.material.opacity = Math.min(1, (1 - flashAge) ** 1.5 * glow);
        slot.flash.position.set(effect.x, effect.y, effect.z);
        slot.flash.scale.setScalar(2.6 * (.6 + .4 * flashAge) * size * tuning.hitFlashSize);
      }
      slot.smoke.forEach((sprite, index) => {
        const particle = effect?.smoke[index];
        const age = particle ? elapsed / particle.life : 1;
        sprite.visible = !!particle && age >= 0 && age < 1 && size > 0;
        if (!sprite.visible) return;
        const seconds = age * particle.life;
        const alpha = age < .2 ? particle.peak * age / .2 : particle.peak * (1 - age) / .8;
        sprite.material.opacity = Math.min(1, alpha * glow);
        sprite.material.rotation = particle.start + particle.turn * seconds;
        sprite.position.set(effect.x + particle.x * size, effect.y + particle.rise * seconds * size, effect.z + particle.z * size);
        sprite.scale.setScalar(particle.size * age * (2 - age) * size * tuning.hitSmokeSize);
      });
      slot.sparks.forEach((sprite, index) => {
        const particle = effect?.sparks[index];
        const age = particle ? elapsed / particle.life : 1;
        sprite.visible = !!particle && age >= 0 && age < 1 && size > 0;
        if (!sprite.visible) return;
        const seconds = age * particle.life;
        const travel = particle.speed * seconds * tuning.hitSparkReach;
        sprite.material.opacity = Math.min(1, (age < .77 ? 1 : (1 - age) / .23) * glow);
        sprite.position.set(effect.x + (particle.x + particle.dx * travel) * size, effect.y + (particle.y + particle.dy * travel) * size, effect.z);
        sprite.userData.velocity.set(particle.dx, particle.dy, 0);
        const width = particle.size * (1 - age * age);
        sprite.scale.set(width * size * tuning.hitSparkSize, (width * 2 + particle.speed * .01) * size * tuning.hitSparkSize, 1);
      });
      if (effect && slot.smoke.every(sprite => !sprite.visible) && slot.sparks.every(sprite => !sprite.visible) && elapsed > Math.max(.5, tuning.hitFlashTime)) slot.effect = null;
    }
  }

  function clear() {
    for (const slot of slots) {
      slot.effect = null;
      [slot.flash, ...slot.smoke, ...slot.sparks].forEach(sprite => { sprite.visible = false; });
    }
  }

  return { play, draw, clear };
}
