import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { cloneArenaModel,makeFittedModel } from './models.js';
import { metalTargets } from './metal-catalog.js';
import { demoShot } from './workshop-demo.js';
import { createImpactFeedback } from '../../shared/impact/impact-feedback.js';

const props=[
  ['cannon','Pháo Lam Kim'],['table','Bàn phao cứu sinh'],['ball','Đạn sao ba màu'],['beach','Toàn cảnh Vịnh Nắng'],
  ['BeachGate','Cổng gỗ và dây cờ'],['LifeguardHut','Chòi cứu hộ'],['Surfboard','Ván lướt'],
  ['SailboatCoral','Thuyền buồm cam'],['SailboatPink','Thuyền buồm hồng'],['LifeRing','Phao cứu sinh'],
  ['palm','Dừa ven biển'],['SmallShell','Vỏ sò'],['SeaStar','Sao biển'],['ShoreStoneGranite','Đá bờ biển'],['CoastalAgave','Cây lá nhọn'],
  ['Pennants','Dây cờ tam giác'],['BeachBall','Bóng bãi biển'],['FanShell','Vỏ sò quạt'],['PrizeCoin','Xu thưởng'],['PrizeCrown','Vương miện'],['BeachSign','Biển gỗ bện dây'],
];
const frames=[
  ['6.2','Lon và chóp lật nghiêng'],['9.4','Dây chuyền mất chân đỡ'],['16.8','Thanh dài và va chạm'],
  ['20.8','Tấm vỏ tím rời trên cát'],['42.0','Tường sao chính diện'],['54.0','Đạn trước bàn'],['60.5','Mảnh vàng dưới chân bàn'],
  ['82.0','Khối thép lăn khỏi mép'],['87.0','Mặt bên của khối sao'],['cannon','Pháo và bệ xoay · 16,8 s'],
];
const get=id=>document.getElementById(id);

