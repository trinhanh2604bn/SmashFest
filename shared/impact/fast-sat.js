// A faster ConvexPolyhedron.findSeparatingAxis for cannon-es, with the same result.
//
// Cannon projects both hulls onto every candidate axis: each hull's face normals, then the cross product of
// every pair of edge directions. Two 8-sided jars give 17 + 17 + 20 × 20 axes, and each projection turns the
// axis into the hull's frame first. Big levels keep hundreds of such pairs in contact, so this test was most
// of every physics step. This version
//   - places each hull's vertices in the world once per pair, so an axis costs plain dot products;
//   - turns B's edge directions once per pair instead of once per edge pair;
//   - skips an axis that can neither separate the hulls nor beat the shallowest overlap found so far. Each
//     hull holds a ball about its own origin (radius: the nearest face plane), so along an axis n the
//     overlap is at least rA + rB − |n·(pB − pA)|. When that bound is above the current minimum the axis
//     cannot change the answer: Cannon would test it and move on.
// The axes are tried in Cannon's order and compared the same way, so the chosen axis is Cannon's.
import { ConvexPolyhedron, Vec3 } from 'cannon-es';

let vertsA = new Float64Array(96);
let vertsB = new Float64Array(96);
let countA = 0;
let countB = 0;
let edgesB = new Float64Array(96);
let spanMin = 0;
let spanMax = 0;
const point = new Vec3();
const axis = new Vec3();
const edge = new Vec3();
const cross = new Vec3();

// Radius of the largest ball about the hull's origin that the hull contains, or -Infinity when the origin
// is not inside every face plane (then no axis is skipped).
function innerRadius(hull) {
  if (hull.satVertices === hull.vertices && hull.satFaces === hull.faces) return hull.satInner;
  let inner = Infinity;
  for (let f = 0; f < hull.faces.length; f++) {
    const normal = hull.faceNormals[f];
    const corner = hull.vertices[hull.faces[f][0]];
    const distance = normal.x * corner.x + normal.y * corner.y + normal.z * corner.z;
    if (!(distance > 0)) { inner = -Infinity; break; }
    if (distance < inner) inner = distance;
  }
  hull.satVertices = hull.vertices;
  hull.satFaces = hull.faces;
  // A little under the exact value, so rounding never lets a deciding axis through.
  hull.satInner = inner === -Infinity ? inner : inner * (1 - 1e-7) - 1e-9;
  return hull.satInner;
}

function placeVertices(hull, pos, quat, out) {
  const vertices = hull.vertices;
  const n = vertices.length;
  if (out.length < n * 3) out = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) {
    quat.vmult(vertices[i], point);
    out[3 * i] = point.x + pos.x;
    out[3 * i + 1] = point.y + pos.y;
    out[3 * i + 2] = point.z + pos.z;
  }
  return out;
}

function span(verts, count, x, y, z) {
  let min = verts[0] * x + verts[1] * y + verts[2] * z;
  let max = min;
  for (let i = 3; i < count * 3; i += 3) {
    const value = verts[i] * x + verts[i + 1] * y + verts[i + 2] * z;
    if (value > max) max = value;
    else if (value < min) min = value;
  }
  spanMin = min;
  spanMax = max;
}

// Overlap along the axis, or -1 when it separates the hulls (Cannon's testSepAxis).
function overlap(x, y, z) {
  span(vertsA, countA, x, y, z);
  const minA = spanMin;
  const maxA = spanMax;
  span(vertsB, countB, x, y, z);
  if (maxA < spanMin || spanMax < minA) return -1;
  const d0 = maxA - spanMin;
  const d1 = spanMax - minA;
  return d0 < d1 ? d0 : d1;
}

function findSeparatingAxis(hullB, posA, quatA, posB, quatB, target, faceListA, faceListB) {
  const hullA = this;
  countA = hullA.vertices.length;
  countB = hullB.vertices.length;
  vertsA = placeVertices(hullA, posA, quatA, vertsA);
  vertsB = placeVertices(hullB, posB, quatB, vertsB);
  const reach = innerRadius(hullA) + innerRadius(hullB);
  const dx = posB.x - posA.x;
  const dy = posB.y - posA.y;
  const dz = posB.z - posA.z;
  let dmin = Number.MAX_VALUE;

  // Returns false when the axis separates the hulls.
  const test = (x, y, z) => {
    const along = dx * x + dy * y + dz * z;
    const least = reach - (along < 0 ? -along : along);
    if (least > 0 && least > dmin) return true;
    const depth = overlap(x, y, z);
    if (depth < 0) return false;
    if (depth < dmin) {
      dmin = depth;
      target.set(x, y, z);
    }
    return true;
  };

  if (!hullA.uniqueAxes) {
    const faces = faceListA ? faceListA.length : hullA.faces.length;
    for (let i = 0; i < faces; i++) {
      quatA.vmult(hullA.faceNormals[faceListA ? faceListA[i] : i], axis);
      if (!test(axis.x, axis.y, axis.z)) return false;
    }
  } else {
    for (let i = 0; i !== hullA.uniqueAxes.length; i++) {
      quatA.vmult(hullA.uniqueAxes[i], axis);
      if (!test(axis.x, axis.y, axis.z)) return false;
    }
  }
  if (!hullB.uniqueAxes) {
    const faces = faceListB ? faceListB.length : hullB.faces.length;
    for (let i = 0; i < faces; i++) {
      quatB.vmult(hullB.faceNormals[faceListB ? faceListB[i] : i], axis);
      if (!test(axis.x, axis.y, axis.z)) return false;
    }
  } else {
    for (let i = 0; i !== hullB.uniqueAxes.length; i++) {
      quatB.vmult(hullB.uniqueAxes[i], axis);
      if (!test(axis.x, axis.y, axis.z)) return false;
    }
  }

  const edgeCountB = hullB.uniqueEdges.length;
  if (edgesB.length < edgeCountB * 3) edgesB = new Float64Array(edgeCountB * 3);
  for (let j = 0; j < edgeCountB; j++) {
    quatB.vmult(hullB.uniqueEdges[j], edge);
    edgesB[3 * j] = edge.x;
    edgesB[3 * j + 1] = edge.y;
    edgesB[3 * j + 2] = edge.z;
  }
  for (let i = 0; i !== hullA.uniqueEdges.length; i++) {
    quatA.vmult(hullA.uniqueEdges[i], edge);
    for (let j = 0; j < edgeCountB; j++) {
      cross.set(
        edge.y * edgesB[3 * j + 2] - edge.z * edgesB[3 * j + 1],
        edge.z * edgesB[3 * j] - edge.x * edgesB[3 * j + 2],
        edge.x * edgesB[3 * j + 1] - edge.y * edgesB[3 * j],
      );
      if (cross.almostZero()) continue;
      cross.normalize();
      if (!test(cross.x, cross.y, cross.z)) return false;
    }
  }

  if (dx * target.x + dy * target.y + dz * target.z > 0) target.negate(target);
  return true;
}

export const cannonFindSeparatingAxis = ConvexPolyhedron.prototype.findSeparatingAxis;

export function installFastSeparatingAxis() {
  ConvexPolyhedron.prototype.findSeparatingAxis = findSeparatingAxis;
}
