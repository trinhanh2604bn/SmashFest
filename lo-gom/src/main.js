import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  ballRadius, disposeGroup, frameCamera, fromUnity, makeArena, makeBall, makeCannon, makeTable, shoreRig, unityScale,
  targetHeight, targetWidth,
} from './arena.js';
import { cloneArenaModel, ensureModels, ensureTargetModels, loadArenaModels, makeFittedModel } from './models.js';
import { levelSpecs, loadOriginalLevel, originalLoop } from './original-levels.js';
import { createOriginalAudio } from './original-audio.js';
import { onTuning, tuning } from './tuning.js';
import { createOriginalUi } from './original-ui.js';
import { originalAsset, unit } from './original-catalog.js';
import { levels } from './levels.js';
import { metalTargets } from './metal-catalog.js';
import { createWorkbench } from './editor/workbench.js';
import { onLanguage, tx } from './editor/i18n.js';
import { createAssetRoom } from './asset-room.js';
import { getReskin, lightingPatch, refreshGameLook, reskinKey, setGameLight, setGameReskins, skinDefaults, trackReskin } from './reskins.js';
import { createRoundScore, earnedStars, formatPoints } from './round-score.js';
import '@fontsource-variable/nunito/wght.css';
import { createImpactPlayfield } from './impact-playfield.js';
import { createCannonFire } from './effects/cannon-fire.js';
import { createGroundDust } from './effects/ground-dust.js';
import { configureImpactWorld, floorGroup, gravity, makeBallShape, shotMass } from '../../shared/impact/target-impact.js';
import { createImpactFeedback } from '../../shared/impact/impact-feedback.js';
import { createHitEffect } from './hit-effect.js';
import { createOpeningRockets } from './opening-rockets.js';
import shotUrl from '../../shared/impact/sfx/cannon.ogg?url';
import './style.css';

const get = id => document.getElementById(id);
const ui = Object.fromEntries([
  'arena', 'sound', 'reset', 'level-number', 'level-name', 'shots', 'targets', 'stage',
  'start', 'advance', 'result-kicker', 'last-shot', 'score', 'round-points', 'combo', 'stars',
  'hint', 'levels', 'result', 'result-title', 'result-detail', 'retry', 'next', 'error',
].map(id => [id, get(id)]));

