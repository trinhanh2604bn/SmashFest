// Targets of the original levels (ObjectType in the game's code) and the GLBs that draw them.
// Sizes are in cubes; one cube is 0.706 m in this game. Long pieces use the archive's _Nx/_Ny/_Nz meshes
// and break into the matching 1×N particle mesh, turned to lie along the piece.
export const unit = .706;
const gap = .006;

const jarColors = { 11: 'Blue', 12: 'Pink', 13: 'Yellow', 14: 'Red', 15: 'Orange', 16: 'Purple' };
const jarPieces = { Blue: 'Blueberry', Pink: 'Grapes', Yellow: 'Honey', Red: 'Strawberry', Orange: 'Apricot', Purple: 'Plum' };
const jarTint = { Blue: '#3f6fe6', Pink: '#e04aa8', Yellow: '#f2b532', Red: '#e0453c', Orange: '#f08a2c', Purple: '#8e47d8' };
export const typeNames = {
  1: 'Lon tròn', 2: 'Chóp', 3: 'Lon vuông', 11: 'Hũ sơn xanh', 12: 'Hũ sơn hồng', 13: 'Hũ sơn vàng',
  14: 'Hũ sơn đỏ', 15: 'Hũ sơn cam', 16: 'Hũ sơn tím', 21: 'Khối đá', 22: 'Trụ đá', 41: 'Thùng gỗ', 42: 'Trụ gỗ',
  61: 'Khối băng', 62: 'Trụ băng',
};

// BasicObject.GetHitAudioType and PlayBreakAudio: the sound when the ball first strikes an object and
// when it breaks (on the sand, or a jar under the ball). Jars make no hit sound; they break at once.
function objectSounds(type) {
  if (type >= 1 && type <= 3) return ['CanHit', 'CanBreak'];
  if (type >= 11 && type <= 16) return [null, 'JarBreak'];
  if (type === 21 || type === 22) return ['StoneHit', 'StoneBreak'];
  if (type === 41) return ['BoxHit', 'BoxBreak'];
  if (type === 42) return ['BoxCylinderHit', 'BoxCylinderBreak'];
  if (type === 61 || type === 62) return ['IceHit', 'IceBreak'];
  return [null, null];
}

// ObjectMassMaps in the game: mass by type and volume in cubes. A can cube weighs 1, a stone cube 4.
// The playfield turns these units into kilograms with the tuned mass of one unit (tuning.js).
export function originalMass(type, volume) {
  const steps = Math.max(0, Math.min(4, volume - 1));
  if (type === 1 || type === 3) return volume;
  if (type === 2) return .75;
  if (type >= 11 && type <= 16) return Math.min(3, volume);
  if (type === 21 || type === 22) return 4 + 2 * steps;
  if (type === 41) return 2.5 + 1.25 * steps;
  if (type === 42 || type === 62) return 3 + 1.5 * steps;
  if (type === 61) return 3 + 1.5 * Math.max(0, Math.min(7, volume - 1));
  return 1;
}

export function originalAsset(type, [sx, sy, sz]) {
  const length = Math.max(sx, sy, sz);
  const axis = sx > 1 ? 'x' : sy > 1 ? 'y' : sz > 1 ? 'z' : '';
  const suffix = axis ? `_${length}${axis}` : '';
  let base, broken, skin = null, shape = 'box', color = '#c8833a', wood = false;
  if (type === 1) [base, broken, skin, shape, color] = [`Can_Cylinder${suffix}`, `Can_3DParticle_1x${length}`, 'can-blue', 'round', '#4a7ce0'];
  else if (type === 2) [base, broken, skin, shape, color] = ['Can_Cone', 'Can_Conical3DParticle', 'cone-blue', 'cone', '#4a7ce0'];
  else if (type === 3) [base, broken, skin, color] = [`Can_Square${suffix}`, `CanSquare_3DParticle_1x${length}`, 'can-blue', '#4a7ce0'];
  else if (jarColors[type]) {
    const name = jarColors[type];
    [base, broken, shape, color] = [`JamJar_${name}${suffix}`, `JamJar_${jarPieces[name]}_3DParticle_1x${length}`, 'round', jarTint[name]];
  } else if (type === 21) [base, broken, color] = [`Stone_Square${suffix}`, `Stone_3DParticle_1x${length}`, '#7d7f99'];
  else if (type === 22) [base, broken, shape, color] = [`Stone_Cylinder${suffix}`, `StoneCircle_3DParticle_1x${length}`, 'round', '#7d7f99'];
  else if (type === 41) [base, broken, skin, wood] = [`Box_Square${suffix}`, `Box_3DParticle_1x${length}`, 'crate', true];
  else if (type === 42) [base, broken, shape, wood] = [`Box_Cylinder${suffix}`, `Box_Cylinder_3DParticle_1x${length}`, 'round', true];
  else if (type === 61) [base, broken, color] = [`Ice_Square${suffix}`, `Ice_3DParticle_1x${length}`, '#9fdcff'];
  else if (type === 62) [base, broken, shape, color] = [`Ice_Cylinder${suffix}`, `IceCircle_3DParticle_1x${length}`, 'round', '#9fdcff'];
  else throw new Error(`Unsupported original object type ${type}`);
  // Round hulls only work standing up; lying cylinders collide as boxes.
  if (shape === 'round' && (axis === 'x' || axis === 'z')) shape = 'box';
  return {
    key: base, base, broken, skin, shape, color, wood, type, ice: type === 61 || type === 62,
    groundBroken: jarColors[type] ? broken.replace('_3DParticle_', '_3DParticle_Ground_') : null,
    original: true, jar: type >= 11 && type <= 16, hitSound: objectSounds(type)[0], breakSound: objectSounds(type)[1],
    massUnits: originalMass(type, sx * sy * sz), stone: type === 21 || type === 22,
    // The particle meshes stand upright; lay them along x or z for long pieces.
    brokenTurn: axis === 'x' ? 'z' : axis === 'z' ? 'x' : null,
    width: sx * unit - gap, height: sy * unit - gap, depth: sz * unit - gap,
  };
}
