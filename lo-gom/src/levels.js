import { impactLayouts } from '../../shared/impact/impact-layouts.js';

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

export const levels = [
  {name:'Ba tháp thiếc', shots:20, stages:[{layout:{pieces:towers, aim:0, shoreView:true}}]},
  {name:'Hai bàn tím', shots:20, stages:[{layout:{pieces:wall([-5,-4,-3,-2,2,3,4,5],1), split:true, shoreView:true}}]},
  {name:'Tường sao xanh', shots:20, stages:[{layout:{pieces:wall([-2,-1,0,1,2],4),shoreView:true}}]},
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
