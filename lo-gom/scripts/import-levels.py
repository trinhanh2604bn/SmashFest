"""Import the original Smash Fest levels and the target models they use from the APK ingredients ZIP.

Usage (from lo-gom): python scripts/import-levels.py <zip> [first] [last]   (default: all 1000)

Writes src/original-levels/index.json (number, balls, difficulty and stage count of every level, plus the
game's loop order for players past the last level) and chunk-NN.json files of 50 levels each, which the
game loads only when one of their levels opens. Copies the needed GLBs to src/targets/.
Level files come from output/unity/data/Resources/levels/prod-14/; models from output/models/.
"""
import json, pathlib, sys, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
archive = zipfile.ZipFile(sys.argv[1] if len(sys.argv) > 1 else root / '../../smash-fest-547-apkpure-9774a5_Ingredients.zip')
levels_dir = 'Ingredients/output/unity/data/Resources/levels/prod-14/'
metadata = json.loads(archive.read(levels_dir + 'metadata.json'))
first, last = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (1, metadata['levelCount'])
chunk_size = 50

# ObjectType enum from code/dump.cs -> (model family, broken family).
jars = {11: 'Blue', 12: 'Pink', 13: 'Yellow', 14: 'Red', 15: 'Orange', 16: 'Purple'}
jar_pieces = {'Blue': 'Blueberry', 'Pink': 'Grapes', 'Yellow': 'Honey', 'Red': 'Strawberry', 'Orange': 'Apricot', 'Purple': 'Plum'}


def models_for(kind, size):
    """GLB names for an object: (intact, broken). Long pieces use the _Nx/_Ny/_Nz meshes."""
    sx, sy, sz = size
    length = max(size)
    axis = 'x' if sx > 1 else 'y' if sy > 1 else 'z' if sz > 1 else ''
    suffix = f'_{length}{axis}' if axis else ''
    if kind == 1:
        return f'Can_Cylinder{suffix}', f'Can_3DParticle_1x{length}'
    if kind == 2:
        return 'Can_Cone', 'Can_Conical3DParticle'
    if kind == 3:
        return f'Can_Square{suffix}', f'CanSquare_3DParticle_1x{length}'
    if kind in jars:
        color = jars[kind]
        return f'JamJar_{color}{suffix}', f'JamJar_{jar_pieces[color]}_3DParticle_1x{length}'
    if kind == 21:
        return f'Stone_Square{suffix}', f'Stone_3DParticle_1x{length}'
    if kind == 22:
        return f'Stone_Cylinder{suffix}', f'StoneCircle_3DParticle_1x{length}'
    if kind == 41:
        return f'Box_Square{suffix}', f'Box_3DParticle_1x{length}'
    if kind == 42:
        return f'Box_Cylinder{suffix}', f'Box_Cylinder_3DParticle_1x{length}'
    if kind == 61:
        return f'Ice_Square{suffix}', f'Ice_3DParticle_1x{length}'
    if kind == 62:
        return f'Ice_Cylinder{suffix}', f'IceCircle_3DParticle_1x{length}'
    raise ValueError(f'unsupported object type {kind}')


