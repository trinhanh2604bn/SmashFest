// Levels imported from the original game's level files (see scripts/import-levels.py): all 1000 of them.
// The index lists every level; the full data comes in chunks of 50 that load when one of their levels opens.
import index from './original-levels/index.json';
import { originalAsset } from './original-catalog.js';

const chunks = import.meta.glob('./original-levels/chunk-*.json', { import: 'default' });

// After the last level the game keeps going through this order (metadata.json loopList).
export const originalLoop = index.loop;

export const originalLevels = index.levels.map(([level, balls, difficulty, stageCount]) => ({
  name: `Level ${level}`,
  shots: balls,
  original: { level, balls, difficulty, stages: null },
  stages: Array.from({ length: stageCount }, () => ({ layout: { original: null, shoreView: true, pieces: [] } })),
}));

// Fill in a level's tables and objects from its chunk. Other levels resolve at once.
export async function loadOriginalLevel(level) {
  const { original } = level;
  if (!original || original.stages) return level;
  const chunk = Math.ceil(original.level / index.chunkSize);
  const data = await chunks[`./original-levels/chunk-${String(chunk).padStart(2, '0')}.json`]();
  const full = data[(original.level - 1) % index.chunkSize];
  full.stages.forEach((stage, i) => { level.stages[i].layout.original = stage; });
  original.stages = full.stages;
  return level;
}

// Every target spec a level needs, so its models can load before the level opens.
export function levelSpecs(level) {
  if (!level.original?.stages) return [];
  const specs = new Map();
  for (const stage of level.original.stages) {
    for (const [type, , sx, sy, sz] of stage.objects) {
      const spec = originalAsset(type, [sx, sy, sz]);
      specs.set(spec.key, spec);
    }
  }
  return [...specs.values()];
}

// Index facts of an original level (objects, materials and features masks; see scripts/import-levels.py).
const indexByNumber = new Map(index.levels.map(row => [row[0], row]));
export function originalIndexInfo(number) {
  const row = indexByNumber.get(number);
  return row ? { objects: row[4], materials: row[5], features: row[6] } : null;
}

// Editor drafts: put level data (compact form, as in the chunks) into a level of the list. The first edit
// of an original level keeps its shipped data so a draft can be discarded.
const shipped = new WeakMap();
const copy = value => JSON.parse(JSON.stringify(value));
export function applyLevelData(level, data) {
  if (!level.custom && level.original?.stages && !shipped.has(level)) shipped.set(level, copy(level.original));
  level.original = { ...copy(data) };
  level.shots = data.balls;
  if (level.custom) level.name = data.name ?? level.name;
  level.stages = level.original.stages.map(stage => ({ layout: { original: stage, shoreView: true, pieces: [] } }));
  return level;
}
export function pristineData(level) {
  return shipped.has(level) ? copy(shipped.get(level)) : null;
}
// A level made in the editor (numbers from 1001 up).
export function makeLevelEntry(data) {
  return applyLevelData({ name: data.name ?? `Level ${data.level}`, custom: true, shots: data.balls, original: null, stages: [] }, data);
}