export function createAssetRoom(renderer,environment,gameAudio) {
  const scene=new T.Scene();scene.background=new T.Color('#284452');scene.environment=environment;
  const sun=new T.DirectionalLight('#fff2cf',2.5);sun.position.set(-3,6,5);
  scene.add(sun,new T.HemisphereLight('#e6f7ff','#cfab8d',1.6));
  const camera=new T.PerspectiveCamera(39,1,.02,180);
  const orbit=new OrbitControls(camera,renderer.domElement);orbit.enableDamping=true;orbit.enabled=false;
  const select=get('asset-choice'), states=get('asset-state'), help=get('asset-help');
  const sliders={},values=new Map();
  const settings=[
    ['x','Chiều rộng',.55,1.8,1],['y','Chiều cao',.55,1.8,1],['z','Chiều sâu',.55,1.8,1],
    ['metal','Độ kim loại',0,1,.62],['rough','Độ nhám',.06,1,.31],['spread','Khoảng tách mảnh',0,1.5,.48],
    ['speed','Tốc độ phát lại',.2,1.8,1],
  ];
  let root,mixer,feedback,demo,active=false,materials=[],parts=[],animations=[];
  for(const [title,choices] of [['Mục tiêu',metalTargets.map(a=>[a.key,a.label])],['Pháo, bàn và cảnh biển',props]]){
    const group=document.createElement('optgroup');group.label=title;
    choices.forEach(([key,label])=>group.append(new Option(label,key)));select.append(group);
  }
  for(const [key,label,min,max,initial] of settings){
    const field=document.createElement('label'),range=document.createElement('input'),display=document.createElement('span');
    range.type='range';range.min=min;range.max=max;range.step=.01;range.value=initial;
    range.setAttribute('aria-label',label);field.append(display,range);get('asset-sliders').append(field);
    sliders[key]={field,range,display,label};
    range.oninput=()=>{values.set(select.value,settings.map(([k])=>+sliders[k].range.value));apply();};
  }
  for(const [time,caption] of frames){
    const a=document.createElement('a');a.href=import.meta.env.BASE_URL+'reference/'+time+'.jpg';a.target='_blank';a.rel='noopener';
    const img=new Image();img.loading='lazy';img.src=a.href;img.alt=caption;
    a.append(img,document.createTextNode(time==='cannon'?caption:time+' s · '+caption));get('reference-grid').append(a);
  }
  const target=()=>metalTargets.find(a=>a.key===select.value);
  function apply(){
    const number=k=>+sliders[k].range.value;
    for(const {display,label,range} of Object.values(sliders))display.textContent=label+' · '+Number(range.value).toFixed(2);
    if(!root)return;
    root.scale.set(number('x'),number('y'),number('z'));
    for(const m of materials){m.metalness=number('metal');m.roughness=number('rough');}
    for(const {part,start,dir} of parts)part.position.copy(start).addScaledVector(dir,number('spread'));
    if(mixer)mixer.timeScale=number('speed');
  }
  function cleanup(){
    demo?.dispose();demo=null;
    if(root){mixer?.stopAllAction();root.removeFromParent();}
    for(const m of materials)m.dispose();
    materials=[];parts=[];root=null;mixer=null;animations=[];
  }
  function frame(center,distance){
    orbit.target.copy(center);const dir=new T.Vector3(.58,.31,1).normalize();
    camera.position.copy(center).addScaledVector(dir,distance);
    orbit.update();
  }
  function build(resetCamera=true){
    cleanup();const key=select.value,spec=target(),mode=states.value;
    root=new T.Group();scene.add(root);
    let view;
    if(spec){
      view=makeFittedModel(key+(mode==='intact'?'':'-damaged'),spec.width,spec.height,spec.depth,key);
    }else{
      const standalone=['cannon','table','beach','ball'].includes(key);
      const souvenir=['BeachBall','FanShell','PrizeCoin','PrizeCrown','BeachSign'].includes(key);
      const asset=cloneArenaModel(standalone?key:souvenir?'keepsakes':'beach');
      view=standalone?asset.model:key==='palm'?asset.model.getObjectByName('PalmCrown0').parent:asset.model.getObjectByName(key);
      view.removeFromParent();
      if(!standalone)view.position.set(0,0,0);
      animations=standalone?asset.animations:[];
    }
    root.add(view);
    root.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(root),center=bounds.getCenter(new T.Vector3());
    const radius=bounds.getSize(new T.Vector3()).length()*.5;
    if(mode==='spread'){
      root.traverse(part=>{
        if(!part.isMesh)return;
        const mid=new T.Box3().setFromObject(part).getCenter(new T.Vector3());
        const end=mid.clone().add(mid.clone().sub(center).normalize().multiplyScalar(.45));
        parts.push({part,start:part.position.clone(),dir:part.parent.worldToLocal(end).sub(part.parent.worldToLocal(mid))});
      });
    }
    if(spec){
      const copies=new Map();
      root.traverse(o=>{if(o.isMesh){if(!copies.has(o.material))copies.set(o.material,o.material.clone());o.material=copies.get(o.material);}});
      materials=[...copies.values()];
    }
    if(animations.length&&mode!=='intact'){
      mixer=new T.AnimationMixer(view);
      const clips=key==='beach'?animations:animations.filter(c=>c.name===mode);
      clips.forEach(c=>mixer.clipAction(c).play());
    }
    if(resetCamera){
      if(key==='beach'){camera.position.set(0,2.6,5.5);orbit.target.set(0,1.2,-7);orbit.update();}
      else frame(center,Math.max(.7,radius*3.6/Math.min(camera.aspect,1)));
    }
    for(const [k,s] of Object.entries(sliders))s.field.hidden=(['metal','rough'].includes(k)&&!spec)||(k==='spread'&&mode!=='spread')||(k==='speed'&&mode==='intact'&&!spec);
    get('asset-demo').hidden=!spec;
    help.textContent='Kéo để xoay · Cuộn hoặc chụm để thu phóng';
    apply();
  }
  function choose(){
    const key=select.value,spec=target();
    states.replaceChildren(new Option('Nguyên vẹn','intact'));
    if(spec)states.append(new Option('Sau va chạm','hit'),new Option('Tách vỏ','spread'));
    else if(['table','beach','cannon'].includes(key)){
      const clips=cloneArenaModel(key).animations;
      if(key==='beach')states.append(new Option('Sóng và gió','ambient'));
      else clips.forEach(c=>states.append(new Option(c.name,c.name)));
    }
    states.disabled=states.length===1;
    settings.forEach(([k,,,,initial],i)=>sliders[k].range.value=values.get(key)?.[i]??initial);
    build();
  }
  select.onchange=choose;states.onchange=()=>build(false);
  get('asset-reset').onclick=()=>{values.delete(select.value);choose();};
  get('asset-demo').onclick=()=>{
    const index=metalTargets.indexOf(target());if(index<0)return;
    cleanup();feedback??=createImpactFeedback(scene,true);
    if(feedback.muted!==gameAudio.muted)feedback.toggle();
    feedback.unlock();demo=demoShot(scene,index,feedback);
    frame(new T.Vector3(0,1,0),4.8/Math.min(camera.aspect,1));
    help.textContent='Va chạm ở kích thước trong game · Nhấn lại để phát lại';
    for(const [key,s] of Object.entries(sliders))s.field.hidden=key!=='speed';
    get('asset-export').disabled=true;
  };
  get('asset-export').onclick=async()=>{
    try{
      const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
      const buffer=await new GLTFExporter().parseAsync(root,{binary:true,animations});
      const url=URL.createObjectURL(new Blob([buffer],{type:'model/gltf-binary'}));
      const a=document.createElement('a');a.href=url;a.download=select.value+'-'+states.value+'.glb';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
    }catch(error){help.textContent='Xuất GLB thất bại: '+error.message;}
  };
  return {
    get active(){return active},
    open(value){
      active=value;orbit.enabled=value;document.body.classList.toggle('inspecting',active);
      if(value){camera.aspect=renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight);choose();}
      else cleanup();
    },
    render(dt){
      camera.aspect=renderer.domElement.clientWidth/Math.max(1,renderer.domElement.clientHeight);camera.updateProjectionMatrix();
      demo?.tick(dt*Number(sliders.speed.range.value));mixer?.update(Math.min(dt,.1));orbit.update();
      get('asset-export').disabled=!!demo;
      renderer.render(scene,camera);
    }
  };
}
