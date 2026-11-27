import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const finishes = new Map();
function part(g,geometry,color,x,y,z) {
  if(!finishes.has(color))finishes.set(color,new T.MeshStandardMaterial({color,roughness:.56,side:T.DoubleSide}));
  const obj=new T.Mesh(geometry,finishes.get(color));obj.position.set(x,y,z);g.add(obj);return obj;
}
const timber='#c5833e',honey='#e5a54b',rope='#d9ae73', blue='#1485b4', red='#ec5038', cream='#fff1cd';
const box=(g,c,x,y,z,w,h,d)=>part(g,new T.BoxGeometry(w,h,d),c,x,y,z);
function pole(g,c,a,b,r,tip=r) {
  const A=new T.Vector3(...a), B=new T.Vector3(...b), dir=B.clone().sub(A);
  const p=part(g,new T.CylinderGeometry(tip,r,dir.length(),12),c,...A.addScaledVector(dir,.5).toArray());
  p.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),dir.normalize());return p;
}
export function buoy(radius) {
  const g=new T.Group();g.name='LifeRing';
  for(let i=0;i<8;i++){
    const band=part(g,new T.TorusGeometry(radius,radius*.23,14,14,Math.PI/4+.003),i%2?cream:red,0,0,0);
    band.rotation.z=i*Math.PI/4;
  }
  return g;
}
function group(parent,name,x,y,z){
  const g=new T.Group();g.name=name;g.position.set(x,y,z);parent.add(g);return g;
}
function triangle(g,points,c){
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(points.flat(),3));geo.computeVertexNormals();
  part(g,geo,c,0,0,0);
}
function flags(g,x1,x2,y,z,n){
  g=group(g,'Pennants',0,0,0);
  const colors=['#f45244','#ffcb32','#14c8a4','#9e62e0','#198bd1','#ff68a3'];
  for(let i=0;i<n;i++){
    const x=x1+(x2-x1)*i/n,w=(x2-x1)/n;
    const sag=t=>y-.28*Math.sin(Math.PI*t/n);
    pole(g,rope,[x,sag(i),z],[x+w,sag(i+1),z],.012);
    triangle(g,[[x,sag(i),z],[x+w*.82,sag(i+.82),z],[x+w*.43,sag(i+.42)-.24,z+.02]],colors[i%6]);
  }
}
function shell(g,x,y){
  for(let i=-3;i<=3;i++){
    const p=part(g,new T.SphereGeometry(1,10,8),cream,x+i*.022,y,.19);
    p.scale.set(.041,.115,.026);p.rotation.z=-i*.16;
  }
}
export function addBoardwalk(scene) {
  const arch=group(scene,'BeachGate',0,0,-7);
  for(const side of [-1,1]){
    box(arch,timber,side*1.16,.9,0,.22,1.8,.25);
    box(arch,honey,side*1.16,1.8,0,.35,.24,.34);
    pole(arch,timber,[side*1.15,1.35,0],[side*.72,1.81,0],.072);
    for(let i=0;i<3;i++)box(arch,blue,side*1.16,.52+i*.35,.135,.074,.074,.022).rotation.z=Math.PI/4;
    shell(arch,side*.49,1.98);
  }
  const board=new T.Shape();board.moveTo(-1.38,1.68);board.quadraticCurveTo(0,2.02,1.38,1.68);board.lineTo(1.38,2.03);board.quadraticCurveTo(0,2.37,-1.38,2.03);board.closePath();
  part(arch,new T.ExtrudeGeometry(board,{depth:.24,bevelThickness:.025,bevelSize:.02,bevelSegments:2}),honey,0,0,-.13);
  const ring=buoy(.175);ring.position.set(0,2.04,.2);arch.add(ring);
  for(const x of [-1.55,1.55])pole(arch,timber,[x,0,0],[x,2.52,0],.035);
  flags(arch,-1.55,1.55,2.52,0,14);
  for(const s of [-1,1])flags(arch,1.4*s,2.42*s,1.97,0,6);
  const hut=group(scene,'LifeguardHut',2.27,0,-7.35);hut.rotation.y=-.24;
  for(const x of [-.55,.55])for(const z of [-.48,.48])pole(hut,timber,[x*1.24,0,z*1.2],[x,1.06,z],.083);
  box(hut,timber,0,.84,0,1.56,.15,1.45);
  for(let i=0;i<10;i++) box(hut,i%2?blue:'#2697be',(i-4.5)*.108,1.43,-.10,.107,1.02,.89);
  box(hut,'#14557e',-.22,1.33,.357,.31,.7,.035);
  const port=part(hut,new T.TorusGeometry(.157,.034,9,32),'#ffcd50',.25,1.56,.38);
  box(hut,honey,port.position.x,1.56,.38,.026,.30,.03);box(hut,honey,port.position.x,1.56,.38,.30,.026,.03);
  for(const x of [-.68,-.22,.23,.68]) box(hut,timber,x,1.05,.65,.055,.38,.065);
  box(hut,red,0,1.19,.65,1.46,.075,.08);
  for(let i=0;i<4;i++)part(hut,new T.ConeGeometry(.99-i*.17,.44,8),i%2?'#e3a73f':'#f5be53',0,1.97+i*.095,-.06);
  pole(hut,timber,[0,2.34,0],[0,2.74,0],.027);
  triangle(hut,[[0,2.73,0],[.32,2.62,.02],[0,2.52,0]],red);
  for(const x of [-.63,-.27])pole(hut,timber,[x,0,1.17],[x,.91,.60],.036);
  for(let i=1;i<=5;i++)box(hut,honey,-.45,i*.147,1.17-i*.092,.38,.036,.105);
  const hutRing=buoy(.14);hutRing.position.set(.21,1.13,.72);hut.add(hutRing);
  const surf=group(hut,'Surfboard',.54,.48,.82);surf.rotation.z=.14;
  const surfBody=part(surf,new T.SphereGeometry(1,20,18),'#ffc14b',0,0,0);surfBody.scale.set(.135,.49,.044);
  for(let i=-2;i<=2;i++)box(surf,red,0,i*.115,.044,.103,.033,.006).rotation.z=-.38;
  for(const [x,z,turn] of [[-4.3,-15,.17],[5.6,-17,-.23]]){
    const boat=group(scene,x<0?'SailboatCoral':'SailboatPink',x,.03,z);boat.rotation.y=turn;
    const hull=part(boat,new T.SphereGeometry(1,20,12),timber,0,.09,0);hull.scale.set(.61,.12,.20);
    pole(boat,cream,[0,.08,0],[0,1.09,0],.018);
    triangle(boat,[[-.47,.26,0],[-.03,1.07,0],[-.03,.27,0]],cream);
    triangle(boat,[[.025,.99,0],[.40,.29,0],[.025,.29,0]],x<0?red:'#ed79a0');
  }
  for(const object of [arch,hut,...scene.children.filter(c=>c.name.startsWith('Sailboat'))])batchStatic(object);
}

