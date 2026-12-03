import * as T from 'three';
import * as C from 'cannon-es';
import { createImpactPlayfield } from './impact-playfield.js';
import { makeBall,makeTable,disposeGroup,ballRadius } from './arena.js';
import { configureImpactWorld,floorGroup,gravity,makeBallShape,shotMass } from '../../shared/impact/target-impact.js';
import { metalTargets } from './metal-catalog.js';
import { tuning } from './tuning.js';
import { unit } from './original-catalog.js';

export function demoShot(scene,index,feedback,original,groundDrop=false,audio) {
  const step=.01, top=1.15;
  const world=new C.World({gravity:new C.Vec3(0,original?-tuning.gravity*unit:-gravity,0),allowSleep:true});
  const surfaces=configureImpactWorld(world);
  if(original)world.solver.iterations=50;
  const floor=new C.Body({mass:0,shape:new C.Plane(),material:surfaces.floor,collisionFilterGroup:floorGroup});
  floor.quaternion.setFromEuler(-Math.PI/2,0,0);floor.aabbNeedsUpdate=true;world.addBody(floor); // refresh the flat plane's bounds for SAP
  const table=makeTable(2.5,.85,top);
  const deck=new C.Body({mass:0,shape:new C.Box(new C.Vec3(1.25,table.thickness/2,.425)),material:surfaces.deck});
  deck.position.set(0,top-table.thickness/2,groundDrop?-2:0);
  world.addBody(deck);
  if(!groundDrop)scene.add(table.view);
  table.view.position.copy(deck.position);
  const field=createImpactPlayfield({scene,world,surfaces,floor,feedback,deckTop:top,step,
    onLanded: target => audio?.play(target.asset.breakSound),
    onBroken: target => audio?.play(target.asset.breakSound),
  });
  field.reset(deck);
  const spec=original??metalTargets[index];
  field.add({assetIndex:index,original,position:new C.Vec3(0,groundDrop?1.5:top+spec.height/2+.004,groundDrop?0:-.08)});
  let ball, shot;
  if(!groundDrop){
    ball=new C.Body({mass:original?tuning.ballMass*tuning.massScale:shotMass,shape:makeBallShape(ballRadius),material:surfaces.ball});
    ball.isShot=true;ball.shotId=1;ball.position.set(.08,top+spec.height*.71,2.5);ball.velocity.set(0,.22,original?-tuning.hitSpeed:-16);
    let hit = false;
    ball.addEventListener('collide', ({body}) => {
      if (hit || !field.targets.some(target => target.body === body)) return;
      hit = true;
      audio?.play(spec.hitSound);
    });
    world.addBody(ball);
    shot=makeBall();scene.add(shot);
  }
  const ground=new T.Mesh(new T.PlaneGeometry(18,18),new T.MeshStandardMaterial({color:'#bdab86',roughness:.82}));
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  let elapsed=0,remainder=0;
  return {
    tick(delta){
      remainder+=Math.min(delta,.08);
      while(remainder>=step){elapsed+=step;field.step(elapsed);remainder-=step;}
      for(const item of field.items){item.view.position.copy(item.body.position);item.view.quaternion.copy(item.body.quaternion);}
      if(shot){shot.position.copy(ball.position);shot.visible=elapsed<1.4;}
      feedback.draw(feedback.sample(elapsed),elapsed);
      field.drawEffects(elapsed);
    },
    dispose(){
      audio?.clear();
      field.reset(deck);field.disposeEffects();disposeGroup(table.view);
      if(shot)disposeGroup(shot);
      ground.geometry.dispose();ground.material.dispose();ground.removeFromParent();
    }
  };
}