r = lambda v: round(v, 4)
levels, needed = [], set()
for n in range(first, last + 1):
    data = json.loads(archive.read(f'{levels_dir}Level{n}.json'))
    stages = []
    for stage in data['stages']:
        tables = []
        for t in stage['tables']:
            tables.append({
                'pos': [r(t['pos'][k]) for k in 'xyz'], 'rot': [r(t['rot'][k]) for k in 'xyzw'],
                'dim': [r(t['dim'][k]) for k in 'xyz'],
                **({'rotate': r(t['rotSpd'])} if t['doRot'] else {}),
                **({'moveH': [r(t['movHMin']), r(t['movHMax']), t['dirH'], r(t['movSpdH'])]} if t['movH'] else {}),
                **({'moveV': [r(t['movVMin']), r(t['movVMax']), t['dirV'], r(t['movSpdV'])]} if t['movV'] else {}),
            })
        objects = []
        for o in stage['objects']:
            size = [int(round(o['size'][k])) for k in 'xyz']
            needed.update(models_for(o['type'], size))
            entry = [o['type'], o['tableId'], *size, *(r(o['pos'][k]) for k in 'xyz')]
            if abs(o['rot']['w']) < .9999:
                entry += [r(o['rot'][k]) for k in 'xyzw']
            objects.append(entry)
        # Blocker: [width, z, start (0-1), min x, min y, max x, max y, half cycle s, start turn °, turn °/s].
        blockers = [[r(b['width']), r(b['initZ']), r(b['startNormalized']), r(b['minPos']['x']), r(b['minPos']['y']),
                     r(b['maxPos']['x']), r(b['maxPos']['y']), r(b['posHalfCycleDuration']), r(b['initRotEuler']),
                     r(b['rotInSecEuler'])] for b in stage.get('blockers') or []]
        if blockers:
            needed.add('Blocker')
        stages.append({'tables': tables, 'objects': objects, **({'blockers': blockers} if blockers else {})})
    levels.append({'level': data['levelIndex'], 'balls': data['moveCount'], 'difficulty': data['difficulty'], 'stages': stages})

# Materials: 1 cans and cones, 2 paint jars, 4 stone, 8 crates, 16 logs, 32 ice.
# Features: 1 turning table, 2 sliding table, 4 lifting table, 8 blocker, 16 several tables.
def summary(level):
    objects = [o for stage in level['stages'] for o in stage['objects']]
    groups = {1: 1, 2: 1, 3: 1, 21: 4, 22: 4, 41: 8, 42: 16, 61: 32, 62: 32}
    materials = 0
    for o in objects:
        materials |= 2 if 11 <= o[0] <= 16 else groups.get(o[0], 0)
    features = 0
    for stage in level['stages']:
        for t in stage['tables']:
            features |= (1 if 'rotate' in t else 0) | (2 if 'moveH' in t else 0) | (4 if 'moveV' in t else 0)
        features |= (8 if stage.get('blockers') else 0) | (16 if len(stage['tables']) > 1 else 0)
    return [len(objects), materials, features]


# The level editor can place any object in any size the game has, so copy every model of the catalog too.
longest = {1: 5, 2: 1, 3: 5, 21: 5, 22: 5, 41: 5, 42: 5, 61: 8, 62: 5, **{jar: 3 for jar in jars}}
for kind, top in longest.items():
    for length in range(1, top + 1):
        for axis in ([0] if length == 1 else [0, 1, 2]):
            size = [1, 1, 1]
            size[axis] = length
            needed.update(models_for(kind, size))

# Jars have a separate ground-break prefab for every colour and length.
needed.update(name.replace('_3DParticle_', '_3DParticle_Ground_')
              for name in list(needed) if name.startswith('JamJar_') and '_3DParticle_' in name)

out = root / 'src/original-levels'
out.mkdir(exist_ok=True)
for old in out.glob('chunk-*.json'):
    old.unlink()
compact = lambda value: json.dumps(value, separators=(',', ':'))
(out / 'index.json').write_text(compact({
    'chunkSize': chunk_size, 'loop': metadata.get('loopList', []),
    # Per level: number, balls, difficulty, stages, objects, materials mask, features mask (see summary()).
    'levels': [[l['level'], l['balls'], l['difficulty'], len(l['stages']), *summary(l)] for l in levels],
}))
for start in range(0, len(levels), chunk_size):
    (out / f'chunk-{start // chunk_size + 1:02d}.json').write_text(compact(levels[start:start + chunk_size]))
targets = root / 'src/targets'
targets.mkdir(exist_ok=True)
models = {pathlib.PurePosixPath(i.filename).stem for i in archive.infolist() if i.filename.startswith('Ingredients/output/models/') and i.filename.endswith('.glb')}
missing = sorted(name for name in needed if name not in models)
for name in sorted(needed - set(missing)):
    (targets / f'{name}.glb').write_bytes(archive.read(f'Ingredients/output/models/{name}.glb'))
print(f'levels {first}-{last}: {len(levels)} written, {len(needed) - len(missing)} models copied, missing: {missing}')