function batchStatic(parent) {
  for(const child of [...parent.children])if(child.isGroup)batchStatic(child);
  const grouped=new Map();
  for(const m of parent.children.filter(o=>o.isMesh)){
    const geo=m.geometry.index?m.geometry.toNonIndexed():m.geometry.clone();
    geo.deleteAttribute('uv');m.updateMatrix();geo.applyMatrix4(m.matrix);
    if(!grouped.has(m.material))grouped.set(m.material,[]);
    grouped.get(m.material).push(geo);m.removeFromParent();
  }
  for(const [material,geos] of grouped)parent.add(new T.Mesh(mergeGeometries(geos),material));
}

export function keepsakes(){
  const root=new T.Group();
  const ball=group(root,'BeachBall',0,0,0);
  for(let i=0;i<8;i++)part(ball,new T.SphereGeometry(.48,8,24,i*Math.PI/4,Math.PI/4),[cream,red,cream,blue][i%4],0,0,0);
  const coin=group(root,'PrizeCoin',0,0,0);
  const disk=part(coin,new T.CylinderGeometry(.45,.45,.08,64),'#eda423',0,0,0);disk.rotation.x=Math.PI/2;
  for(const z of [-.041,.041])part(coin,new T.TorusGeometry(.372,.029,12,64),'#ffda69',0,0,z);
  const crown=group(root,'PrizeCrown',0,0,0);
  part(crown,new T.CylinderGeometry(.39,.33,.22,32),'#ed9b20',0,0,0);
  for(let i=0;i<8;i++){
    const p=i*Math.PI/4,q=p+Math.PI/4,m=(p+q)/2;
    triangle(crown,[[.395*Math.cos(p),.09,.395*Math.sin(p)],[.40*Math.cos(m),.36,.40*Math.sin(m)],[.395*Math.cos(q),.09,.395*Math.sin(q)]],'#ffcb36');
    part(crown,new T.SphereGeometry(.039,12,8),'#ffdf6b',.40*Math.cos(m),.36,.40*Math.sin(m));
  }
  part(crown,new T.OctahedronGeometry(.093),'#ec2684',0,.026,.391);
  const sign=group(root,'BeachSign',0,0,0);
  for(const side of [-1,1]){
    pole(sign,timber,[side,0,0],[side,1.1,0],.075);
    for(const y of [.2,.26,.88,.94]){
      const wrap=part(sign,new T.TorusGeometry(.078,.014,8,24),rope,side,y,0);
      wrap.rotation.x=Math.PI/2;
    }
  }
  box(sign,honey,0,.57,0,1.92,.71,.11);box(sign,'#174865',0,.57,.063,1.79,.58,.025);
  const scallop=group(root,'FanShell',0,0,0);
  shell(scallop,0,0);
  return root;
}
