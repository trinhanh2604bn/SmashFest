// cannon-es 0.20 Narrowphase.createFrictionFromAverage with its lever arms the right way round.
//
// With enableFrictionReduction each touching pair gets two friction equations at the average of its contact
// points. Cannon's version adds each contact's B-side offset (rj) into the A-side average and the reverse, so
// the friction acts at the wrong point on both bodies. On a turning table the table's lever arm becomes the
// object's own small one, so the table's spin never reaches the friction and objects stay put while the
// table turns under them; between stacked jars the misplaced friction twists them, and they rock and turn
// in place for as long as they stay awake. This version averages each side's own offsets (and the normal
// as seen from A), and is otherwise Cannon's.
import { Narrowphase, Vec3 } from 'cannon-es';

const averageNormal = new Vec3();
const averageA = new Vec3();
const averageB = new Vec3();

function createFrictionFromAverage(numContacts) {
  let contact = this.result[this.result.length - 1];
  if (!this.createFrictionEquationsFromContact(contact, this.frictionResult) || numContacts === 1) return;
  const f1 = this.frictionResult[this.frictionResult.length - 2];
  const f2 = this.frictionResult[this.frictionResult.length - 1];
  averageNormal.setZero();
  averageA.setZero();
  averageB.setZero();
  // The friction equations belong to the last contact's pair: bi is body A.
  const bodyA = contact.bi;
  for (let i = 0; i !== numContacts; i++) {
    contact = this.result[this.result.length - 1 - i];
    if (contact.bi === bodyA) {
      averageNormal.vadd(contact.ni, averageNormal);
      averageA.vadd(contact.ri, averageA);
      averageB.vadd(contact.rj, averageB);
    } else {
      averageNormal.vsub(contact.ni, averageNormal);
      averageA.vadd(contact.rj, averageA);
      averageB.vadd(contact.ri, averageB);
    }
  }
  const scale = 1 / numContacts;
  averageA.scale(scale, f1.ri);
  averageB.scale(scale, f1.rj);
  f2.ri.copy(f1.ri);
  f2.rj.copy(f1.rj);
  averageNormal.normalize();
  averageNormal.tangents(f1.t, f2.t);
}

export const cannonCreateFrictionFromAverage = Narrowphase.prototype.createFrictionFromAverage;

export function installFrictionAverageFix() {
  Narrowphase.prototype.createFrictionFromAverage = createFrictionFromAverage;
}
