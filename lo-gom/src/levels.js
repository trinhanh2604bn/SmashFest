import { impactLayouts } from '../../shared/impact/impact-layouts.js';
import { originalLevels } from './original-levels.js';

const towers = [];
for (let tier=0;tier<5;tier++) {
  for(const x of [-.5,.5]) towers.push([x,tier,0,0]);
  for(const side of [-3,3]){
    if(tier===3)towers.push([side,tier,0,7]);
    else for(const offset of [-.5,.5])towers.push([side+offset,tier,0,1]);
  }
}
for(const x of [-3.5,-2.5,-.5,.5,2.5,3.5])towers.push([x,5,0,2]);
function wall(columns, kind) {
  return Array.from({length:5},(_,tier)=>columns.map(x=>[x,tier,0,kind])).flat();
}

// One Unity unit of the original levels (a target cube) in metres.
const unit = .706;
const turn = degrees => degrees * Math.PI / 180;
// The opening frames of the video show 9.3 columns of deck under the towers. This layout is not in the
// v547 level files, so it follows the video; its table sits 2.74 units back like Level5's.
const shoreMargin = .9;
// Every reference level shares the camera and cannon placement that frames the three towers.
export const shoreFrame = {pieces:towers, margin:shoreMargin};
// The original game's levels come first, in order, as in the recording; the hand-built layouts follow.
export const levels = [
  ...originalLevels,
  {name:'Ba tháp thiếc', shots:20, stages:[{layout:{...shoreFrame, aim:0, shoreView:true, tables:[{back:2.74*unit}]}}]},
  // Level4.json: two 5 × 1 tables at x = ±2.7, 5 units back, turned 40 degrees so the outer ends come forward.
  // The video's decks run about half a cube past each end of the stacks, so they are one unit wider here.
  {name:'Hai bàn tím', shots:20, stages:[{layout:{
    pieces:wall([-4.7,-3.7,-2.7,-1.7,-.7,.7,1.7,2.7,3.7,4.7],1), margin:unit, depth:unit, aim:4, shoreView:true,
    tables:[{columns:[-4.7,-.7], yaw:turn(40), back:5*unit}, {columns:[.7,4.7], yaw:turn(-40), back:5*unit}],
  }}]},
  // Level6.json: 25 boxes on a 5 × 1 table. The video's deck is 6.3 cubes wide, so this one is 6.1 plus edges.
  {name:'Tường sao xanh', shots:20, stages:[{layout:{pieces:wall([-2,-1,0,1,2],4), margin:1.1*unit, depth:unit, aim:2, shoreView:true}}]},
  { name: 'Sân phơi gốm', shots: 2, stages: [{ layout: impactLayouts.single, cameraLayout: impactLayouts.tower }] },
  { name: impactLayouts.row.label, shots: 5, stages: [{
    layout: { ...impactLayouts.row, pieces: impactLayouts.row.pieces.map(([x, tier, z]) => [z, tier, -x]) },
    assetIndex: 1,
    cameraLayout: impactLayouts.tower,
  }] },
  { name: impactLayouts.tower.label, shots: 7, stages: [{ layout: impactLayouts.tower, assetIndex: 4 }] },
  { name: impactLayouts.cascade.label, shots: 7, stages: [{ layout: impactLayouts.cascade }] },
  { name: impactLayouts.pyramid.label, shots: 10, stages: [{ layout: impactLayouts.pyramid }] },
  { name: impactLayouts.bridge.label, shots: 8, stages: [{ layout: impactLayouts.bridge, motion: 'slide' }] },
  { name: impactLayouts.fortress.label, shots: 28, stages: [
    { layout: impactLayouts.fortress, motion: 'lift' },
    { layout: impactLayouts.cascade, motion: 'slide' },
  ] },
];