// TimeManager.fixedDeltaTime in the supplied physics data.
const fixedStep = .01;
// Settling a new stage: after the first .15 s window (objects drop the 4 mm they are placed above their
// support), it ends with the first window in which no object shifted more than 1 cm or tipped more than
// 1.5°. A stage that keeps moving (some stacks collapse) settles for up to 3 s as before, so it still
// opens on the fallen pile. Speed is a poor guide here: objects in a stack keep a few millimetres of contact
// jitter while they are awake.
const settleWindow = 15;
const settleLimit = 300;
const settleShift = .01;
const settleTilt = Math.cos(THREE.MathUtils.degToRad(1.5));
// Settling runs in slices of at most this many milliseconds a frame, so it never blocks the page; behind the
// (still) loading screen it takes bigger slices and the hidden table is not drawn.
const settleBudget = 24;
const settleBudgetBehind = 50;
// Cannon's sleep limit for targets (impact-playfield.js); a rider adds its table's speed to it.
const riderSleepSpeed = .12;
// In play a target rests once it stays put (settleShift, settleTilt) through two windows of this many steps.
const restWindow = 25;
// Runs fn soon as a task of its own, so the page can draw and take input in between, without waiting for a
// frame: a page drawing nothing (the table behind the loading screen) gets few.
const taskChannel = new MessageChannel();
const taskQueue = [];
taskChannel.port1.onmessage = () => taskQueue.shift()?.();
const nextTask = fn => {
  taskQueue.push(fn);
  taskChannel.port2.postMessage(0);
};
// The body's up axis in the world.
const upOf = ({ x, y, z, w }) => [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
const deckTop = 1.34;
const pieceGap = .706;
const tierHeight = targetHeight + .003;
const ballDamping = .12;
const slideSpeed = .88;
const slideFrequency = 1.5;
const liftHeight = .75;
const liftFrequency = 1.55;
const shotCooldown = .34;
// Cannon.TryShoot in the game: the ball leaves at 180 units/s under the scene's 25 units/s² gravity
// on the low arc, so it reaches the tables almost flat in a fifth of a second. Just before its first
// contact Ball.ApplySlowBeforeFirstHit slows it (here to the tuned contact speed) and halves its spin.
// Ball.CheckForDestroy: a ball that has stopped (3 units/s or slower) fades out after 0.5 s; on the sand it
// rolls on for 1.5 s, then fades. These and the other gameplay values live in tuning.js (the Tuning tab).
const originalShotSpeed = () => tuning.shotSpeed * unityScale;
const originalGravity = () => tuning.gravity * unityScale;
// Ball.BallMass 1.5 game units against a can's 1, in this game's kilograms per unit.
const originalBallMass = () => tuning.ballMass * tuning.massScale;
const ballStopSpeed = () => tuning.stopSpeed * unityScale;
const readyHint = ['Chạm hoặc nhấp vào mục tiêu để bắn', 'Tap or click a target to shoot'];
const settlingHint = ['Hết đạn · Đang chờ vật thể dừng lại', 'Out of balls · Waiting for objects to stop'];

function tableFootprint(layout) {
  const base = layout.pieces.filter(([, tier]) => tier === 0);
  const xs = base.map(([x]) => x * pieceGap);
  const zs = base.map(([, , z]) => z * pieceGap);
  const [minX, maxX] = [Math.min(...xs), Math.max(...xs)];
  const [minZ, maxZ] = [Math.min(...zs), Math.max(...zs)];
  const padding = targetWidth + (layout.margin ?? .22);
  return {
    width: Math.max(2.35, maxX - minX + padding),
    depth: layout.depth ?? Math.max(.96, maxZ - minZ + padding),
    x: (minX + maxX) / 2,
    z: (minZ + maxZ) / 2,
  };
}

async function start() {
  let hint = ['Đang tải mô hình 3D…', 'Loading 3D models…'];
  function renderHint() {
    const text = tx(...hint);
    if (ui.hint.textContent !== text) ui.hint.textContent = text;
  }
  function setHint(...labels) {
    hint = labels;
    renderHint();
  }
  onLanguage(renderHint);
  renderHint();
  await loadArenaModels();
  const { scene, camera, renderer, scenery, updateClouds, backdrop, workshopLighting } = makeArena(ui.arena);
  const canvas = renderer.domElement;
  // The lacquer streak on every model follows the scene's key light (reskins.js, game look).
  setGameLight(workshopLighting.key.position.clone().sub(workshopLighting.key.target.position));
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'Dùng phím mũi tên để ngắm và phím cách để bắn');

  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -gravity, 0), allowSleep: true });
  const surfaces = configureImpactWorld(world);
  const floor = new CANNON.Body({
    shape: new CANNON.Plane(), mass: 0, material: surfaces.floor, collisionFilterGroup: floorGroup,
  });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  // A static body's bounds are only computed on creation; refresh them now that the plane lies flat, or SAP
  // broadphase keeps the upright plane's bounds (z <= 0) and anything in front of the tables falls through the sand.
  floor.aabbNeedsUpdate = true;
  world.addBody(floor);
  const feedback = createImpactFeedback(scene, true);
  const hitEffect = createHitEffect(scene);
  let score = createRoundScore();
  let pendingCombo;
  let comboAt = -Infinity;
  // The original levels play the game's own clips (Audio.AudioHelper) for every effect and music.
  const sfx = createOriginalAudio();
  const cannonFire = createCannonFire(scene);
  const groundDust = createGroundDust(scene);
  const barrelDirection = new THREE.Vector3();
  const playfield = createImpactPlayfield({ scene, camera, world, floor, surfaces, feedback, deckTop, step: fixedStep,
    // BasicObject.OnGroundHit: an object breaks on the sand with its own sound (PlayBreakAudio) and a puff of sand
    // (ObjectGroundHit).
    onLanded(target, fractured, point) {
      if (!target.asset.original) return;
      if (!target.asset.jar || fractured) {
        sfx.play(target.asset.breakSound);
        originalUi.haptic(breakStrength(target));
      }
      if (point) groundDust.play(new THREE.Vector3(point.x, 0, point.z), time);
    },
    // A paint jar breaks under the ball, which flies on through it: Ball.ApplyCutoffOnBreak keeps half its
    // speed on the first break and 80% on the next four.
    onBroken(target) {
      if (!target.asset.original) return;
      sfx.play(target.asset.breakSound);
      originalUi.haptic(breakStrength(target));
      const ball = balls.find(entry => entry.body.hitBody === target.body);
      if (!ball) return;
      if (ball.jarVelocity) {
        ball.jarVelocity.scale(ball.jars < 5 ? [1 - tuning.jarCut, ...Array(4).fill(1 - tuning.jarCutNext)][ball.jars] : 1, ball.body.velocity);
        ball.jars++;
        ball.jarVelocity = null;
      }
      ball.body.hitBody = undefined;
    },
    onScored(shotId) {
      const hit = score.hitTarget(shotId);
      if (!hit) return;
      ui.score.textContent = formatPoints(score.points);
      if (hit.title && (!pendingCombo || hit.count >= pendingCombo.count)) pendingCombo = hit;
    },
  });
  const openingRockets = createOpeningRockets({ scene, sfx, playfield, hitEffect });

  const cannon = makeCannon();
  scene.add(cannon.group);
  // Older layouts frame their first-person view around the cannon pivot standing on the sand.
  cannon.place(new THREE.Vector3(0, .435, 4.4), .95);
  const pivotPosition = cannon.pivot.getWorldPosition(new THREE.Vector3());
  const cameraAnchor = pivotPosition.clone();
  const shotSound = new Audio(shotUrl);
  shotSound.preload = 'auto';
  shotSound.volume = .55;
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(.15, .182, 36),
    new THREE.MeshBasicMaterial({ color: '#ffe49e', depthTest: false, transparent: true, opacity: .93 }),
  );
  reticle.renderOrder = 10;
  reticle.visible = false;
  scene.add(reticle);

  const pointer = new THREE.Vector2();
  const neutralAim = new THREE.Vector3(0, 1.65, 0);
  const targetPoint = new THREE.Vector3();
  const aimDirection = new THREE.Vector3();
  const aimRay = new THREE.Raycaster();
  const aimPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  let showingAim = false;

  let levelIndex = 0;
  let stageIndex = 0;
  let shots = 0;
  let time = 0;
  let stageTime = 0;
  let lastShot = -Infinity;
  let movingSince = 0;
  let state = 'loading';
  let table;
  let stageFrame;
  let balls = [];
  let ballDragZ = -Infinity;
  // The editor workbench (control panel) starts once the game is set up; until then nothing calls it.
  let editor = { showStage() {}, record() {} };
  const attemptListeners = new Set();
  const levelListeners = new Set();
  let roundStartedAt = performance.now();
  let roundFrames = [];
  const recentFrames = [];
  let spawn = new Map();
  let settledFor = 0;
  // The stage being settled, a slice a frame (see loadStage).
  let settleJob = null;
  const markTargets = () => playfield.targets.map(target => ({ target, position: target.body.position.clone(), up: upOf(target.body.quaternion) }));
  const stayedPut = ({ target: { body }, position, up }) => {
    const [x, y, z] = upOf(body.quaternion);
    return body.position.distanceTo(position) < settleShift && x * up[0] + y * up[1] + z * up[2] > settleTilt;
  };

  // Steps the settling stage until the deadline. Objects are placed at rest, so they stop shifting within a
  // few windows. Waiting for Cannon to put every one to sleep instead ran the whole three seconds on most
  // levels, and froze the page for seconds on big ones.
  function settleSome(job, deadline) {
    while (job.steps < settleLimit) {
      playfield.step(time, true);
      job.steps++;
      if (job.steps % settleWindow === 0) {
        if (job.marks) {
          job.still = new Set(job.marks.filter(stayedPut).map(entry => entry.target));
          if (job.still.size === job.marks.length) break;
        }
        job.marks = markTargets();
      }
      if (performance.now() >= deadline) return;
    }
    settleJob = null;
    settledFor = job.steps * fixedStep;
    job.finish(job.still);
    job.resolve(true);
  }

  function cancelSettle() {
    if (!settleJob) return;
    settleJob.resolve(false);
    settleJob = null;
  }
  const room=createAssetRoom(renderer,scene,feedback,{ ...workshopLighting, camera, audio: sfx });
  function connectReskins(store) {
    let rows = new Map();
    let shared;
    let initialized = false;
    let lightingReady = false;
    const refresh = (useGameBaseline = false) => {
      setGameReskins(scene, [...rows.values()], shared);
      room.refreshSkins(useGameBaseline);
    };
    store.watch('reskins', incoming => {
      if (!incoming) return;
      rows = new Map(incoming.filter(row => row?.skin && typeof row.id === 'string').map(row => [row.id, row]));
      const first = !initialized;
      initialized = true;
      refresh(first);
    });
    store.watch('workshopLighting', incoming => {
      if (!incoming) return;
      shared = incoming.find(row => row.id === 'global');
      const first = !lightingReady;
      lightingReady = true;
      refresh(first);
    });
    room.setSkinStore({
      writable: store.canEdit && store.canWrite,
      get ready() { return initialized && lightingReady; },
      get canUndo() { return !!shared?.previous; },
      get lighting() { return shared?.lighting; },
      hasModel: key => rows.has(key),
      hasActiveModel: key => state !== 'menu' && !!table && (key === 'cannon' || key === 'table'
        || playfield.targets.some(target => reskinKey(target.asset) === key)),
      async change(key, look) {
        if (look) {
          const before = getReskin(key) ?? skinDefaults;
          const base = rows.get(key);
          const changed = Object.fromEntries(Object.entries(look.skin ?? {}).filter(([name, value]) => value !== before[name]));
          const row = { skin: { ...base?.skin, ...changed }, model: look.model };
          if (shared?.fields) {
            row.lightingOverrides = { ...base?.lightingOverrides };
            for (const [name, value] of Object.entries(lightingPatch(changed))) {
              if (shared.fields[name]) row.lightingOverrides[name] = { revision: shared.fields[name], value };
            }
          }
          await store.set(`reskins/${key}`, row);
          rows.set(key, { id: key, ...row });
        } else {
          await store.remove(`reskins/${key}`);
          rows.delete(key);
        }
        refresh();
      },
      async applyLighting(changes) {
        const patch = lightingPatch(changes);
        const revision = crypto.randomUUID();
        const next = {
          fields: { ...shared?.fields, ...Object.fromEntries(Object.keys(patch).map(name => [name, revision])) },
          lighting: { ...shared?.lighting, ...patch },
          previous: { fields: shared?.fields ?? {}, lighting: shared?.lighting ?? {} },
        };
        await store.set('workshopLighting/global', next);
        shared = next;
        refresh();
      },
      async undoLighting() {
        const previous = shared?.previous;
        if (!previous) return;
        await store.set('workshopLighting/global', previous);
        shared = previous;
        refresh();
      },
    });
  }
  // Original levels use the game's own HUD, loading screen, New Item cards and win and offer popups.
  const originalUi = createOriginalUi(document.querySelector('.game'), {
    audio: sfx,
    onSound: () => ui.sound.click(),
    onRestart: () => loadLevel(levelIndex),
    // Home page Play: the PrelevelPopup for the level the player has reached, then the level if a life is left.
    onPlay: () => playFromHome(),
    // Exit in the gameplay menu: ExitPopup first.
    onExit: () => exitLevel(),
  });

  // A level needs a life: with none left, MoreLivesPopup offers a refill. Resolves true when one is there.
  async function haveLife() {
    if (originalUi.lives.count > 0) return true;
    return await originalUi.moreLives() === 'refilled';
  }

  async function playFromHome() {
    const index = progressIndex();
    const { level, difficulty = 0 } = levels[index].original ?? {};
    // Without a life MoreLivesPopup comes first, so a booster is never spent on a level that cannot start.
    if (!await haveLife()) return;
    if (await originalUi.prelevel({ number: level ?? 1, difficulty, type: 'menu' }) !== 'play') return;
    loadLevel(index);
  }

  // ExitPopup: Quit gives the level up (FailReason.Quit), the close button goes back to the game.
  async function exitLevel() {
    if (!levels[levelIndex].original || !['playing', 'won', 'lost'].includes(state)) return goHome();
    const token = loadToken;
    const resume = state;
    state = 'paused';
    const choice = await originalUi.confirmExit(levels[levelIndex].original.difficulty, levels[levelIndex].original.level);
    if (token !== loadToken) return;
    if (choice === 'quit') failLevel();
    else state = resume;
  }

  // A lost or abandoned level costs a life, then PrelevelPopup offers Try Again; its close button goes home.
  async function failLevel() {
    const token = loadToken;
    state = 'lost';
    openingRockets.clear();
    originalUi.lives.lose();
    originalUi.streakLost();
    const { level, difficulty = 0 } = levels[levelIndex].original;
    if (!await haveLife() || token !== loadToken) { if (token === loadToken) goHome(); return; }
    const choice = await originalUi.prelevel({ number: level, difficulty, type: 'tryAgain' });
    if (token !== loadToken) return;
    if (choice === 'play') loadLevel(levelIndex);
    else goHome();
  }

  // The player's progress (the original level number reached), kept in the browser like the game's save.
  function progressIndex() {
    let saved = 1;
    try { saved = Number(localStorage.getItem('smashfest.level')) || 1; } catch {}
    const index = levels.findIndex(level => level.original?.level === saved);
    return index < 0 ? 0 : index;
  }
  function saveProgress(index) {
    const number = levels[index]?.original?.level;
    if (number) try { localStorage.setItem('smashfest.level', String(number)); } catch {}
  }

  // HapticManager.PlayObjectBreak: stronger for bigger objects (a 2x–5x block shakes more than a single can).
  function breakStrength(target) {
    const cells = Number(/_(\d)[xy]$/.exec(target.asset.modelKey ?? '')?.[1] ?? 1);
    return Math.min(1.6, .6 + .2 * cells);
  }

  function goHome() {
    loadToken++;
    cancelSettle();
    openingRockets.clear();
    sfx.clear();
    state = 'menu';
    holding = false;
    originalUi.active = false;
    const level = levels[progressIndex()];
    originalUi.showHome({ number: level.original?.level ?? 1, difficulty: level.original?.difficulty ?? 0 });
  }

  function updateHud() {
    const level = levels[levelIndex];
    originalUi.setBalls(shots);
    ui['level-number'].textContent = String(levelIndex + 1).padStart(2, '0');
    ui['level-name'].textContent = level.name;
    ui.shots.textContent = shots;
    ui.score.textContent = formatPoints(score.points);
    ui.targets.textContent = playfield.targets.length;
    ui.stage.textContent = `${stageIndex + 1}/${level.stages.length}`;
    ui.levels.value = String(levelIndex);
  }

  function attach(view, body) {
    world.addBody(body);
    scene.add(view);
    view.position.copy(body.position);
    view.quaternion.copy(body.quaternion);
    return { view, body };
  }

  function remove({ view, body, visual }) {
    world.removeBody(body);
    visual?.dispose();
    disposeGroup(view);
  }

  // A table from a level file: pos is the pivot on the deck top (StagesRoot sits 1 unit down), dim the
  // interior width, depth and the deck centre's offset along the table's z, rot a turn about y.
  function originalDeck(table, sandMaterial) {
    const pivot = fromUnity([table.pos[0], table.pos[1] - 1, table.pos[2]]);
    const yaw = -2 * Math.atan2(table.rot[1], table.rot[3]);
    const width = table.dim[0] * unit;
    const depthSize = table.dim[1] * unit;
    const offset = -table.dim[2] * unit;
    return {
      pivot, yaw, width, depth: depthSize, rise: pivot.y - deckTop,
      x: pivot.x + Math.sin(yaw) * offset, z: pivot.z + Math.cos(yaw) * offset,
      rig: makeTable(width, depthSize, deckTop, sandMaterial),
    };
  }

  function decksFootprint(decks) {
    const xs = decks.flatMap(deck => [deck.x - deck.width / 2, deck.x + deck.width / 2]);
    return {
      x: decks.reduce((sum, deck) => sum + deck.x, 0) / decks.length,
      z: decks.reduce((sum, deck) => sum + deck.z, 0) / decks.length,
      width: Math.max(...xs) - Math.min(...xs),
      depth: Math.max(...decks.map(deck => deck.depth)),
    };
  }

  // Table.LoadDataFromLevel: doRot turns the table rotSpd degrees a second about its pivot; movH slides it
  // between two world x positions and movV lifts it between two offsets, at movSpd, starting 0.5 s in.
  // Unity turns the other way round about y once z is flipped.
  function deckMotion({ rotate, moveH, moveV }) {
    if (rotate === undefined && !moveH && !moveV) return null;
    return {
      turn: rotate ? -THREE.MathUtils.degToRad(rotate) : 0,
      h: moveH && { min: moveH[0] * unit, max: moveH[1] * unit, sign: moveH[2] ? 1 : -1, speed: moveH[3] * unit },
      v: moveV && { min: moveV[0] * unit, max: moveV[1] * unit, sign: moveV[2] ? -1 : 1, speed: moveV[3] * unit },
    };
  }

  // Each original table is its own body turning about its pivot, so tables can move on their own.
  function buildOriginalTables(original, decks, thickness) {
    const parts = decks.map((deck, index) => {
      const data = original.tables[index];
      const motion = deckMotion(data);
      const centre = -data.dim[2] * unit;
      const body = new CANNON.Body({
        type: motion ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
        allowSleep: false,
        // A moving table never wakes its sleeping riders by its own motion: they ride it (rideTables).
        sleepSpeedLimit: Infinity,
        position: new CANNON.Vec3(deck.pivot.x, deckTop - thickness / 2 + deck.rise, deck.pivot.z),
        material: surfaces.deck,
      });
      body.quaternion.setFromEuler(0, deck.yaw, 0);
      // The deck collider covers the top plus its rim.
      body.addShape(new CANNON.Box(new CANNON.Vec3((deck.width + .12) / 2, thickness / 2, (deck.depth + .12) / 2)), new CANNON.Vec3(0, 0, centre));
      // Tables above the usual height stretch their pole like TablePoleScaler.
      if (deck.rise) deck.rig.setLift(deck.rise);
      deck.rig.view.position.set(0, 0, centre);
      const view = new THREE.Group();
      view.add(deck.rig.view);
      return { ...attach(view, body), deck, centre, motion, baseY: body.position.y, started: false };
    });
    const blockers = (original.blockers ?? []).map(makeBlocker).flat();
    const [first] = parts;
    table = {
      view: first.view, body: first.body, parts: [...parts, ...blockers],
      bodies: new Set([...parts, ...blockers].map(part => part.body)),
      baseX: first.body.position.x, baseY: first.body.position.y, thickness, setLift() {}, motion: null,
    };
    playfield.reset(first.body, parts.slice(1).map(part => part.body));
  }

  // Blocker: a sign on a pole hanging from above, between the cannon and the tables. Its root swings
  // between minPos and maxPos (x, y) over posHalfCycleDuration and the sign turns rotInSecEuler a second.
  // The model's first seven pieces are the pole; the rest is the turning sign around the root.
  function makeBlocker([width, z, start, minX, minY, maxX, maxY, halfCycle, startTurn, turnSpeed]) {
    const piece = (keepSign, scaleX) => {
      const { model } = cloneArenaModel('blocker');
      let index = 0;
      model.traverse(object => { if (object.isMesh) object.visible = (index++ >= 7) === keepSign; });
      model.rotation.y = Math.PI;
      const holder = new THREE.Group();
      holder.scale.set(unityScale * scaleX, unityScale, unityScale);
      holder.add(model);
      const view = new THREE.Group();
      view.add(holder);
      return trackReskin(view, 'blocker');
    };
    const motion = { z: -z * unityScale, start, min: [minX, minY], max: [maxX, maxY], halfCycle, startTurn, turnSpeed };
    const pole = new CANNON.Body({ type: CANNON.Body.KINEMATIC, material: surfaces.deck });
    pole.addShape(new CANNON.Box(new CANNON.Vec3(.15 * unityScale, 6.255 * unityScale, .25 * unityScale)), new CANNON.Vec3(0, 6.694 * unityScale, 0));
    const sign = new CANNON.Body({ type: CANNON.Body.KINEMATIC, material: surfaces.deck });
    sign.addShape(new CANNON.Box(new CANNON.Vec3(2.25 * width * unityScale, .435 * unityScale, .25 * unityScale)));
    const parts = [
      { ...attach(piece(false, 1), pole), blocker: 'pole', motion },
      { ...attach(piece(true, width), sign), blocker: 'sign', motion },
    ];
    parts.forEach(part => placeBlocker(part, 0, true));
    return parts;
  }

  const blockerTarget = new CANNON.Vec3();
  function placeBlocker(part, seconds, snap = false) {
    const { motion, body } = part;
    let t = motion.start;
    if (motion.halfCycle > 0) {
      const phase = (motion.start + seconds / motion.halfCycle) % 2;
      t = phase <= 1 ? phase : 2 - phase;
    }
    const x = THREE.MathUtils.lerp(motion.min[0], motion.max[0], t) * unityScale;
    // Blockers sit under the stage root, one unit down.
    const y = (THREE.MathUtils.lerp(motion.min[1], motion.max[1], t) - 1) * unityScale;
    blockerTarget.set(x, y, motion.z);
    const turn = part.blocker === 'sign' ? THREE.MathUtils.degToRad(motion.startTurn + motion.turnSpeed * seconds) : 0;
    if (snap) {
      body.position.copy(blockerTarget);
      body.quaternion.setFromEuler(0, 0, turn);
      body.velocity.setZero();
      return;
    }
    // cannon-es vsub with a target returns nothing, so scale in a second step.
    blockerTarget.vsub(body.position, body.velocity);
    body.velocity.scale(1 / fixedStep, body.velocity);
    body.angularVelocity.set(0, 0, part.blocker === 'sign' ? THREE.MathUtils.degToRad(motion.turnSpeed) : 0);
  }

  // Whether a point sits over a table's top, rim included.
  const riderPoint = new CANNON.Vec3();
  function overDeck(part, position) {
    if (position.y < part.body.position.y + table.thickness / 2 - .05) return false;
    part.body.pointToLocalFrame(position, riderPoint);
    return Math.abs(riderPoint.x) <= part.deck.width / 2 + .2 && Math.abs(riderPoint.z - part.centre) <= part.deck.depth / 2 + .2;
  }

  // Give targets resting on a table the table's change of speed, as Table does with an impulse. Sleeping
  // riders already move with the table (rideTables).
  function carryRiders(part, dvx, dvy) {
    for (const target of playfield.targets) {
      const { body } = target;
      if (target.landedAt !== null || body.sleepState === CANNON.Body.SLEEPING || !overDeck(part, body.position)) continue;
      body.velocity.x += dvx;
      body.velocity.y += dvy;
      body.wakeUp();
    }
  }

  // Objects at rest on a moving table sleep and ride it like part of it. Each step a sleeping rider takes the
  // table's own move, and its velocity is the table's at that point, so what touches it meets a moving
  // surface and a hit wakes it already moving with the table. Its sleep limit adds the table's speed there to
  // the usual one, so an object that comes to rest on the table again falls asleep as on a fixed table.
  // Keeping every rider awake for friction to carry cost a full physics step for each stacked object, and big
  // turning levels ran at a few frames a second.
  const riders = [];
  const deckTurn = new CANNON.Quaternion();
  const riderOffset = new CANNON.Vec3();
  function rideTables(beforeStep) {
    const movingDecks = table.parts.filter(part => part.motion && !part.blocker);
    if (beforeStep) {
      riders.length = 0;
      for (const part of movingDecks) {
        (part.lastPosition ??= new CANNON.Vec3()).copy(part.body.position);
        (part.lastQuaternion ??= new CANNON.Quaternion()).copy(part.body.quaternion);
      }
      for (const target of playfield.targets) {
        const { body, deckPart: part } = target;
        if (!part?.motion || target.landedAt !== null) continue;
        if (!overDeck(part, body.position)) {
          body.sleepSpeedLimit = riderSleepSpeed;
          continue;
        }
        const { velocity: v, angularVelocity: w, position: c } = part.body;
        const rx = body.position.x - c.x, ry = body.position.y - c.y, rz = body.position.z - c.z;
        const ux = v.x + w.y * rz - w.z * ry;
        const uy = v.y + w.z * rx - w.x * rz;
        const uz = v.z + w.x * ry - w.y * rx;
        body.sleepSpeedLimit = riderSleepSpeed + Math.sqrt(ux * ux + uy * uy + uz * uz + w.lengthSquared());
        if (body.sleepState !== CANNON.Body.SLEEPING || !playfield.hasSupport(body)) continue;
        body.velocity.set(ux, uy, uz);
        body.angularVelocity.copy(w);
        riders.push(target);
      }
      return;
    }
    for (const part of movingDecks) {
      if (!part.lastQuaternion) continue;
      (part.stepTurn ??= new CANNON.Quaternion());
      part.body.quaternion.mult(part.lastQuaternion.conjugate(deckTurn), part.stepTurn);
    }
    for (const { body, deckPart: part } of riders) {
      // Woken during the step: it moved itself.
      if (body.sleepState !== CANNON.Body.SLEEPING) continue;
      body.position.vsub(part.lastPosition, riderOffset);
      part.stepTurn.vmult(riderOffset, riderOffset);
      part.body.position.vadd(riderOffset, body.position);
      part.stepTurn.mult(body.quaternion, body.quaternion);
      body.quaternion.normalize();
      body.aabbNeedsUpdate = true;
    }
  }

  function moveOriginalTables() {
    const seconds = time - stageTime;
    for (const part of table.parts) {
      const { motion, body } = part;
      if (!motion) continue;
      if (part.blocker) {
        placeBlocker(part, seconds);
        continue;
      }
      body.angularVelocity.set(0, motion.turn * tuning.turnScale, 0);
      if (seconds < tuning.motionDelay || (!motion.h && !motion.v)) continue;
      let vx = body.velocity.x;
      let vy = body.velocity.y;
      if (motion.h) {
        if (!part.started) vx = motion.h.sign * motion.h.speed * tuning.moveScale;
        else if ((body.position.x <= motion.h.min && vx < 0) || (body.position.x >= motion.h.max && vx > 0)) vx = -vx;
      }
      if (motion.v) {
        const offset = body.position.y - part.baseY;
        if (!part.started) vy = motion.v.sign * motion.v.speed * tuning.moveScale;
        else if ((offset <= motion.v.min && vy < 0) || (offset >= motion.v.max && vy > 0)) vy = -vy;
      }
      part.started = true;
      if (vx !== body.velocity.x || vy !== body.velocity.y) carryRiders(part, vx - body.velocity.x, vy - body.velocity.y);
      body.velocity.set(vx, vy, 0);
    }
  }

  // Objects sit relative to their table's pivot; pos.y is the centre height above the deck top.
  function placeOriginalObjects(original, decks) {
    const up = new THREE.Vector3(0, 1, 0);
    for (const [type, tableId, sx, sy, sz, px, py, pz, qx = 0, qy = 0, qz = 0, qw = 1] of original.objects) {
      const deck = decks[tableId] ?? decks[0];
      const local = new THREE.Vector3(px * unit, py * unit + .004, -pz * unit).applyAxisAngle(up, deck.yaw);
      const turn = new THREE.Quaternion().setFromAxisAngle(up, deck.yaw).multiply(new THREE.Quaternion(-qx, -qy, qz, qw));
      const target = playfield.add({
        original: originalAsset(type, [sx, sy, sz]),
        position: new CANNON.Vec3(deck.pivot.x + local.x, deck.pivot.y + local.y, deck.pivot.z + local.z),
        quaternion: new CANNON.Quaternion(turn.x, turn.y, turn.z, turn.w),
      });
      target.deckPart = table.parts[tableId] ?? table.parts[0];
    }
    // Where each object started, for the editor's settle test (targets keep their placement order as id).
    spawn = new Map(playfield.targets.map((target, index) => {
      const deck = decks[original.objects[index][1]] ?? decks[0];
      return [target.id, { position: target.body.position.clone(), quaternion: target.body.quaternion.clone(), deckY: deck.pivot.y }];
    }));
  }

  // Builds the stage, then settles it over the next frames; resolves true once it is ready, false when a
  // newer stage or the home page took over first. `next` is the state the settled stage opens in; `behind`
  // says the loading screen covers the table meanwhile.
  function loadStage(next = 'playing', behind = false) {
    cancelSettle();
    openingRockets.clear();
    sfx.clear();
    hitEffect.clear();
    ui.result.hidden = true;
    ui.combo.hidden = true;
    pendingCombo = null;
    comboAt = -Infinity;
    if (table) table.parts.forEach(remove);
    balls.forEach(removeBall);
    balls = [];
    const stage = levels[levelIndex].stages[stageIndex];
    const { layout, cameraLayout } = stage;
    const original = layout.original;
    feedback.silent = Boolean(original);
    world.gravity.y = original ? -originalGravity() : -gravity;
    world.solver.iterations = original ? tuning.solverIterations : 24;
    const sandMaterial = layout.shoreView ? backdrop.sandMoundMaterial : undefined;
    const originalDecks = original?.tables.map(table => originalDeck(table, sandMaterial));
    const footprint = originalDecks ? decksFootprint(originalDecks) : tableFootprint(layout);
    const { width, depth, x, z } = footprint;
    // A layout may split its pieces across several decks, each turned about its own centre.
    const decks = originalDecks ?? (layout.tables ?? [{}]).map(({ columns, yaw = 0, back = 0 }) => {
      const pieces = columns
        ? layout.pieces.filter(([column]) => column >= columns[0] - .01 && column <= columns[1] + .01)
        : layout.pieces;
      const print = columns ? tableFootprint({ ...layout, pieces }) : footprint;
      return { ...print, z: print.z - back, yaw, pieces, rig: makeTable(print.width, print.depth, deckTop, sandMaterial) };
    });
    const { thickness } = decks[0].rig;
    if (original) {
      buildOriginalTables(original, decks, thickness);
    } else {
    const view = new THREE.Group();
    const setLift = rise => decks.forEach(deck => deck.rig.setLift(rise));
    const body = new CANNON.Body({
      type: stage.motion ? CANNON.Body.KINEMATIC : CANNON.Body.STATIC,
      allowSleep: false,
      sleepSpeedLimit: .02,
      position: new CANNON.Vec3(x, deckTop - thickness / 2, z),
      material: surfaces.deck,
    });
    for (const deck of decks) {
      // Tables above the usual height stretch their pole like TablePoleScaler.
      const rise = deck.rise ?? 0;
      if (rise) deck.rig.setLift(rise);
      const offset = new CANNON.Vec3(deck.x - x, rise, deck.z - z);
      const turn = new CANNON.Quaternion().setFromEuler(0, deck.yaw, 0);
      // The original deck collider covers the top plus its rim.
      const rim = original ? .12 : 0;
      body.addShape(new CANNON.Box(new CANNON.Vec3((deck.width + rim) / 2, thickness / 2, (deck.depth + rim) / 2)), offset, turn);
      deck.rig.view.position.set(offset.x, rise, offset.z);
      deck.rig.view.rotation.y = deck.yaw;
      view.add(deck.rig.view);
    }
    table = { ...attach(view, body), baseX: x, baseY: body.position.y, thickness, setLift, motion: stage.motion };
    table.parts = [table];
    table.bodies = new Set([body]);
    playfield.reset(body);
    }
    if (original) placeOriginalObjects(original, decks);
    for (const deck of original ? [] : decks) {
      const [cos, sin] = [Math.cos(deck.yaw), Math.sin(deck.yaw)];
      for (const [column, tier, row, assetIndex] of deck.pieces) {
        const index = assetIndex ?? stage.assetIndex ?? 0;
        const { height } = metalTargets[index];
        const localX = column * pieceGap - deck.x;
        const localZ = row * pieceGap - footprint.z;
        playfield.add({
          assetIndex: index,
          yaw: deck.yaw,
          position: new CANNON.Vec3(deck.x + localX * cos + localZ * sin, deckTop + tier * tierHeight + height / 2 + .005, deck.z - localX * sin + localZ * cos),
        });
      }
    }

    // Let the actual deck and hulls settle before motion or shooting starts (settleSome), then finish.
    const finish = still => {
      // TableEndLineZ: 40 game units behind the farthest object.
      ballDragZ = Math.min(...playfield.targets.map(target => target.body.position.z)) - 40 * unityScale;
      // Objects that stayed put sleep now, as Cannon would put still ones, so idle frames cost almost
      // nothing; on an original level's moving table they ride it asleep (rideTables). The workshop's sliding
      // and lifting tables carry their targets by friction, so those stay awake.
      const riding = !original && table.parts.some(part => part.motion && !part.blocker);
      for (const target of playfield.targets) {
        if (riding) {
          target.body.allowSleep = false;
          target.body.wakeUp();
        } else if (still.has(target) && playfield.hasSupport(target.body)) target.body.sleep();
      }
      // Original levels rest the cannon on the target nearest the middle of the lowest row.
      const initialTarget = original
        ? [...playfield.targets].sort((a, b) => (Math.abs(a.body.position.x - x) + a.body.position.y) - (Math.abs(b.body.position.x - x) + b.body.position.y))[0]
        : playfield.targets[layout.aim ?? 0];
      neutralAim.copy(initialTarget.body.position);
      neutralAim.y += .14;
      const travelX = stage.motion === 'slide' ? slideSpeed / slideFrequency * 2 : 0;
      const travelY = stage.motion === 'lift' ? liftHeight : 0;
      const framingPoints = [];
      function addFrameBounds(centerX, y, centerZ, halfWidth, halfDepth) {
        for (const signX of [-1, 1]) {
          for (const signZ of [-1, 1]) {
            const px = centerX + signX * halfWidth;
            const pz = centerZ + signZ * halfDepth;
            framingPoints.push(new THREE.Vector3(px, y, pz));
            if (travelX || travelY) framingPoints.push(new THREE.Vector3(px + travelX, y + travelY, pz));
          }
        }
      }
      addFrameBounds(x, deckTop, z, width / 2 + .035, depth / 2 + .035);
      for (const target of playfield.targets) {
        const { position } = target.body;
        addFrameBounds(position.x, position.y + target.asset.height / 2 + .06, position.z, targetWidth / 2, targetWidth / 2);
      }
      const aimTop = Math.max(...framingPoints.map(point => point.y));
      const reference = cameraLayout ? tableFootprint(cameraLayout) : footprint;
      if (cameraLayout) {
        // Use the three-tier composition to give the opening layouts the same lens and viewpoint.
        addFrameBounds(reference.x, deckTop, reference.z, reference.width / 2 + .035, reference.depth / 2 + .035);
        for (const [column, tier, row] of cameraLayout.pieces) {
          addFrameBounds(column * pieceGap, deckTop + tier * tierHeight + targetHeight + .06, row * pieceGap, targetWidth / 2, targetWidth / 2);
        }
      }
      stageFrame = {
        shoreView: !!layout.shoreView,
        // Decks pushed back (the beach levels) take the aim plane with them.
        aimZ: decks.reduce((sum, deck) => sum + deck.z, 0) / decks.length,
        width: Math.max(width, reference.width),
        depth,
        top: Math.max(...framingPoints.map(point => point.y)),
        aimTop,
        x,
        z,
        travelX,
        anchor: cameraAnchor,
        framingPoints,
      };
      updateHud();
      editor.showStage(levelIndex, stageIndex);
      for (const listener of levelListeners) listener(levelIndex, stageIndex);
      ui['last-shot'].hidden = shots > 0;
      frameStage();
      resetAim();
      cannon.reset();
      shotSound.pause();
      aimCannon(neutralAim);
      scene.updateMatrixWorld();
      stageTime = time;
      movingSince = time;
      if (state === 'settling') state = next;
      setHint(...(shots ? readyHint : settlingHint));
    };
    const job = { steps: 0, marks: null, still: new Set(), finish, behind };
    const done = new Promise(resolve => { job.resolve = resolve; });
    settleJob = job;
    state = 'settling';
    const slice = () => {
      if (settleJob !== job) return;
      settleSome(job, performance.now() + (behind ? settleBudgetBehind : settleBudget));
      if (settleJob === job) nextTask(slice);
    };
    slice();
    return done;
  }

  let loadToken = 0;
  async function loadLevel(index) {
    const token = ++loadToken;
    const original = !!levels[index].original;
    originalUi.hideHome();
    // Original levels fetch their chunk of level data first, then the models it names.
    // The stage is built and settled while the loading screen is still up.
    const ready = loadOriginalLevel(levels[index]).then(level => Promise.all([
      ensureTargetModels(levelSpecs(level)),
      level.original?.stages.some(stage => stage.blockers) ? ensureModels([['blocker', 'Blocker']]) : null,
    ])).then(() => {
      if (token !== loadToken) return false;
      levelIndex = index;
      stageIndex = 0;
      shots = levels[index].shots;
      score = createRoundScore();
      lastShot = -Infinity;
      return loadStage('intro', original);
    });
    if (original) await originalUi.loading(ready);
    const settled = await ready;
    if (token !== loadToken || !settled) return;
    if (original) originalUi.setDifficulty(levels[index].original.difficulty);
    originalUi.active = original;
    state = 'intro';
    if (original) {
      // As in the game: no intro card. New items get their card first, the first level its tap hint.
      ui.result.hidden = true;
      const stages = levels[index].original.stages;
      const types = new Set(stages.flatMap(stage => stage.layout ? [] : stage.objects.map(([type]) => type)));
      // Table and Blocker features get their own tutorial cards.
      for (const stage of stages) {
        if (stage.blockers?.length) types.add('blocker');
        for (const deck of stage.tables ?? []) for (const key of ['rotate', 'moveH', 'moveV']) if (deck[key]) types.add(key);
      }
      await originalUi.introduce(types);
      if (token !== loadToken) return;
      beginRound();
      // PlayOpeningRocketRoutine: the Rocket booster's and the streak's rockets rise from below the cannon.
      const rockets = originalUi.openingRockets();
      if (rockets) openingRockets.launch(rockets, cannon.mouth(new THREE.Vector3()).add(new THREE.Vector3(0, -2 * unityScale, 3 * unityScale)), time);
      // TutorialIntro: on level 1 a tapping hand points at the stack, with "Tap to shoot a ball!".
      const firstLevel = levels[index].original.level === 1;
      const aim = playfield.targets.reduce((sum, target) => sum.add(target.view.position), new THREE.Vector3())
        .divideScalar(Math.max(1, playfield.targets.length)).project(camera);
      originalUi.showHint(firstLevel, firstLevel ? { x: (aim.x + 1) / 2, y: (1 - aim.y) / 2 } : null);
      return;
    }
    setHint('Nhấn Bắt đầu chơi để vào màn.', 'Press Start to play the level.');
    showScreen('intro');
  }

  // Ballistic launch from the muzzle to a point at the selected speed. The barrel follows the launch
  // direction, so slower shots lift it higher, as the cannon does in the video.
  function launchTo(point) {
    const speed = tuning.hitSpeed;
    const rate = -Math.log(1 - ballDamping);
    let direction = point.clone().sub(pivotPosition).normalize();
    let muzzle, velocity;
    for (let pass = 0; pass < 2; pass++) {
      muzzle = pivotPosition.clone().addScaledVector(direction, cannon.muzzleDistance);
      const offset = point.clone().sub(muzzle);
      const flight = Math.max(.08, offset.length() / speed);
      // Exact launch for gravity plus linear damping k: x(t) = v(1 - e^-kt)/k and
      // y(t) = (vy + g/k)(1 - e^-kt)/k - g t/k, solved for the velocity that arrives after `flight`.
      const reach = (1 - Math.exp(-rate * flight)) / rate;
      velocity = new THREE.Vector3(offset.x / reach, (offset.y + gravity * flight / rate) / reach - gravity / rate, offset.z / reach);
      direction = velocity.clone().normalize();
    }
    return { muzzle, velocity };
  }

  // Cannon.TryCalculateBallisticVelocity: the low-arc direction at a fixed speed from the mouth to the point.
  function originalLaunch(from, point) {
    const dx = point.x - from.x, dy = point.y - from.y, dz = point.z - from.z;
    const reach = Math.max(1e-4, Math.hypot(dx, dz));
    const speed = originalShotSpeed(), g = originalGravity();
    const v2 = speed ** 2;
    const disc = Math.max(0, v2 * v2 - g * (g * reach * reach + 2 * dy * v2));
    const angle = Math.atan2(v2 - Math.sqrt(disc), g * reach);
    return new THREE.Vector3(dx / reach * Math.cos(angle), Math.sin(angle), dz / reach * Math.cos(angle)).multiplyScalar(speed);
  }

  // The original cannon looks along the shot from where its mouth is now, then fires from the mouth.
  function aimOriginal(point) {
    const mouth = cannon.mouth(new THREE.Vector3());
    cannon.aim(originalLaunch(mouth, point), true);
    cannon.mouth(mouth);
    return { muzzle: mouth, velocity: originalLaunch(mouth, point) };
  }

  function aimCannon(point) {
    if (levels[levelIndex].original) aimOriginal(point);
    else cannon.aim(aimDirection.copy(launchTo(point).velocity));
  }

  function aim() {
    if (!showingAim) updateDefaultPointer();
    aimRay.setFromCamera(pointer, camera);
    const aimable = playfield.targets.filter(target => target.landedAt === null).map(target => target.view);
    const hit = aimRay.intersectObjects(aimable, true)[0];
    const original = levels[levelIndex].original;
    // Cannon.TryGetTarget: a miss lands on the upright plane through the nearest object.
    aimPlane.constant = original && aimable.length
      ? -Math.max(...playfield.targets.filter(target => target.landedAt === null).map(target => target.body.position.z))
      : -stageFrame.aimZ;
    if (hit) {
      targetPoint.copy(hit.point);
    } else if (!aimRay.ray.intersectPlane(aimPlane, targetPoint)) {
      targetPoint.copy(neutralAim);
    }
    if (original) targetPoint.y = Math.max(targetPoint.y, .12);
    else {
      targetPoint.x = THREE.MathUtils.clamp(targetPoint.x, -4.4, 4.4);
      targetPoint.y = THREE.MathUtils.clamp(targetPoint.y, .12, stageFrame.aimTop + .3);
      targetPoint.z = Math.min(targetPoint.z, stageFrame.z + stageFrame.depth / 2);
    }
    aimCannon(targetPoint);
    reticle.position.copy(targetPoint);
    reticle.quaternion.copy(camera.quaternion);
  }

  function shoot() {
    const original = !!levels[levelIndex].original;
    if (state !== 'playing' || shots <= 0 || time - lastShot < (original ? tuning.cooldown : shotCooldown)) return;
    // GameController waits for the opening rockets before the first shot.
    if (openingRockets.flying) return;
    if (!playfield.targets.some(target => target.landedAt === null)) return;
    feedback.unlock();
    sfx.unlock();
    originalUi.showHint(false);
    aim();
    const { muzzle, velocity } = original ? aimOriginal(targetPoint) : launchTo(targetPoint);
    if (!original) cannon.aim(aimDirection.copy(velocity));
    cannon.fire();
    cannonFire.play(cannon.mouth(new THREE.Vector3()), cannon.barrel(barrelDirection), time);
    if (original) {
      originalUi.haptic();
      sfx.play('CannonShoot');
    } else if (!feedback.muted) {
      shotSound.currentTime = 0;
      shotSound.play().catch(() => {});
    }
    const body = new CANNON.Body({
      mass: original ? originalBallMass() : shotMass, material: surfaces.ball,
      position: new CANNON.Vec3(muzzle.x, muzzle.y, muzzle.z),
      velocity: new CANNON.Vec3(velocity.x, velocity.y, velocity.z),
      shape: makeBallShape(ballRadius),
      linearDamping: original ? 0 : ballDamping, angularDamping: .22,
    });
    body.isShot = true;
    if (original) {
      body.sweeping = true;
      body.hitSpeed = tuning.hitSpeed;
      // Ball.Shoot: a random spin of 10 rad/s (cannon-es normalize returns the length, not the vector).
      body.angularVelocity.set(Math.random() - .5, Math.random() - .5, Math.random() - .5);
      body.angularVelocity.normalize();
      body.angularVelocity.scale(tuning.spin, body.angularVelocity);
    }
    body.shotId = levels[levelIndex].shots - shots + 1;
    // Gameplay.Ball states: flying ('shot'), after striking something ('object') and rolling on the sand.
    const ball = { ...attach(makeBall(), body), start: time, original, state: 'shot', idle: 0, jars: 0 };
    body.addEventListener('collide', ({ body: other, contact }) => {
      if (original) originalBallContact(ball, other, contact);
      if ((other !== floor && !table.bodies.has(other)) || body.contactAt !== undefined) return;
      body.contactAt = time;
      const point = body.position.vadd(contact.bi === body ? contact.ri : contact.rj);
      if (other === floor) point.y = .025;
      feedback.emit(other === floor ? 'ground' : 'neighbor', point, time, { strength: .42, wood: true });
    });
    balls.push(ball);
    shots--;
    lastShot = time;
    updateHud();
    if (shots === 0) {
      ui['last-shot'].hidden = false;
      setHint(...settlingHint);
    }
  }

  function showScreen(mode) {
    const level = levels[levelIndex];
    const intro = mode === 'intro';
    const won = mode === 'won';
    const cleared = mode === 'cleared';
    const finalLevel = levelIndex === levels.length - 1;
    ui.result.dataset.mode = mode;
    ui['last-shot'].hidden = true;
    ui.combo.hidden = true;
    const used = level.shots - shots;
    const stars = earnedStars(won, used, level.shots);
    ui.stars.hidden = intro || cleared;
    ui.stars.setAttribute('aria-label', `${stars} trên 3 sao`);
    [...ui.stars.children].forEach((star, i) => star.classList.toggle('earned', i < stars));
    ui['result-kicker'].textContent = `VỊNH NẮNG  ·  MÀN ${String(levelIndex + 1).padStart(2, '0')}`;
    ui['result-title'].textContent = intro ? level.name : cleared ? 'Sạch bàn rồi!' : won ? (finalLevel ? 'Chinh phục Vịnh Nắng!' : 'Thắng màn!') : 'Hết đạn rồi!';
    ui['round-points'].hidden = intro;
    ui['round-points'].textContent = formatPoints(score.points) + ' điểm';
    ui['result-detail'].textContent = intro
      ? `Bạn có ${level.shots} viên đạn. Chạm vào mục tiêu để bắn đổ tất cả${level.stages.length > 1 ? ' qua ' + level.stages.length + ' chặng' : ''}.`
      : cleared ? `Đã dọn chặng ${stageIndex + 1}. Còn ${shots} viên cho chặng tiếp theo.`
      : won ? `${used} phát bắn · Chuỗi tốt nhất: ${score.best} vật`
        : `Còn ${playfield.targets.length} mục tiêu trên bàn. ${playfield.targets.length === 1 ? 'Lượt tới, thử ngắm vào thân vật nhé.' : 'Thử nhắm vào điểm tựa ở hàng dưới nhé.'}`;
    ui.start.hidden = !intro;
    ui.retry.hidden = intro || cleared;
    ui.next.hidden = !cleared && (!won || finalLevel);
    ui.next.textContent = cleared ? 'Chặng tiếp theo →' : 'Màn tiếp theo →';
    ui.retry.classList.toggle('primary', won && finalLevel);
    ui.result.hidden = false;
    canvas.tabIndex = -1;
    if (!intro) ui['result-title'].focus({ preventScroll: true });
  }

  function beginRound() {
    state = 'playing';
    roundStartedAt = performance.now();
    roundFrames = [];
    ui.result.hidden = true;
    canvas.tabIndex = 0;
    canvas.focus({ preventScroll: true });
    setHint(...readyHint);
  }

  function finish(won) {
    state = won ? 'won' : 'lost';
    editor.record(levelIndex, won, levels[levelIndex].shots - shots, playfield.targets.length, formatPoints(score.points));
    // One play-test session for the editor's Play-test tab: outcome, balls, time and frame rate.
    const sorted = [...roundFrames].sort((a, b) => a - b);
    const attempt = {
      levelIndex, level: levels[levelIndex].original?.level ?? null, name: levels[levelIndex].name, won,
      used: levels[levelIndex].shots - shots, balls: levels[levelIndex].shots, left: playfield.targets.length,
      seconds: Math.round((performance.now() - roundStartedAt) / 100) / 10,
      fps: sorted.length ? Math.round(sorted[sorted.length >> 1]) : null,
      fpsLow: sorted.length ? Math.round(sorted[Math.floor(sorted.length * .1)]) : null,
    };
    for (const listener of attemptListeners) listener(attempt);
    if (won) setHint('Đã hoàn thành màn', 'Level complete');
    else setHint('Chơi lại để thử cách ngắm khác', 'Restart to try a different shot');
    feedback.playResult(won);
    if (levels[levelIndex].original) finishOriginal(won);
    else showScreen(state);
  }

  // Win: celebrate, add 20 coins and open the next level. Out of balls: offer five more or restart.
  async function finishOriginal(won) {
    const token = loadToken;
    if (won) {
      originalUi.streakWon(levels[levelIndex].original.level ?? 0);
      // GameController.GetCoinRewardForLevel: 20, 50 or 100 coins for Normal, Hard and Super Hard.
      await originalUi.celebrate([20, 50, 100][levels[levelIndex].original.difficulty] ?? 20);
      if (token !== loadToken) return;
      const next = nextOriginalLevel();
      saveProgress(next);
      // GameController.ShouldSkipMenuAfterWin (SkipMenuLevelLimit = 19): the first levels chain straight into the
      // next one; from level 19 on a win goes back to the home page.
      if ((levels[levelIndex].original.level ?? 0) >= 19) goHome();
      else loadLevel(next);
      return;
    }
    const choice = await originalUi.offer();
    if (token !== loadToken) return;
    if (choice === 'continue') {
      shots += 5;
      updateHud();
      movingSince = time;
      beginRound();
    } else failLevel();
  }

  // The next level after a win. Past the last level the game replays levels in its loop order.
  let loopStep = -1;
  function nextOriginalLevel() {
    if (loopStep < 0 && levels[levelIndex + 1]?.original) return levelIndex + 1;
    loopStep = (loopStep + 1) % originalLoop.length;
    const index = levels.findIndex(level => level.original?.level === originalLoop[loopStep]);
    return index < 0 ? 0 : index;
  }

  function updateTable() {
    const seconds = time - stageTime;
    if (table.motion === 'slide') table.body.velocity.x = slideSpeed * Math.sin(seconds * slideFrequency);
    if (table.motion === 'lift') {
      const height = table.baseY + liftHeight * .5 * (1 - Math.cos(seconds * liftFrequency));
      table.body.velocity.y = (height - table.body.position.y) / fixedStep;
    }
  }

  function updateGame() {
    if (state !== 'playing') return;

    const { items, targets, lastImpact } = playfield;
    if (targets.length === 0) {
      if (items.length) {
        setHint('Đang dọn mảnh vỡ…', 'Clearing fragments…');
        return;
      }
      if (stageIndex + 1 === levels[levelIndex].stages.length) {
        finish(true);
      } else if (shots === 0) {
        stageIndex++;
        loadStage();
        finish(false);
      } else if (levels[levelIndex].original) {
        // Later stages follow straight on; the balls carry over.
        stageIndex++;
        loadStage();
      } else {
        state = 'cleared';
        showScreen(state);
        setHint('Đã dọn sạch bàn · Sang chặng tiếp theo', 'Table cleared · Continue to the next stage');
      }
      return;
    }

    // The lowest deck top: targets below it have fallen.
    const surfaceY = Math.min(...table.parts.filter(part => !part.blocker).map(part => part.body.position.y)) + table.thickness / 2;
    // GameController.OutOfMovesForceFailDelay: 15 s after the last ball, the level fails even if something on a
    // table is still wobbling, so the result never waits forever.
    if (shots === 0 && levels[levelIndex].original && time - lastShot >= 15) {
      finish(false);
      return;
    }
    if (shots > 0 || targets.some(target => target.landedAt !== null || target.body.position.y < surfaceY - .1)) return;
    if (targets.some(target => {
      const { body } = target;
      const supportingDeck = target.deckPart?.body ?? table.body;
      const deckVelocity = supportingDeck.getVelocityAtWorldPoint(body.position, new CANNON.Vec3());
      return !playfield.hasSupport(body)
        || body.velocity.vsub(deckVelocity).lengthSquared() > .38 ** 2
        || body.angularVelocity.vsub(supportingDeck.angularVelocity).lengthSquared() > .8;
    })) {
      movingSince = time;
    }
    const quietFor = time - Math.max(lastImpact, movingSince);
    const sinceLastShot = time - lastShot;
    const ballsInFlight = balls.some(ball => ball.fadeFrom === undefined
      && ball.body.position.y > ballRadius && ball.body.velocity.lengthSquared() > ballStopSpeed() ** 2);
    if (!ballsInFlight && sinceLastShot >= 1.3 && quietFor >= .48 && items.length === targets.length) finish(false);
  }

  function updatePhysics() {
    if (state !== 'playing') return;
    time += fixedStep;
    cannon.update(fixedStep);
    const original = !!levels[levelIndex].original;
    if (original) moveOriginalTables();
    else updateTable();
    const previousCount = playfield.targets.length;
    for (const { body } of balls) {
      if (body.sweeping) sweepBall(body);
    }
    if (original) rideTables(true);
    playfield.step(time);
    if (original) rideTables(false);
    restTargets();
    openingRockets.update(time);
    if (pendingCombo && time - comboAt >= .18) {
      ui.combo.firstElementChild.textContent = pendingCombo.title;
      ui.combo.lastElementChild.textContent = `${pendingCombo.count} vật · ${formatPoints(pendingCombo.chainPoints)} điểm`;
      ui.combo.hidden = false;
      feedback.playCombo(pendingCombo.count);
      ui.combo.animate([{ transform: 'scale(.82)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220 });
      comboAt = time;
      pendingCombo = null;
    } else if (!ui.combo.hidden && time - comboAt > 1.15) ui.combo.hidden = true;
    if (playfield.targets.length !== previousCount) updateHud();
    balls = balls.filter(ball => {
      if (ball.original) return updateOriginalBall(ball);
      const { body } = ball;
      const { x, y, z } = body.position;
      if (time - ball.start < 2.6 && y > -1 && Math.abs(x) < 14 && z > -14 && z < 30
        && time - (body.contactAt ?? time) < .72) return true;
      remove(ball);
      return false;
    });
    updateGame();
  }

  // Ball.OnCollisionEnter and OnTriggerEnter of the game. The first object the flying ball strikes plays its
  // hit sound and pushes its cluster (a jar breaks instead, and the ball goes on through it). The sand
  // takes 40% of its sideways speed and all of its bounce (Ball.OnHitGround); it rolls on from there.
  function originalBallContact(ball, other, contact) {
    const { body } = ball;
    if (other === floor) {
      if (ball.state === 'ground') return;
      // BallGroundHit: sand thrown up where the ball first lands, with a haptic tap.
      groundDust.play(new THREE.Vector3(body.position.x, 0, body.position.z), time, { ball: true });
      originalUi.haptic();
      ball.state = 'ground';
      ball.idle = 0;
      body.velocity.set(body.velocity.x * tuning.groundKeep, 0, body.velocity.z * tuning.groundKeep);
      body.angularVelocity.scale(.3, body.angularVelocity);
      return;
    }
    const first = ball.state === 'shot';
    if (ball.state !== 'ground') ball.state = 'object';
    if (table.parts.some(part => part.blocker && part.body === other)) {
      // Ball.OnHitBlocker: the first strike plays the hit flash (BallObjectFirstHit) and the blocker's sound.
      if (first) {
        sfx.play('BlockerHit');
        hitEffect.play(body.position.vadd(contact.bi === body ? contact.ri : contact.rj), time);
      }
      return;
    }
    const target = playfield.targets.find(entry => entry.body === other);
    if (!target) return;
    if (target.asset.jar) {
      ball.jarVelocity ??= body.velocity.clone();
      return;
    }
    if (!first) return;
    // Ball.OnHitInternal on the first strike: haptic tap, the object's hit sound, the flash and the push.
    originalUi.haptic();
    sfx.play(target.asset.hitSound);
    hitEffect.play(body.position.vadd(contact.bi === body ? contact.ri : contact.rj), time);
    boom(body.position, target.body);
  }

  // Ball.CheckForDestroy, then a fade like Ball.DestroyBall.
  function updateOriginalBall(ball) {
    const { body } = ball;
    const { x, y, z } = body.position;
    if (y > 30 * unityScale || y < -2 || Math.abs(x) > 60 || Math.abs(z) > 120) {
      removeBall(ball);
      return false;
    }
    // Past TableEndLineZ (40 units behind the farthest object) the air drags the ball (drag 0.5).
    if (!ball.dragged && z < ballDragZ) {
      ball.dragged = true;
      body.linearDamping = Math.max(body.linearDamping, .5);
    }
    if (ball.fadeFrom === undefined) {
      const moving = ball.state !== 'ground' && body.velocity.length() > ballStopSpeed();
      ball.idle = moving ? 0 : ball.idle + fixedStep;
      if (ball.idle > (ball.state === 'ground' ? tuning.rollTime : tuning.restTime)) {
        ball.fadeFrom = time;
        ball.fadeFor = ball.state === 'ground' ? tuning.rollFade : tuning.restFade;
        ball.materials = [];
        ball.view.traverse(object => {
          if (!object.isMesh) return;
          object.material = object.material.clone();
          object.material.transparent = true;
          ball.materials.push(object.material);
        });
      }
      return true;
    }
    const progress = (time - ball.fadeFrom) / ball.fadeFor;
    if (progress >= 1) {
      removeBall(ball);
      return false;
    }
    for (const material of ball.materials) material.opacity = 1 - progress;
    return true;
  }

  function removeBall(ball) {
    ball.materials?.forEach(material => material.dispose());
    remove(ball);
  }

  // Cannon lets a body sleep only once it is slower than its limit for a while, and contact jitter in a stack
  // keeps some objects just above it, awake and costly, long after a hit. So every window each target is
  // compared with where it was (on a moving table, relative to the table), and one that stayed put through
  // two windows in a row sleeps.
  let restSteps = 0;
  const restPoint = new CANNON.Vec3();
  function restTargets() {
    if (++restSteps % restWindow) return;
    for (const target of playfield.targets) {
      const { body } = target;
      // The workshop's moving tables carry their targets awake.
      if (target.landedAt !== null || !body.allowSleep) continue;
      if (!playfield.hasSupport(body)) {
        target.restMark = undefined;
        target.restWindows = 0;
        continue;
      }
      const part = target.deckPart?.motion && overDeck(target.deckPart, body.position) ? target.deckPart : null;
      if (part) part.body.pointToLocalFrame(body.position, restPoint);
      else restPoint.copy(body.position);
      const up = upOf(body.quaternion);
      const mark = target.restMark;
      const still = mark?.part === part && restPoint.distanceTo(mark.position) < settleShift
        && up[0] * mark.up[0] + up[1] * mark.up[1] + up[2] * mark.up[2] > settleTilt;
      target.restWindows = still ? target.restWindows + 1 : 0;
      target.restMark = { position: restPoint.clone(), up, part };
      if (target.restWindows >= 2 && body.sleepState !== CANNON.Body.SLEEPING) body.sleep();
    }
  }

  // Ball.ApplyBoomOnFirstHit: the first target a ball meets passes a push of 3 / distance (game units)
  // to every other target touching it, directly or through others, away from the ball.
  // In metres and this game's masses that is boom × 0.706² × kg per unit / (distance × mass) m/s.
  function boom(from, struck) {
    const live = playfield.targets.filter(target => target.landedAt === null).map(target => target.body);
    live.forEach(body => body.updateAABB());
    const touching = (a, b) => ['x', 'y', 'z'].every(axis =>
      a.aabb.lowerBound[axis] - .06 <= b.aabb.upperBound[axis] && b.aabb.lowerBound[axis] - .06 <= a.aabb.upperBound[axis]);
    const cluster = new Set([struck]);
    const queue = [struck];
    while (queue.length) {
      const current = queue.shift();
      for (const body of live) {
        if (cluster.has(body) || !touching(current, body)) continue;
        cluster.add(body);
        queue.push(body);
      }
    }
    for (const body of cluster) {
      if (body === struck) continue;
      const away = body.position.vsub(from);
      const distance = Math.max(.35, away.length());
      const push = Math.min(4, tuning.boom * unityScale ** 2 * tuning.massScale / (distance * body.mass));
      body.velocity.addScaledVector(push / distance, away, body.velocity);
      body.wakeUp();
    }
  }

  // Ball.SweepForColliders: look one step ahead along the flight with a few rays around the ball;
  // the first thing it would reach slows it to the hit speed, once.
  const sweepSide = new THREE.Vector3();
  const sweepUp = new THREE.Vector3();
  function sweepBall(body) {
    const speed = body.velocity.length();
    if (speed <= body.hitSpeed) { body.sweeping = false; return; }
    const forward = new THREE.Vector3(body.velocity.x, body.velocity.y, body.velocity.z).divideScalar(speed);
    sweepSide.set(0, 1, 0).cross(forward).normalize();
    sweepUp.copy(forward).cross(sweepSide);
    const reach = speed * fixedStep + ballRadius;
    const bodies = new Set([...table.bodies, ...playfield.targets.map(target => target.body)]);
    for (const [side, up] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const from = new CANNON.Vec3(
        body.position.x + (sweepSide.x * side + sweepUp.x * up) * ballRadius,
        body.position.y + (sweepSide.y * side + sweepUp.y * up) * ballRadius,
        body.position.z + (sweepSide.z * side + sweepUp.z * up) * ballRadius);
      const to = from.vadd(new CANNON.Vec3(forward.x * reach, forward.y * reach, forward.z * reach));
      let hit = false;
      world.raycastAll(from, to, { skipBackfaces: true }, result => {
        if (bodies.has(result.body)) hit = true;
      });
      if (!hit) continue;
      body.velocity.scale(body.hitSpeed / speed, body.velocity);
      body.angularVelocity.scale(tuning.slowSpin, body.angularVelocity);
      body.sweeping = false;
      return;
    }
  }

  function resetAim() {
    showingAim = false;
    updateDefaultPointer();
  }

  function updateDefaultPointer() {
    const projectedAim = neutralAim.clone();
    projectedAim.x += table.body.position.x - table.baseX;
    projectedAim.y += table.body.position.y - table.baseY;
    projectedAim.project(camera);
    pointer.set(projectedAim.x, projectedAim.y);
  }

  function frameStage(aspect = arenaAspect()) {
    const shore = !!stageFrame?.shoreView;
    // Beach levels use the Gameplay scene's RigCannon pose; older layouts keep the cannon on the sand.
    if (shore) cannon.place(shoreRig.cannon, unityScale);
    else cannon.place(new THREE.Vector3(0, .435, 4.56), .95);
    cannon.pivot.getWorldPosition(pivotPosition);
    if (stageFrame) stageFrame.topLimit = .71;
    frameCamera(camera, aspect, stageFrame);
    backdrop.set(shore, aspect);
  }

  function arenaAspect() {
    return Math.max(1, ui.arena.clientWidth) / Math.max(1, ui.arena.clientHeight);
  }

  function resize() {
    if (room.active) return;
    const width = Math.max(1, ui.arena.clientWidth);
    const height = Math.max(1, ui.arena.clientHeight);
    frameStage(width / height);
    renderer.setSize(width, height, false);
    if (stageFrame) resetAim();
  }

  function movePointer(event) {
    if(room.active)return;
    const rect = canvas.getBoundingClientRect();
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
    showingAim = true;
  }

  canvas.addEventListener('pointermove', movePointer);
  canvas.addEventListener('pointerleave', () => { showingAim = false; });
  // Original levels play like the game: holding turns the cannon (Cannon.LookAtTarget), letting go fires.
  let holding = false;
  canvas.addEventListener('pointerdown', event => {
    if(room.active)return;
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    canvas.focus({ preventScroll: true });
    movePointer(event);
    if (levels[levelIndex].original) {
      holding = true;
      canvas.setPointerCapture(event.pointerId);
      return;
    }
    shoot();
    if (event.pointerType !== 'mouse') showingAim = false;
  });
  canvas.addEventListener('pointerup', event => {
    if (!holding || !event.isPrimary) return;
    holding = false;
    movePointer(event);
    shoot();
    if (event.pointerType !== 'mouse') showingAim = false;
  });
  canvas.addEventListener('pointercancel', () => { holding = false; });
  canvas.addEventListener('keydown', event => {
    if(room.active)return;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (event.key === ' ') {
      event.preventDefault();
      shoot();
    } else if (arrows[event.key]) {
      event.preventDefault();
      if (!showingAim) updateDefaultPointer();
      const [x, y] = arrows[event.key];
      pointer.x = THREE.MathUtils.clamp(pointer.x + x * .04, -.9, .9);
      pointer.y = THREE.MathUtils.clamp(pointer.y + y * .04, -.8, .8);
      showingAim = true;
    }
  });
  window.addEventListener('keydown', event => {
    if(room.active)return;
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (event.target.closest('select,input,textarea')) return;
    if (key === 'r' && !event.repeat) loadLevel(levelIndex);
  });
  ui.reset.addEventListener('click', () => loadLevel(levelIndex));
  ui.start.addEventListener('click', beginRound);
  ui.retry.addEventListener('click', () => loadLevel(levelIndex).then(beginRound));
  ui.advance.addEventListener('click', () => loadLevel(levelIndex + 1));
  ui.next.addEventListener('click', () => {
    if (state === 'cleared') {
      stageIndex++;
      loadStage();
      canvas.tabIndex = 0;
      canvas.focus({preventScroll:true});
    } else if (levelIndex + 1 < levels.length) loadLevel(levelIndex + 1);
  });
  function renderSound() {
    ui.sound.setAttribute('aria-pressed', String(!feedback.muted));
    ui.sound.textContent = feedback.muted ? tx('Âm thanh: tắt', 'Sound: off') : tx('Âm thanh: bật', 'Sound: on');
  }
  onLanguage(renderSound);
  ui.sound.addEventListener('click', () => {
    feedback.toggle();
    sfx.unlock();
    originalUi.setSound(!feedback.muted);
    shotSound.muted = feedback.muted;
    renderSound();
  });

  // A level edited in the editor: reload the open stage with its new data, without the loading screen.
  let previewToken = 0;
  async function previewLevel(index, stage = stageIndex) {
    if (index !== levelIndex || ['menu', 'loading', 'intro'].includes(state) || !table) return loadLevel(index);
    const token = ++previewToken;
    const load = loadToken;
    const level = levels[index];
    await Promise.all([
      ensureTargetModels(levelSpecs(level)),
      level.original?.stages?.some(entry => entry.blockers) ? ensureModels([['blocker', 'Blocker']]) : null,
    ]);
    if (token !== previewToken || index !== levelIndex) return;
    stageIndex = Math.max(0, Math.min(stage, level.stages.length - 1));
    shots = level.shots;
    score = createRoundScore();
    lastShot = -Infinity;
    if (!await loadStage() || token !== previewToken || load !== loadToken) return;
    if (level.original) {
      originalUi.setDifficulty(level.original.difficulty);
      originalUi.active = true;
    }
    roundStartedAt = performance.now();
    roundFrames = [];
  }

  // Settle test: rebuild the stage, let it stand two more seconds without shots and compare each object
  // with where it was placed. Fallen means its centre is below its deck; moved means it shifted or tipped.
  async function settleTest(stage) {
    await previewLevel(levelIndex, stage);
    // Objects put to sleep after settling would never show a slow topple.
    for (const target of playfield.targets) target.body.wakeUp();
    const seconds = 2;
    for (let step = 0; step < seconds / fixedStep; step++) {
      time += fixedStep;
      playfield.step(time);
    }
    const alive = new Map(playfield.targets.map(target => [target.id, target]));
    const moved = [], fallen = [];
    for (const [id, start] of spawn) {
      const target = alive.get(id);
      if (!target || target.landedAt !== null || target.body.position.y < start.deckY - .05) { fallen.push(id); continue; }
      const shift = target.body.position.distanceTo(start.position);
      const dot = Math.abs(target.body.quaternion.x * start.quaternion.x + target.body.quaternion.y * start.quaternion.y
        + target.body.quaternion.z * start.quaternion.z + target.body.quaternion.w * start.quaternion.w);
      if (shift > .12 || dot < .996) moved.push(id);
    }
    const result = { total: spawn.size, moved, fallen, seconds: Math.round((seconds + settledFor) * 100) / 100 };
    loadStage();
    return result;
  }

  const frameStats = () => {
    const last = recentFrames.slice(-60);
    return last.length ? Math.round(last.reduce((sum, value) => sum + value, 0) / last.length) : null;
  };
  // What the editor workbench may ask of the running game.
  const game = {
    levels,
    get index() { return levelIndex; },
    get stage() { return stageIndex; },
    get state() { return state; },
    loadLevel,
    preview: previewLevel,
    settleTest,
    restart: () => loadLevel(levelIndex),
    next: () => loadLevel(levels[levelIndex].original ? nextOriginalLevel() : Math.min(levels.length - 1, levelIndex + 1)),
    goHome,
    toggleSound: () => ui.sound.click(),
    workshop(on) {
      if (room.active === on) return;
      room.open(on);
      if (!on) resize();
    },
    connectReskins,
    get workshopOpen() { return room.active; },
    onAttempt(listener) { attemptListeners.add(listener); },
    onLevel(listener) { levelListeners.add(listener); },
    stats: () => ({
      fps: frameStats(), bodies: world.bodies.length, targets: playfield.targets.length, balls: balls.length,
      drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, state, level: levelIndex,
      webgl2: renderer.capabilities.isWebGL2,
    }),
    sfx,
    // The Tuning tab's Preview: plays one effect on the table with the current values.
    previewFx(id) {
      const target = playfield.targets.find(item => item.landedAt === null) ?? playfield.targets[0];
      const at = target ? new THREE.Vector3().copy(target.body.position) : new THREE.Vector3(0, 1.6, 0);
      if (id === 'hit') hitEffect.play(at, time);
      if (id === 'ground') groundDust.play(new THREE.Vector3(at.x, 0, at.z + 1.2), time, { ball: true });
      if (id === 'cannon') cannonFire.play(cannon.mouth(new THREE.Vector3()), cannon.barrel(barrelDirection), time);
      if (id === 'jam') playfield.previewJam(at, time);
    },
  };

  // Tuning tab: friction, camera, sky, light and sound change in place; shots, balls, tables and masses
  // read their values as they happen (masses when a level loads).
  function applyTuning(key) {
    if (key === 'gravity' && levels[levelIndex]?.original) world.gravity.y = -originalGravity();
    if (key === 'friction') world.getContactMaterial(surfaces.target, surfaces.target).friction = tuning.friction;
    if (key === 'deckFriction') world.getContactMaterial(surfaces.deck, surfaces.target).friction = tuning.deckFriction;
    if (key === 'iceFriction') {
      for (const other of [surfaces.target, surfaces.deck, surfaces.ball, surfaces.airborne, surfaces.ice]) {
        world.getContactMaterial(other, surfaces.ice).friction = tuning.iceFriction;
      }
    }
    if (['cameraHeight', 'cameraBack', 'cameraPitch', 'fov'].includes(key)) {
      shoreRig.set(tuning);
      frameStage();
    }
    if (key === 'cloudSpeed') backdrop.setCloudSpeed(tuning.cloudSpeed);
    if (key === 'light') backdrop.setLight(tuning.light);
    if (key === 'shadow') backdrop.setShadow(tuning.shadow);
    if (key === 'sfxVolume') sfx.setVolume(tuning.sfxVolume);
    if (key === 'musicVolume') sfx.setMusicVolume(tuning.musicVolume);
    if (key === 'exposure') renderer.toneMappingExposure = tuning.exposure;
    if (key.startsWith('sheen')) refreshGameLook(scene);
    if (key === 'envLight') scene.environmentIntensity = tuning.envLight;
    if (key === 'solverIterations' && levels[levelIndex]?.original) world.solver.iterations = tuning.solverIterations;
    if (key === 'pixelRatio') {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, tuning.pixelRatio));
      resize();
    }
  }
  onTuning(applyTuning);
  Object.keys(tuning).forEach(applyTuning);

  if (import.meta.env.DEV) window.__smash = { THREE, camera, scene, renderer, cannon, cannonFire, groundDust, playfield, loadLevel, sfx, get balls() { return balls; }, makeFittedModel, metalTargets, shoot: () => shoot(), get stageFrame() { return stageFrame; }, get table() { return table; }, get time() { return time; }, get state() { return state; }, get settledFor() { return settledFor; }, hitEffect, openingRockets, originalUi, failLevel, exitLevel, advance(steps) { for (let i = 0; i < steps; i++) updatePhysics(); } };
  resize();
  new ResizeObserver(resize).observe(ui.arena);
  editor = createWorkbench(game);
  // Sound off from an earlier visit stays off.
  if (!sfx.sfx) {
    feedback.toggle();
    shotSound.muted = true;
  }
  renderSound();
  const animationStartedAt = performance.now();
  let previous = animationStartedAt;
  let remainder = 0;
  let lastDrawn = -Infinity;
  renderer.setAnimationLoop(now => {
    // tuning.fpsCap: skip frames to hold the page at most that many a second (0 = as fast as the screen).
    if (tuning.fpsCap > 0 && now - lastDrawn < 1000 / tuning.fpsCap - 2) return;
    lastDrawn = now;
    const delta = Math.max(0, (now - previous) / 1000);
    if (delta > 0 && delta < 1) {
      recentFrames.push(1 / delta);
      if (recentFrames.length > 120) recentFrames.shift();
      if (state === 'playing' && roundFrames.length < 20000) roundFrames.push(1 / delta);
    }
    if(room.active){previous=now;room.render(delta);return;}
    // A level opened before the first one finished loading leaves no table for a moment.
    if (!table) { previous = now; renderer.render(scene, camera); return; }
    if (settleJob?.behind) { previous = now; return; }
    remainder += Math.min(.075, delta);
    previous = now;
    while (remainder >= fixedStep) {
      updatePhysics();
      remainder -= fixedStep;
    }
    for (const { view, body } of [...table.parts, ...playfield.items, ...balls]) {
      view.position.copy(body.position);
      view.quaternion.copy(body.quaternion);
    }
    if (table.motion === 'lift') table.setLift(table.body.position.y - table.baseY);
    for (const part of table.parts) {
      if (part.motion?.v) part.deck.rig.setLift(part.deck.rise + part.body.position.y - part.baseY);
    }
    scene.updateMatrixWorld();
    const playable = state === 'playing' && shots > 0;
    if (levels[levelIndex].original) {
      reticle.visible = false;
      if (holding && playable) aim();
    } else {
      reticle.visible = showingAim && playable;
      if (reticle.visible && time - lastShot > .16) aim();
    }
    feedback.draw(feedback.sample(time), time);
    playfield.drawEffects(time);
    cannonFire.draw(time);
    groundDust.draw(time);
    hitEffect.draw(time);
    scenery.update(delta);
    updateClouds((now - animationStartedAt) / 1000);
    renderer.render(scene, camera);
  });
  // Start drawing the editor even if a level is waiting for its intro card to be dismissed.
  if (new URLSearchParams(location.search).has('play')) await loadLevel(progressIndex());
  else {
    goHome();
    originalUi.splash();
  }
}

start().catch(error => {
  ui.error.hidden = false;
  ui.error.append(` (${error?.message ?? error})`);
  console.error(error);
});
