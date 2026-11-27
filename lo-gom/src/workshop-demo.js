import * as T from 'three';
import * as C from 'cannon-es';
import { createImpactPlayfield } from './impact-playfield.js';
import { makeBall,makeTable,disposeGroup,ballRadius } from './arena.js';
import { configureImpactWorld,floorGroup,gravity,shotMass } from '../../shared/impact/target-impact.js';
import { metalTargets } from './metal-catalog.js';

export function demoShot(scene,index,feedback) {
  const step=1/120, top=1.15;
  const world=new C.World({gravity:new C.Vec3(0,-gravity,0),allowSleep:true});
  const surfaces=configureImpactWorld(world);
  const floor=new C.Body({mass:0,shape:new C.Plane(),material:surfaces.floor,collisionFilterGroup:floorGroup});
  floor.quaternion.setFromEuler(-Math.PI/2,0,0);world.addBody(floor);
  const table=makeTable(2.5,.85,top);
  const deck=new C.Body({mass:0,shape:new C.Box(new C.Vec3(1.25,table.thickness/2,.425)),material:surfaces.deck});
  deck.position.y=top-table.thickness/2;world.addBody(deck);scene.add(table.view);table.view.position.copy(deck.position);
  const field=createImpactPlayfield({scene,world,surfaces,floor,feedback,deckTop:top,step});
  field.reset(deck);
  const spec=metalTargets[index];
  field.add({assetIndex:index,position:new C.Vec3(0,top+spec.height/2+.004,-.08)});
  const ball=new C.Body({mass:shotMass,shape:new C.Sphere(ballRadius),material:surfaces.ball});
  ball.isShot=true;ball.shotId=1;ball.position.set(.08,top+spec.height*.71,2.5);ball.velocity.set(0,.22,-16);
  world.addBody(ball);
  const shot=makeBall();scene.add(shot);
  const ground=new T.Mesh(new T.PlaneGeometry(18,18),new T.MeshStandardMaterial({color:'#bdab86',roughness:.82}));
  ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  let elapsed=0,remainder=0;
  return {
    tick(delta){
      remainder+=Math.min(delta,.08);
      while(remainder>=step){elapsed+=step;field.step(elapsed);remainder-=step;}
      for(const item of field.items){item.view.position.copy(item.body.position);item.view.quaternion.copy(item.body.quaternion);}
      shot.position.copy(ball.position);shot.visible=elapsed<1.4;feedback.draw(feedback.sample(elapsed),elapsed);
    },
    dispose(){field.reset(deck);disposeGroup(table.view);disposeGroup(shot);ground.geometry.dispose();ground.material.dispose();ground.removeFromParent();}
  };
}
