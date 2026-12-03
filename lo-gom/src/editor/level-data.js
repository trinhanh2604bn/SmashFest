// The level model the editor works on, in the game's own units (one target cube = 1, table pivot at the
// deck top, +z away from the cannon), plus conversion to and from the Unity level files (LevelN.json),
// validation and quick layouts.
//
// Compact level (as in src/original-levels/chunk-NN.json):
//   { level, name?, balls, difficulty, stages: [{ tables, objects, blockers? }] }
//   table  { pos: [x, y, z], rot: [qx, qy, qz, qw], dim: [width, depth, zOffset], rotate?: °/s,
//            moveH?: [minX, maxX, dir (0 left, 1 right), speed], moveV?: [min, max, dir (0 up, 1 down), speed] }
//   object [type, tableId, sx, sy, sz, px, py, pz, (qx, qy, qz, qw)]   py is the centre above the deck top
//   blocker [width, z, start, minX, minY, maxX, maxY, halfCycle, startTurn, turnSpeed]
import { originalAsset } from '../original-catalog.js';

const modelNames = new Set(Object.keys(import.meta.glob('../targets/*.glb')).map(path => path.slice(11, -4)));

// ObjectType values with their names, family, longest size and how the editor draws them.
export const objectTypes = [
  { type: 1, family: 'can', vi: 'Lon tròn', en: 'Round can', max: 5, shape: 'round', color: '#c9d3ea' },
  { type: 3, family: 'can', vi: 'Lon vuông', en: 'Square can', max: 5, shape: 'box', color: '#b3c2e6' },
  { type: 2, family: 'can', vi: 'Chóp', en: 'Cone', max: 1, shape: 'cone', color: '#e4eaf5' },
  { type: 11, family: 'jar', vi: 'Hũ xanh', en: 'Blue jar', max: 3, shape: 'round', color: '#3f6fe6' },
  { type: 12, family: 'jar', vi: 'Hũ hồng', en: 'Pink jar', max: 3, shape: 'round', color: '#e04aa8' },
  { type: 13, family: 'jar', vi: 'Hũ vàng', en: 'Yellow jar', max: 3, shape: 'round', color: '#f2b532' },
  { type: 14, family: 'jar', vi: 'Hũ đỏ', en: 'Red jar', max: 3, shape: 'round', color: '#e0453c' },
  { type: 15, family: 'jar', vi: 'Hũ cam', en: 'Orange jar', max: 3, shape: 'round', color: '#f08a2c' },
  { type: 16, family: 'jar', vi: 'Hũ tím', en: 'Purple jar', max: 3, shape: 'round', color: '#8e47d8' },
  { type: 21, family: 'stone', vi: 'Khối đá', en: 'Stone block', max: 5, shape: 'box', color: '#8a8ca4' },
  { type: 22, family: 'stone', vi: 'Trụ đá', en: 'Stone pillar', max: 5, shape: 'round', color: '#a2a4bb' },
  { type: 41, family: 'wood', vi: 'Thùng gỗ', en: 'Crate', max: 5, shape: 'box', color: '#e08a2e' },
  { type: 42, family: 'wood', vi: 'Khúc gỗ', en: 'Log', max: 5, shape: 'round', color: '#b9682a' },
  { type: 61, family: 'ice', vi: 'Khối băng', en: 'Ice block', max: 8, shape: 'box', color: '#93d6fb' },
  { type: 62, family: 'ice', vi: 'Trụ băng', en: 'Ice pillar', max: 5, shape: 'round', color: '#bde8ff' },
];
export const families = [
  { id: 'can', vi: 'Lon', en: 'Cans' }, { id: 'jar', vi: 'Hũ sơn', en: 'Paint jars' },
  { id: 'stone', vi: 'Đá', en: 'Stone' }, { id: 'wood', vi: 'Gỗ', en: 'Wood' }, { id: 'ice', vi: 'Băng', en: 'Ice' },
];
export const typeInfo = Object.fromEntries(objectTypes.map(entry => [entry.type, entry]));

// Bits of the level index (scripts/import-levels.py summary()).
export const materialBits = { can: 1, jar: 2, stone: 4, box: 8, log: 16, ice: 32 };
export const featureBits = { rotate: 1, slide: 2, lift: 4, blocker: 8, tables: 16 };

export const clone = value => JSON.parse(JSON.stringify(value));
const round = (value, step = 1e-4) => Math.round(value / step) * step;

// Objects as editable records, and back.
export function toRecord([type, table, sx, sy, sz, px, py, pz, qx = 0, qy = 0, qz = 0, qw = 1]) {
  return { type, table, size: [sx, sy, sz], pos: [px, py, pz], rot: [qx, qy, qz, qw] };
}
export function fromRecord({ type, table, size, pos, rot }) {
  const entry = [type, table, ...size.map(v => Math.round(v)), ...pos.map(v => round(v))];
  if (Math.abs(rot[3]) < .9999) entry.push(...rot.map(v => round(v)));
  return entry;
}

// Rotation helpers on Unity quaternions [x, y, z, w]; Euler angles in Unity's order (Z, then X, then Y).
const deg = Math.PI / 180;
export function eulerToQuat([ex, ey, ez]) {
  const [x, y, z] = [ex * deg / 2, ey * deg / 2, ez * deg / 2];
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(x), Math.sin(x), Math.cos(y), Math.sin(y), Math.cos(z), Math.sin(z)];
  // q = qY * qX * qZ
  return [
    cy * sx * cz + sy * cx * sz,
    sy * cx * cz - cy * sx * sz,
    cy * cx * sz - sy * sx * cz,
    cy * cx * cz + sy * sx * sz,
  ].map(v => round(v, 1e-6));
}
export function quatToEuler([x, y, z, w]) {
  const sinX = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
  const ex = Math.asin(sinX);
  let ey, ez;
  if (Math.abs(sinX) < .9999) {
    ey = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y));
    ez = Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z));
  } else {
    ey = Math.atan2(-2 * (x * z - w * y), 1 - 2 * (y * y + z * z));
    ez = 0;
  }
  return [ex, ey, ez].map(v => round(v / deg, .01) || 0);
}
export function multiplyQuat([ax, ay, az, aw], [bx, by, bz, bw]) {
  return [
    aw * bx + ax * bw + ay * bz - az * by,
    aw * by - ax * bz + ay * bw + az * bx,
    aw * bz + ax * by - ay * bx + az * bw,
    aw * bw - ax * bx - ay * by - az * bz,
  ];
}
function rotationMatrix([x, y, z, w]) {
  return [
    [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
    [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
    [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
  ];
}
export function rotatePoint(rot, [px, py, pz]) {
  const m = rotationMatrix(rot);
  return m.map(row => row[0] * px + row[1] * py + row[2] * pz);
}
// The eight corners of an object in table space.
export function corners({ size, pos, rot }) {
  const half = size.map(v => v / 2);
  const out = [];
  for (let i = 0; i < 8; i++) {
    const local = [i & 1 ? half[0] : -half[0], i & 2 ? half[1] : -half[1], i & 4 ? half[2] : -half[2]];
    const turned = rotatePoint(rot, local);
    out.push([turned[0] + pos[0], turned[1] + pos[1], turned[2] + pos[2]]);
  }
  return out;
}
export function bounds(record) {
  const points = corners(record);
  const min = [0, 1, 2].map(axis => Math.min(...points.map(p => p[axis])));
  const max = [0, 1, 2].map(axis => Math.max(...points.map(p => p[axis])));
  return { min, max };
}

// The deck of a table in its own space: x across, z along (from zOffset - depth/2 to zOffset + depth/2).
export function deckRect(table) {
  const [width, depth, offset] = table.dim;
  return { minX: -width / 2, maxX: width / 2, minZ: offset - depth / 2, maxZ: offset + depth / 2 };
}
// Table turn about y in Unity degrees, and back.
export const tableYaw = table => round(2 * Math.atan2(table.rot[1], table.rot[3]) / deg, .01);
export const yawToRot = yaw => [0, round(Math.sin(yaw * deg / 2), 1e-6), 0, round(Math.cos(yaw * deg / 2), 1e-6)];

// Is there a model for this object, in this size?
export function sizeProblem(type, size) {
  const info = typeInfo[type];
  if (!info) return 'type';
  const long = size.filter(v => v > 1);
  if (size.some(v => !Number.isInteger(v) || v < 1)) return 'size';
  if (long.length > 1) return 'axes';
  if (Math.max(...size) > info.max) return 'long';
  const spec = originalAsset(type, size);
  if (!modelNames.has(spec.base) || !modelNames.has(spec.broken)) return 'model';
  return null;
}

// Placement height: the lowest y where an object of this footprint rests on the deck or on what is below.
export function restingY(records, candidate, ignore = new Set()) {
  const box = bounds({ ...candidate, pos: [candidate.pos[0], 0, candidate.pos[2]] });
  const half = (box.max[1] - box.min[1]) / 2;
  let floor = 0;
  records.forEach((other, index) => {
    if (ignore.has(index) || other.table !== candidate.table) return;
    const b = bounds(other);
    const overlapX = Math.min(box.max[0], b.max[0]) - Math.max(box.min[0], b.min[0]);
    const overlapZ = Math.min(box.max[2], b.max[2]) - Math.max(box.min[2], b.min[2]);
    if (overlapX > .05 && overlapZ > .05) floor = Math.max(floor, b.max[1]);
  });
  return round(floor + half, .0001);
}

// Problems of one stage: { level: 'error' | 'warning', code, objects: [indexes], params }.
export function validateStage(stage, level) {
  const issues = [];
  const records = stage.objects.map(toRecord);
  const add = (severity, code, objects = [], params = {}) => issues.push({ severity, code, objects, params });
  if (!records.length) add('error', 'empty');
  if (!stage.tables.length) add('error', 'noTable');
  if (level.balls < 1) add('error', 'noBalls');
  else if (records.length && level.balls < Math.ceil(records.length / 12)) add('warning', 'fewBalls', [], { balls: level.balls, objects: records.length });
  if (records.length > 160) add('warning', 'many', [], { count: records.length });
  const boxes = records.map(bounds);
  records.forEach((record, index) => {
    const table = stage.tables[record.table];
    if (!table) { add('error', 'badTable', [index], { table: record.table + 1 }); return; }
    const problem = sizeProblem(record.type, record.size);
    if (problem) add('error', 'size', [index], { problem });
    const deck = deckRect(table);
    const box = boxes[index];
    const cx = record.pos[0], cz = record.pos[2];
    if (box.min[1] < -.02) add('error', 'belowDeck', [index]);
    if (cx < deck.minX || cx > deck.maxX || cz < deck.minZ || cz > deck.maxZ) add('error', 'offTable', [index]);
    else if (box.min[0] < deck.minX - .3 || box.max[0] > deck.maxX + .3 || box.min[2] < deck.minZ - .3 || box.max[2] > deck.maxZ + .3) {
      add('warning', 'overhang', [index]);
    }
  });
  for (let a = 0; a < records.length; a++) {
    for (let b = a + 1; b < records.length; b++) {
      if (records[a].table !== records[b].table) continue;
      const [A, B] = [boxes[a], boxes[b]];
      const overlap = [0, 1, 2].map(axis => Math.min(A.max[axis], B.max[axis]) - Math.max(A.min[axis], B.min[axis]));
      if (overlap.every(v => v > .06)) add('error', 'overlap', [a, b]);
    }
  }
  records.forEach((record, index) => {
    const bottom = boxes[index].min[1];
    if (bottom < .05) return;
    const supported = records.some((other, j) => {
      if (j === index || other.table !== record.table) return false;
      const B = boxes[j], A = boxes[index];
      const overlapX = Math.min(A.max[0], B.max[0]) - Math.max(A.min[0], B.min[0]);
      const overlapZ = Math.min(A.max[2], B.max[2]) - Math.max(A.min[2], B.min[2]);
      return overlapX > .05 && overlapZ > .05 && Math.abs(B.max[1] - bottom) < .08;
    });
    if (!supported) add('warning', 'floating', [index], { gap: round(bottom, .01) });
  });
  stage.tables.forEach((table, index) => {
    if (table.dim[0] < 1 || table.dim[1] < 1) add('error', 'tableSize', [], { table: index + 1 });
    if (table.moveH && table.moveH[0] >= table.moveH[1]) add('error', 'slideRange', [], { table: index + 1 });
    if (table.moveV && table.moveV[0] >= table.moveV[1]) add('error', 'liftRange', [], { table: index + 1 });
    if ((table.moveH && !table.moveH[3]) || (table.moveV && !table.moveV[3])) add('warning', 'stillMotion', [], { table: index + 1 });
  });
  (stage.blockers ?? []).forEach((blocker, index) => {
    if (blocker[7] <= 0 && (blocker[3] !== blocker[5] || blocker[4] !== blocker[6])) add('warning', 'blockerStill', [], { blocker: index + 1 });
  });
  return issues;
}

// One-line description for lists.
export function describe(level) {
  const stages = level.stages ?? [];
  const objects = stages.reduce((sum, stage) => sum + stage.objects.length, 0);
  const tables = stages.reduce((sum, stage) => sum + stage.tables.length, 0);
  const moving = stages.some(stage => stage.tables.some(t => t.rotate !== undefined || t.moveH || t.moveV));
  const blockers = stages.reduce((sum, stage) => sum + (stage.blockers?.length ?? 0), 0);
  return { objects, tables, moving, blockers, stages: stages.length };
}

// New level: one 5 × 2 table with a short wall of cans on crates.
export function blankLevel(number, name) {
  const objects = [];
  for (let x = -2; x <= 2; x++) {
    objects.push([41, 0, 1, 1, 1, x, .5, 0], [1, 0, 1, 1, 1, x, 1.5, 0]);
  }
  return {
    level: number, name, balls: 20, difficulty: 0,
    stages: [{ tables: [{ pos: [0, 2.9, 0], rot: [0, 0, 0, 1], dim: [5, 2, 0] }], objects }],
  };
}

// Unity level file (Resources/levels/prod-14/LevelN.json) <-> compact level.
const v3 = ([x, y, z]) => ({ x, y, z });
const v4 = ([x, y, z, w]) => ({ x, y, z, w });
export function toUnity(level) {
  return {
    levelIndex: level.level, moveCount: level.balls, difficulty: level.difficulty,
    stages: level.stages.map(stage => ({
      objects: stage.objects.map(entry => {
        const r = toRecord(entry);
        return { tableId: r.table, type: r.type, size: v3(r.size), pos: v3(r.pos), rot: v4(r.rot) };
      }),
      tables: stage.tables.map((t, id) => ({
        id, pos: v3(t.pos), rot: v4(t.rot), scl: { x: 1, y: 1, z: 1 }, dim: v3(t.dim),
        doRot: t.rotate !== undefined, rotSpd: t.rotate ?? 0,
        movH: !!t.moveH, movHMin: t.moveH?.[0] ?? 0, movHMax: t.moveH?.[1] ?? 0, dirH: t.moveH?.[2] ?? 0, movSpdH: t.moveH?.[3] ?? 0,
        movV: !!t.moveV, movVMin: t.moveV?.[0] ?? 0, movVMax: t.moveV?.[1] ?? 0, dirV: t.moveV?.[2] ?? 0, movSpdV: t.moveV?.[3] ?? 0,
      })),
      blockers: (stage.blockers ?? []).map(b => ({
        width: b[0], initZ: b[1], startNormalized: b[2], minPos: { x: b[3], y: b[4] }, maxPos: { x: b[5], y: b[6] },
        posHalfCycleDuration: b[7], initRotEuler: b[8], rotInSecEuler: b[9],
      })),
    })),
  };
}

// Read a level from JSON text (a Unity level file or the compact form). Throws Error(code) with
// details in error.details when the data cannot be used.
export function parseLevel(text, fallbackNumber) {
  let data;
  try { data = JSON.parse(text); } catch (error) { throw Object.assign(new Error('json'), { details: error.message }); }
  if (Array.isArray(data)) data = data[0];
  if (!data || typeof data !== 'object' || !Array.isArray(data.stages) || !data.stages.length) throw new Error('stages');
  const num = (value, path) => {
    const n = Number(value);
    if (!Number.isFinite(n)) throw Object.assign(new Error('number'), { details: path });
    return n;
  };
  const arr = (value, length, path) => {
    if (Array.isArray(value)) return value.slice(0, length).map((v, i) => num(v, `${path}[${i}]`));
    if (value && typeof value === 'object') return 'xyzw'.slice(0, length).split('').map(k => num(value[k], `${path}.${k}`));
    throw Object.assign(new Error('number'), { details: path });
  };
  const unity = 'levelIndex' in data || 'moveCount' in data;
  const level = {
    level: Math.round(num(data.level ?? data.levelIndex ?? fallbackNumber, 'level')),
    name: typeof data.name === 'string' ? data.name.slice(0, 60) : undefined,
    balls: Math.max(1, Math.round(num(data.balls ?? data.moveCount ?? 20, 'balls'))),
    difficulty: Math.max(0, Math.min(2, Math.round(num(data.difficulty ?? 0, 'difficulty')))),
    stages: data.stages.map((stage, s) => {
      if (!Array.isArray(stage.tables) || !Array.isArray(stage.objects)) throw Object.assign(new Error('stageShape'), { details: `stages[${s}]` });
      const tables = stage.tables.map((t, i) => {
        const p = `stages[${s}].tables[${i}]`;
        const table = { pos: arr(t.pos, 3, `${p}.pos`), rot: arr(t.rot, 4, `${p}.rot`), dim: arr(t.dim, 3, `${p}.dim`) };
        if (unity ? t.doRot : t.rotate !== undefined) table.rotate = num(unity ? t.rotSpd : t.rotate, `${p}.rotate`);
        if (unity ? t.movH : t.moveH) table.moveH = unity ? [t.movHMin, t.movHMax, t.dirH, t.movSpdH].map(v => num(v, `${p}.movH`)) : arr(t.moveH, 4, `${p}.moveH`);
        if (unity ? t.movV : t.moveV) table.moveV = unity ? [t.movVMin, t.movVMax, t.dirV, t.movSpdV].map(v => num(v, `${p}.movV`)) : arr(t.moveV, 4, `${p}.moveV`);
        return table;
      });
      const objects = stage.objects.map((o, i) => {
        const p = `stages[${s}].objects[${i}]`;
        if (Array.isArray(o)) {
          if (o.length < 8) throw Object.assign(new Error('objectShape'), { details: p });
          return o.map((v, k) => num(v, `${p}[${k}]`));
        }
        return fromRecord({ type: num(o.type, `${p}.type`), table: num(o.tableId ?? 0, `${p}.tableId`), size: arr(o.size, 3, `${p}.size`), pos: arr(o.pos, 3, `${p}.pos`), rot: o.rot ? arr(o.rot, 4, `${p}.rot`) : [0, 0, 0, 1] });
      });
      const blockers = (stage.blockers ?? []).map((b, i) => {
        const p = `stages[${s}].blockers[${i}]`;
        if (Array.isArray(b)) return b.map((v, k) => num(v, `${p}[${k}]`));
        return [b.width ?? 1, b.initZ, b.startNormalized ?? 0, b.minPos?.x ?? 0, b.minPos?.y ?? 5.4, b.maxPos?.x ?? 0, b.maxPos?.y ?? 5.4, b.posHalfCycleDuration ?? 0, b.initRotEuler ?? 0, b.rotInSecEuler ?? 0]
          .map((v, k) => num(v, `${p}[${k}]`));
      });
      return { tables, objects, ...(blockers.length ? { blockers } : {}) };
    }),
  };
  for (const [s, stage] of level.stages.entries()) {
    for (const [i, o] of stage.objects.entries()) {
      if (!typeInfo[o[0]]) throw Object.assign(new Error('objectType'), { details: `stages[${s}].objects[${i}]: ${o[0]}` });
      if (!stage.tables[o[1]]) throw Object.assign(new Error('objectTable'), { details: `stages[${s}].objects[${i}]` });
    }
  }
  return level;
}

// Quick layouts for the selected table, centred on its deck: { id, vi, en, build(params) -> objects }.
export const layouts = [
  { id: 'wall', vi: 'Tường', en: 'Wall', build: ({ cols, rows, type }) => grid(cols, rows, () => type) },
  { id: 'checker', vi: 'Tường xen kẽ', en: 'Checkered wall', build: ({ cols, rows, type, type2 }) => grid(cols, rows, (x, y) => (x + y) % 2 ? type2 : type) },
  { id: 'pyramid', vi: 'Kim tự tháp', en: 'Pyramid', build: ({ cols, type }) => {
    const out = [];
    for (let row = 0; row < cols; row++) for (let i = 0; i < cols - row; i++) out.push(block(type, i - (cols - row - 1) / 2, row, 0));
    return out;
  } },
  { id: 'towers', vi: 'Các tháp', en: 'Towers', build: ({ cols, rows, type, type2 }) => {
    const out = [];
    const count = Math.max(1, Math.ceil(cols / 2));
    for (let t = 0; t < count; t++) for (let y = 0; y < rows; y++) out.push(block(y === rows - 1 ? type2 : type, (t - (count - 1) / 2) * 2, y, 0));
    return out;
  } },
  { id: 'stairs', vi: 'Bậc thang', en: 'Stairs', build: ({ cols, type }) => {
    const out = [];
    for (let x = 0; x < cols; x++) for (let y = 0; y <= x; y++) out.push(block(type, x - (cols - 1) / 2, y, 0));
    return out;
  } },
  { id: 'fort', vi: 'Pháo đài', en: 'Fort', build: ({ cols, rows, type, type2 }) => {
    const out = grid(cols, Math.max(1, rows - 1), () => type);
    for (let x = 0; x < cols; x += 2) out.push(block(type2, x - (cols - 1) / 2, Math.max(1, rows - 1), 0));
    return out;
  } },
  { id: 'jars', vi: 'Hũ trên kệ', en: 'Jars on shelves', build: ({ cols, rows, type }) => {
    const out = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push(block(y % 2 ? 11 + (x % 6) : type, x - (cols - 1) / 2, y, 0));
    return out;
  } },
  { id: 'random', vi: 'Ngẫu nhiên', en: 'Random', build: ({ cols, rows, type, type2, seed }) => {
    let state = seed || 1;
    const next = () => (state = (state * 16807) % 2147483647) / 2147483647;
    const out = [];
    for (let x = 0; x < cols; x++) {
      const height = 1 + Math.floor(next() * rows);
      for (let y = 0; y < height; y++) out.push(block(next() < .5 ? type : type2, x - (cols - 1) / 2, y, 0));
    }
    return out;
  } },
];
function block(type, x, y, z) {
  return { type, size: [1, 1, 1], pos: [x, y + .5, z], rot: [0, 0, 0, 1] };
}
function grid(cols, rows, pick) {
  const out = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) out.push(block(pick(x, y), x - (cols - 1) / 2, y, 0));
  return out;
}
