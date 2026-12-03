import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { cloneArenaModel,ensureTargetModels,makeFittedModel } from './models.js';
import { makeTable,unityScale } from './arena.js';
import { metalTargets } from './metal-catalog.js';
import { demoShot } from './workshop-demo.js';
import { onLanguage, tx } from './editor/i18n.js';
import { createReskinControls } from './editor/reskin-controls.js';
import { createModelActions } from './editor/model-actions.js';
import { createAssetStudio, studioRigs } from './editor/asset-studio.js';
import { createAssetPrompt } from './editor/asset-prompt.js';
import { createVideoReference } from './editor/video-reference.js';
import { saveFile } from './editor/files.js';
import { gltfLoader } from './gltf-load.js';
import { createJarLiquid, jarLiquidExportTime } from './effects/jar-liquid.js';
import { originalAsset, typeNames } from './original-catalog.js';
import { disposeReskinCache, getReskin, getModelEdits, lightDirection, originalModelEdits, paintReskin, reskinKey, skinDefaults } from './reskins.js';
import { createImpactFeedback } from '../../shared/impact/impact-feedback.js';

const props=[
  ['cannon','Pháo (bản gốc)','Cannon (original)'],['table','Bàn phao cứu sinh (bản gốc)','Life ring table (original)'],
  ['ball','Đạn sao ba màu','Three-colour star ball'],['beach','Toàn cảnh Vịnh Nắng','Sunny Bay panorama'],
  ['BeachGate','Cổng gỗ và dây cờ','Wooden gate and bunting'],['LifeguardHut','Chòi cứu hộ','Lifeguard hut'],['Surfboard','Ván lướt','Surfboard'],
  ['SailboatCoral','Thuyền buồm cam','Orange sailboat'],['SailboatPink','Thuyền buồm hồng','Pink sailboat'],['LifeRing','Phao cứu sinh','Life ring'],
  ['palm','Dừa ven biển','Coastal palm'],['SmallShell','Vỏ sò','Seashell'],['SeaStar','Sao biển','Starfish'],
  ['ShoreStoneGranite','Đá bờ biển','Shore rock'],['CoastalAgave','Cây lá nhọn','Coastal agave'],
  ['Pennants','Dây cờ tam giác','Pennant flags'],['BeachBall','Bóng bãi biển','Beach ball'],['FanShell','Vỏ sò quạt','Fan shell'],
  ['PrizeCoin','Xu thưởng','Prize coin'],['PrizeCrown','Vương miện','Crown'],['BeachSign','Biển gỗ bện dây','Wooden rope sign'],
];
const frames=[
  ['6.2','Lon và chóp lật nghiêng','Cans and cones tipping'],['9.4','Dây chuyền mất chân đỡ','Chain reaction after supports fall'],
  ['16.8','Thanh dài và va chạm','Long bar at impact'],['20.8','Tấm vỏ tím rời trên cát','Purple shell fragment on the sand'],
  ['42.0','Tường sao chính diện','Front view of the star wall'],['54.0','Đạn trước bàn','Ball in front of the table'],
  ['60.5','Mảnh vàng dưới chân bàn','Gold fragments by the table base'],['82.0','Khối thép lăn khỏi mép','Steel block rolling over the edge'],
  ['87.0','Mặt bên của khối sao','Side of the star block'],['cannon','Pháo và bệ xoay · 16,8 s','Cannon and turntable · 16.8 s'],
];
const stateLabels = new Map([
  ['intact',['Nguyên vẹn','Intact']],['hit',['Sau va chạm','After impact']],['spread',['Tách vỏ','Separated shell']],
  ['spill',['Chất lỏng đọng lại','Settled liquid']],
  ['ground-hit',['Hũ vỡ trên cát','Jar breaks on sand']],
  ['ambient',['Sóng và gió','Waves and wind']],['Khai hỏa',['Khai hỏa','Fire']],['Đảo nòng',['Đảo nòng','Move barrel']],
]);
const get=id=>document.getElementById(id);
const originalNames = ['Round can', 'Cone', 'Square can', 'Blue jar', 'Pink jar', 'Yellow jar', 'Red jar',
  'Orange jar', 'Purple jar', 'Stone block', 'Stone cylinder', 'Wooden crate', 'Wooden cylinder', 'Ice block', 'Ice cylinder'];
const originalTargets = Object.entries(typeNames).map(([type, vi], index) => ({
  ...originalAsset(Number(type), [1,1,1]), label: vi, labelEn: originalNames[index],
}));
const targets = new Map([...metalTargets, ...originalTargets].map(asset => [reskinKey(asset), asset]));
const skinnableProps = new Set(['ball', 'table', 'cannon']);

function hasLitMaterial(view) {
  let supported = false;
  view.traverse(object => {
    if (object.isMesh && [object.material].flat().some(material => material.isMeshStandardMaterial)) supported = true;
  });
  return supported;
}

export function createAssetRoom(renderer,gameScene,gameAudio,gameReference) {
  const scene=new T.Scene();scene.background=new T.Color('#284452');scene.environment=gameScene.environment;
  const sun=new T.DirectionalLight('#fff2cf',2.5);sun.position.set(-3,6,5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = .012;
  const studioFill = new T.HemisphereLight('#e6f7ff','#cfab8d',1.6);
  const gameFill = new T.DirectionalLight();
  gameFill.visible = false;
  scene.add(sun, studioFill, gameFill);
  const floor = new T.Mesh(new T.PlaneGeometry(60,60), new T.ShadowMaterial({ opacity: .4, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const camera=new T.PerspectiveCamera(39,1,.02,180);
  const canvas = renderer.domElement;
  const canvasParent = canvas.parentElement;
  const viewport = get('asset-viewport');
  const comparisonLabels = get('asset-comparison-labels');
  const compareButton = get('asset-compare');
  const baselineButton = get('asset-baseline');
  const lightButton = get('asset-game-light');
  const viewButton = get('asset-game-view');
  const replayButton = get('asset-replay');
  const gameGuide = get('asset-game-guide');
  const gizmo = new TransformControls(camera, canvas);
  const transform = get('asset-transform');
  gizmo.enabled = false;
  gizmo.setSize(.85);
  scene.add(gizmo.getHelper());
  const grid = new T.GridHelper(20, 40, '#829da8', '#49636d');
  grid.visible = false;
  scene.add(grid);
  const orbit=new OrbitControls(camera,canvas);orbit.enableDamping=true;orbit.enabled=false;
  const select=get('asset-choice'), states=get('asset-state'), help=get('asset-help');
  const sliders={},values=new Map(),localize=[];
  const settings=[
    ['x','Chiều rộng',.55,1.8,1,'Width'],['y','Chiều cao',.55,1.8,1,'Height'],['z','Chiều sâu',.55,1.8,1,'Depth'],
    ['metal','Độ kim loại',0,1,.62,'Metalness'],['rough','Độ nhám',.06,1,.31,'Roughness'],
    ['spread','Khoảng tách mảnh',0,1.5,.48,'Fragment spacing'],['speed','Tốc độ phát lại',.2,1.8,1,'Playback speed'],
  ];
  let root,mixer,feedback,demo,active=false,materials=[],parts=[],animations=[];
  let revision = 0;
  let previewWidth = 0, previewHeight = 0;
  const skinCache = new Map(), baselineCache = new Map();
  const bounds = new T.Box3();
  const lightVector = new T.Vector3();
  const studioSunPosition = sun.position.clone();
  const previewDefaults = Object.fromEntries(settings.map(([key,,,,initial]) => [key, initial]));
  const zeroPose = { position: [0, 0, 0], rotation: [0, 0, 0] };
  const poses = new Map();
  let pose = zeroPose;
  let ownedView, customOption, customFilename;
  let previewModel, previewLiquid;
  let currentLook = null, baseline = null, previewSkin = null;
  let previewBackground = '#284452', comparing = false, gameLighting = false, baselineCaptured = false;
  let helpText=['',''];
  function setHelp(vi,en){
    helpText=[vi,en];
    help.textContent=tx(...helpText);
  }
  for(const [vi,en,choices] of [
    ['Mục tiêu mẫu','Workshop targets',metalTargets.map(a=>[a.key,a.label,a.labelEn])],
    ['Mục tiêu các màn gốc','Original level targets',originalTargets.map(a=>[reskinKey(a),a.label,a.labelEn])],
    ['Pháo, bàn và cảnh biển','Cannon, table and beach',props],
  ]){
    const group=document.createElement('optgroup');
    localize.push(()=>{group.label=tx(vi,en);});
    for(const [key,label,english] of choices){
      const option=new Option(label,key);
      localize.push(()=>{option.textContent=tx(label,english);});
      group.append(option);
    }
    select.append(group);
  }
  for(const [key,label,min,max,initial,english] of settings){
    const field=document.createElement('label'),range=document.createElement('input'),display=document.createElement('span');
    range.type='range';range.min=min;range.max=max;range.step=.01;range.value=initial;
    field.append(display,range);get('asset-sliders').append(field);
    sliders[key]={field,range,display,label,english};
    range.oninput=()=>{rememberShape();apply();modelActions.edited();};
  }
  for(const [time,vi,en] of frames){
    const a=document.createElement('a');a.href=import.meta.env.BASE_URL+'reference/'+time+'.jpg';a.target='_blank';a.rel='noopener';
    const img=new Image();img.loading='lazy';img.src=a.href;
    const caption=document.createTextNode('');
    localize.push(()=>{
      img.alt=tx(vi,en);
      caption.data=time==='cannon'?img.alt:time+' s · '+img.alt;
    });
    a.append(img,caption);get('reference-grid').append(a);
  }
  const target=()=>targets.get(select.value);
  const isKnownAsset = key => targets.has(key) || skinnableProps.has(key);
  const modelActions = createModelActions(() => {
    if (!root || !currentLook) return null;
    const previewKey = select.value;
    const { shape } = currentLook;
    return {
      subject: root, key: isKnownAsset(previewKey) ? previewKey : null,
      skin: previewSkin,
      model: { ...pose, scale: [shape.x, shape.y, shape.z],
        metalness: shape.metal === previewDefaults.metal ? null : shape.metal,
        roughness: shape.rough === previewDefaults.rough ? null : shape.rough },
      original: ownedView ? null : { skin: getReskin(previewKey) ?? skinDefaults, model: originalModelEdits },
    };
  }, exportGLB, isKnownAsset);
  const skins = createReskinControls({
    isKnownAsset,
    getGameLightAngles,
    getSavedSkin: key => modelActions.getSaved(key)?.skin,
    report: modelActions.report,
    onEdit: modelActions.edited,
    async selectAsset(key) { select.value = key; await choose(); },
    onPreview(skin, options) {
      if (!root) return;
      previewSkin = skin;
      if (skin) studio.syncModelLevels(skin);
      previewBackground = options.background;
      orbit.autoRotate = options.rotation;
      apply();
    },
  });
  const studio = createAssetStudio(update => {
    gameLighting = false;
    lightButton.setAttribute('aria-pressed', 'false');
    const fields = { key: 'keyLight', fill: 'fillLight', reflection: 'reflectionLight' };
    const changes = Object.fromEntries(Object.entries(fields).filter(([key]) => key in update)
      .map(([key, field]) => [field, update[key]]));
    const position = studioRigs[update.rig]?.position;
    if (position) Object.assign(changes, lightAngles(lightVector.fromArray(position)), { specular: true });
    if (skins.getDraft() && Object.keys(changes).length) skins.editDraft(changes);
    else apply();
  }, ({ orbit: rotateSpeed, zoom: zoomSpeed, fov }) => {
    orbit.rotateSpeed = rotateSpeed;
    orbit.zoomSpeed = zoomSpeed;
    camera.fov = fov;
    camera.updateProjectionMatrix();
  });
  const prompt = createAssetPrompt(() => root ? {
    asset: select.selectedOptions[0]?.textContent,
    skin: skins.getDraft(),
    studio: studio.getLighting(),
    camera: studio.getCamera(),
  } : null, edit => {
    if (edit.skin) skins.editDraft(edit.skin);
    if (edit.studio) studio.editLight(edit.studio);
    if (edit.camera) studio.editCamera(edit.camera);
    comparing = true;
    syncPreviewButtons();
  });
  const videoReference = createVideoReference();
  function renderSliderLabels(){
    for(const {display,label,english,range} of Object.values(sliders)){
      const name=tx(label,english);
      range.setAttribute('aria-label',name);
      display.textContent=name+' · '+Number(range.value).toFixed(2);
    }
  }
  function renderStateLabels(){
    for(const option of states.options){
      const labels=stateLabels.get(option.value);
      if (option.value === 'hit' && target()?.jar) option.textContent = tx('Hũ vỡ · Chất lỏng bắn', 'Broken jar · Liquid splash');
      else if(labels)option.textContent=tx(...labels);
    }
  }
  function renderLanguage(){
    localize.forEach(render=>render());
    renderStateLabels();
    renderSliderLabels();
    help.textContent=tx(...helpText);
    renderGameGuide();
  }
  onLanguage(renderLanguage);
  renderLanguage();
  function apply(){
    renderSliderLabels();
    if (!root) { updateLighting(studio.getLighting(), null, gameLighting); modelActions.sync(); return; }
    const shape = Object.fromEntries(settings.map(([key]) => [key, Number(sliders[key].range.value)]));
    currentLook = { skin: previewSkin, background: previewBackground, shape, pose, lighting: studio.getLighting(), gameLighting };
    showLook(currentLook, skinCache);
    if (mixer) mixer.timeScale = shape.speed;
    modelActions.sync();
  }

  function showLook(look, cache) {
    const { skin, shape, background, pose, lighting, gameLighting: useGameLight } = look;
    root.scale.set(shape.x, shape.y, shape.z);
    root.position.fromArray(pose.position);
    root.rotation.set(...pose.rotation);
    for (const {part,start,dir} of parts) part.position.copy(start).addScaledVector(dir,shape.spread);
    paintReskin(previewModel, skin, cache, {
      metalness: !materials.length || shape.metal === previewDefaults.metal ? null : shape.metal,
      roughness: !materials.length || shape.rough === previewDefaults.rough ? null : shape.rough,
    });
    if (previewLiquid) previewLiquid.setColor(target().color, skin);
    if (look.floorY === undefined) look.floorY = bounds.setFromObject(root).min.y - pose.position[1] - .02;
    floor.position.y = look.floorY;
    grid.position.y = look.floorY + .005;
    grid.visible = get('asset-grid').checked;
    floor.material.opacity = (skin?.shadow ?? !!ownedView)
      ? (useGameLight && !skin ? gameReference.getShadowOpacity() : skin?.shadowOpacity ?? .4) : 0;
    scene.background.set(background);
    updateLighting(lighting, skin, useGameLight);
  }

  function lightFrom(source, viewLight) {
    viewLight.position.copy(source.position).sub(source.target.position).setLength(9);
    viewLight.color.copy(source.color);
    viewLight.intensity = source.intensity;
  }

  function updateLighting(lighting, skin, useGameLight) {
    studioFill.visible = !useGameLight;
    gameFill.visible = useGameLight;
    if (useGameLight) {
      scene.environment = gameScene.environment;
      scene.environmentIntensity = gameScene.environmentIntensity;
      lightFrom(gameReference.key, sun);
      lightFrom(gameReference.rim, gameFill);
    } else {
      scene.environment = lighting.environment === 'original' ? gameScene.environment
        : lighting.environment === 'none' ? null : studio.getTexture(lighting.environment) ?? null;
      scene.environmentIntensity = skin ? studio.defaultLighting.reflection : lighting.reflection;
      const rig = studioRigs[lighting.rig];
      sun.color.set(rig.color);
      sun.intensity = skin ? studio.defaultLighting.key : lighting.key;
      studioFill.intensity = skin ? studio.defaultLighting.fill : lighting.fill;
      if (rig.position) sun.position.set(...rig.position);
      else if (skin) lightDirection(skin, sun.position).multiplyScalar(9);
      else sun.position.copy(studioSunPosition);
    }
  }

  function getGameLightAngles() {
    return lightAngles(lightVector.copy(gameReference.key.position).sub(gameReference.key.target.position));
  }

  function lightAngles(direction) {
    direction.normalize();
    const azimuth = Math.round(T.MathUtils.euclideanModulo(T.MathUtils.radToDeg(Math.atan2(direction.x, direction.z)), 360)) % 360;
    const elevation = Math.round(T.MathUtils.radToDeg(Math.asin(direction.y)));
    return { azimuth, elevation };
  }

  function renderGameGuide() {
    const { azimuth, elevation } = getGameLightAngles();
    const fov = Math.round(gameReference.camera.fov);
    const shadow = Math.round(gameReference.getShadowOpacity() * 100);
    const text = tx(`Đèn chính ${azimuth}° ngang, ${elevation}° cao · Bóng ${shadow}% · Camera ${fov}°`,
      `Key light ${azimuth}° azimuth, ${elevation}° elevation · Shadow ${shadow}% · Camera ${fov}°`);
    if (gameGuide.textContent !== text) gameGuide.textContent = text;
  }

  function comparisonActive() { return comparing && !!currentLook && !!baseline; }

  function syncPreviewButtons() {
    replayButton.hidden = !mixer;
    const canCompare = !!baseline;
    compareButton.disabled = baselineButton.disabled = !canCompare;
    viewButton.disabled = get('asset-fit').disabled = !root;
    compareButton.setAttribute('aria-pressed', String(comparisonActive()));
    baselineButton.hidden = !comparisonActive();
    comparisonLabels.hidden = !comparisonActive();
    transform.disabled = !root || comparisonActive();
    const tool = transform.value;
    if (root && !comparisonActive() && tool !== 'none') {
      gizmo.setMode(tool);
      gizmo.attach(root);
      gizmo.enabled = active;
    } else {
      gizmo.enabled = false;
      gizmo.detach();
      gizmo.dragging = false;
    }
    get('asset-pose-reset').disabled = !root;
  }
  replayButton.onclick = () => mixer?.setTime(0);

  compareButton.onclick = () => { comparing = !comparing; syncPreviewButtons(); };
  baselineButton.onclick = () => {
    baseline = { ...currentLook };
    baselineCaptured = true;
    comparing = true;
    syncPreviewButtons();
    setHelp('Đã lấy bản hiện tại làm mốc. Các thay đổi tiếp theo hiện ở bên Sau.',
      'Current preview set as the baseline. Further changes appear on the After side.');
  };
  lightButton.onclick = () => {
    gameLighting = !gameLighting;
    lightButton.setAttribute('aria-pressed', String(gameLighting));
    apply();
  };
  transform.onchange = syncPreviewButtons;
  get('asset-grid').onchange = apply;
  get('asset-snap').onchange = ({ target }) => {
    gizmo.setTranslationSnap(target.checked ? .1 : null);
    gizmo.setRotationSnap(target.checked ? Math.PI / 12 : null);
    gizmo.setScaleSnap(target.checked ? .1 : null);
  };
  function rememberShape() {
    if (!ownedView) values.set(select.value, settings.map(([key]) => Number(sliders[key].range.value)));
  }
  function setPose(next) {
    pose = next;
    if (!ownedView) poses.set(select.value, pose);
    apply();
    modelActions.edited();
  }
  gizmo.addEventListener('dragging-changed', ({ value }) => { orbit.enabled = active && !value; });
  gizmo.addEventListener('objectChange', () => {
    if (gizmo.mode === 'scale') {
      for (const axis of ['x', 'y', 'z']) {
        const range = sliders[axis].range;
        range.value = T.MathUtils.clamp(root.scale[axis], Number(range.min), Number(range.max)).toFixed(2);
      }
      rememberShape();
    }
    setPose({ position: root.position.toArray(), rotation: root.rotation.toArray().slice(0, 3) });
  });
  get('asset-pose-reset').onclick = () => {
    for (const axis of ['x', 'y', 'z']) sliders[axis].range.value = previewDefaults[axis];
    rememberShape();
    setPose(zeroPose);
  };

  function cleanup(){
    demo?.dispose();demo=null;
    if(root){mixer?.stopAllAction();root.removeFromParent();}
    if (ownedView) {
      paintReskin(ownedView, null, skinCache);
      disposeOwnedView(ownedView);
    }
    ownedView = null;
    previewLiquid?.dispose();
    previewLiquid = previewModel = null;
    disposeReskinCache(skinCache);
    disposeReskinCache(baselineCache);
    materials=[];parts=[];root=null;mixer=null;animations=[];
    currentLook = baseline = previewSkin = null;
    baselineCaptured = false;
    syncPreviewButtons();
    floor.visible = false;
    grid.visible = false;
    orbit.autoRotate = false;
    prompt.select(null);
    modelActions.sync();
  }
  // Quick views for comparing faces with the video: the cans' bottoms show at 6.2 s, star block sides at 87 s.
  const views={front:[0,.06,1],side:[1,.06,0],bottom:[0,-1,.0001],top:[0,1,.0001],corner:[.58,.31,1]};
  let lastFrame={center:new T.Vector3(),distance:2};
  function fittingDistance(radius) {
    const halfFov = T.MathUtils.degToRad(camera.fov * .5);
    const halfVisible = Math.min(halfFov, Math.atan(Math.tan(halfFov) * camera.aspect));
    return Math.max(.7, radius * 1.15 / Math.sin(halfVisible));
  }
  function frame(center,distance,view='corner'){
    lastFrame={center:center.clone(),distance};
    orbit.target.copy(center);
    const dir = view.isVector3 ? view : new T.Vector3(...views[view]).normalize();
    camera.position.copy(center).addScaledVector(dir,distance);
    orbit.update();
  }
  for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>frame(lastFrame.center,lastFrame.distance,button.dataset.view);
  function frameModel(direction) {
    resizePreview();
    const box = bounds.setFromObject(root);
    const radius = box.getSize(new T.Vector3()).length() * .5;
    frame(box.getCenter(new T.Vector3()), fittingDistance(radius), direction);
  }
  get('asset-fit').onclick = () => {
    if (root) frameModel(camera.getWorldDirection(new T.Vector3()).negate());
  };
  viewButton.onclick = () => {
    if (!root) return;
    studio.editCamera({ fov: gameReference.camera.fov });
    frameModel(gameReference.camera.getWorldDirection(new T.Vector3()).negate());
    setHelp('Đang xem model theo góc camera trong màn chơi.', 'Preview framed from the game camera angle.');
  };
  function build(resetCamera=true){
    cleanup();const key=select.value,spec=target(),mode=states.value;
    root=new T.Group();scene.add(root);
    const gameModel = getModelEdits(key);
    pose = poses.get(key) ?? modelActions.getSaved(key)?.model ?? gameModel;
    let view;
    if(spec){
      const modelKey = spec.key;
      const stateSuffix = mode === 'intact' ? '' : mode === 'ground-hit' && spec.groundBroken ? '-ground' : '-damaged';
      view=makeFittedModel(modelKey+stateSuffix,spec.width,spec.height,spec.depth,modelKey);
    }else{
      const standalone=['cannon','table','beach','ball'].includes(key);
      const souvenir=['BeachBall','FanShell','PrizeCoin','PrizeCrown','BeachSign'].includes(key);
      const asset=cloneArenaModel(standalone?key:souvenir?'keepsakes':'beach');
      // The original table is a nine-slice rig; show it laid out three cubes wide and one deep.
      if(key==='table')asset.model=makeTable(3*unityScale,unityScale,1.34,undefined,true).view;
      view=standalone?asset.model:key==='palm'?asset.model.getObjectByName('PalmCrown0').parent:asset.model.getObjectByName(key);
      view.removeFromParent();
      if(!standalone)view.position.set(0,0,0);
      animations=standalone?asset.animations:[];
    }
    root.add(view);
    previewModel = view;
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
    if(spec) view.traverse(o => { if (o.isMesh) materials.push(o.material); });
    if (spec?.jar && mode !== 'intact') {
      const liquid = previewLiquid = createJarLiquid();
      const span = Math.sqrt(spec.width * spec.depth);
      liquid.group.position.set(center.x, bounds.min.y + .025, center.z);
      liquid.group.scale.setScalar(span);
      const onGround = mode === 'ground-hit';
      liquid.configure((center.y - liquid.group.position.y) / span * (onGround ? .68 : 1), { onGround });
      root.add(liquid.group);
      if (mode === 'hit' || onGround) {
        animations = [liquid.makeClip()];
        mixer = new T.AnimationMixer(root);
        mixer.clipAction(animations[0]).play();
        mixer.setTime(jarLiquidExportTime);
      } else liquid.sample(liquid.duration);
      frameModel(resetCamera ? 'corner' : camera.getWorldDirection(new T.Vector3()).negate());
    } else if(animations.length&&mode!=='intact'){
      mixer=new T.AnimationMixer(view);
      const clips=key==='beach'?animations:animations.filter(c=>c.name===mode);
      clips.forEach(c=>mixer.clipAction(c).play());
    }
    if(resetCamera && !previewLiquid){
      if(key==='beach'){camera.position.set(0,2.6,5.5);orbit.target.set(0,1.2,-7);orbit.update();}
      else frame(center, fittingDistance(radius));
    }
    for(const [k,s] of Object.entries(sliders))s.field.hidden=(['metal','rough'].includes(k)&&!spec)||(k==='spread'&&mode!=='spread')||(k==='speed'&&!mixer);
    get('asset-demo').hidden=!spec;
    setHelp('Kéo để xoay · Cuộn hoặc chụm để thu phóng','Drag to rotate · Scroll or pinch to zoom');
    apply();
    const supportsFinish = isKnownAsset(key) || key !== 'beach' && hasLitMaterial(view);
    floor.visible = supportsFinish;
    skins.select(supportsFinish ? key : null);
    baseline = {
      skin: getReskin(key) ?? (isKnownAsset(key) ? skinDefaults : null),
      background: previewBackground,
      shape: { ...previewDefaults, ...modelShape(gameModel) },
      pose: gameModel,
      lighting: studio.getLighting(),
      gameLighting,
    };
    syncPreviewButtons();
    prompt.select(root);
  }
  function modelShape(model) {
    const [x, y, z] = model.scale;
    return { x, y, z, metal: model.metalness ?? previewDefaults.metal, rough: model.roughness ?? previewDefaults.rough };
  }

  async function choose(){
    const token = ++revision;
    if (select.value === customOption?.value) select.selectedIndex = 0;
    customOption?.remove();
    customOption = null;
    const key=select.value,spec=target();
    get('asset-export').disabled = true;
    skins.select(null);
    if (spec?.original) {
      cleanup();
      states.disabled = true;
      setHelp('Đang tải model…','Loading model…');
      try { await ensureTargetModels([spec]); } catch {
        if (token === revision) setHelp('Không tải được model.','Could not load the model.');
        return;
      }
      if (!active || token !== revision) return;
    }
    states.replaceChildren(new Option('Nguyên vẹn','intact'));
    if (spec) {
      states.append(new Option('Sau va chạm','hit'));
      if (spec.jar) states.append(new Option('Hũ vỡ trên cát', 'ground-hit'), new Option('Chất lỏng đọng lại', 'spill'));
      states.append(new Option('Tách vỏ','spread'));
    }
    else if(['table','beach','cannon'].includes(key)){
      const clips=cloneArenaModel(key).animations;
      if(key==='beach')states.append(new Option('Sóng và gió','ambient'));
      else clips.forEach(c=>states.append(new Option(c.name,c.name)));
    }
    states.disabled=states.length===1;
    renderStateLabels();
    const shape = modelShape(modelActions.getSaved(key)?.model ?? getModelEdits(key));
    settings.forEach(([k,,,,initial],i)=>sliders[k].range.value=values.get(key)?.[i]??shape[k]??initial);
    build();
  }
  select.onchange=choose;states.onchange=()=>build(false);
  get('asset-reset').onclick=()=>{
    for (const [key, field] of Object.entries(sliders)) field.range.value = previewDefaults[key];
    rememberShape();
    setPose(zeroPose);
  };
  get('asset-demo').onclick=()=>{
    const spec=target(), index=metalTargets.indexOf(spec);
    if (!spec) return;
    skins.select(null);
    cleanup();feedback??=createImpactFeedback(scene,true);
    if(feedback.muted!==gameAudio.muted)feedback.toggle();
    feedback.silent = Boolean(spec.original);
    const groundDrop = spec?.jar && states.value === 'ground-hit';
    feedback.unlock();gameReference.audio?.unlock();
    demo=demoShot(scene,index,feedback,spec.original ? spec : undefined,groundDrop,gameReference.audio);
    frame(new T.Vector3(0,groundDrop ? .64 : 1,0),(groundDrop ? 3.6 : 4.8)/Math.min(camera.aspect,1));
    if (groundDrop) setHelp('Thử thả hũ xuống cát · Nhấn lại để phát lại','Jar drop onto sand · Press again to replay');
    else setHelp('Va chạm ở kích thước trong game · Nhấn lại để phát lại','Impact at game scale · Press again to replay');
    for(const [key,s] of Object.entries(sliders))s.field.hidden=key!=='speed';
    get('asset-export').disabled=true;
  };
  function disposeOwnedView(view) {
    const resources = new Set();
    view.traverse(object => {
      if (!object.isMesh) return;
      resources.add(object.geometry);
      for (const material of [object.material].flat()) {
        resources.add(material);
        for (const value of Object.values(material)) if (value?.isTexture) resources.add(value);
      }
    });
    for (const resource of resources) resource.dispose();
  }
  function showCustom(view, clips, name) {
    cleanup();
    skins.select(null);
    ownedView = view;
    customFilename = name;
    customOption?.remove();
    select.append(customOption = new Option(name, '__custom__'));
    customOption.disabled = true;
    select.value = customOption.value;
    states.replaceChildren(new Option(tx('Nguyên vẹn', 'Intact'), 'intact'));
    states.disabled = true;
    root = new T.Group();
    root.name = name;
    root.add(view); scene.add(root);
    previewModel = view;
    pose = zeroPose;
    const standard = new Set();
    view.traverse(object => {
      if (!object.isMesh) return;
      object.castShadow = object.receiveShadow = !object.name.startsWith('SmashFestLiquid');
      for (const material of [object.material].flat()) if (material.isMeshStandardMaterial) standard.add(material);
    });
    // A GLB may have many distinct finishes. Preserve its original PBR values.
    if (view.isMesh && standard.size === 1) materials = [...standard];
    animations = clips;
    if (animations.length) {
      mixer = new T.AnimationMixer(view);
      animations.forEach(clip => mixer.clipAction(clip).play());
    }
    frameModel('corner');
    for (const [key, field] of Object.entries(sliders)) {
      field.range.value = previewDefaults[key];
      field.field.hidden = key === 'spread' || (key === 'speed' && !clips.length)
        || (['metal', 'rough'].includes(key) && !materials.length);
    }
    get('asset-demo').hidden = true;
    floor.visible = true;
    apply();
    if (standard.size) skins.select(null, true);
    baseline = { ...currentLook };
    syncPreviewButtons();
    prompt.select(root);
  }
  get('asset-primitive-create').onclick = () => {
    const option = get('asset-primitive').selectedOptions[0];
    const geometries = {
      box: () => new T.BoxGeometry(1, 1, 1),
      sphere: () => new T.SphereGeometry(.6, 32, 20),
      cylinder: () => new T.CylinderGeometry(.5, .5, 1, 32),
      cone: () => new T.ConeGeometry(.58, 1.15, 32),
      torus: () => new T.TorusGeometry(.52, .17, 16, 48),
    };
    revision++;
    const material = new T.MeshStandardMaterial({ color: get('asset-primitive-color').value });
    showCustom(new T.Mesh(geometries[option.value](), material), [], option.textContent);
    setHelp('Đã tạo model. Dùng công cụ biến đổi hoặc tải GLB.', 'Model created. Transform it or save a GLB.');
  };
  // Load a GLB from disk (for example one exported here) to check that it round-trips.
  get('asset-import').onclick=()=>get('asset-file').click();
  get('asset-file').onchange=async()=>{
    const file=get('asset-file').files[0];get('asset-file').value='';
    if(!file)return;
    const token = ++revision;
    try{
      const gltf=await gltfLoader.parseAsync(await file.arrayBuffer(),'');
      if (!active || token !== revision) { disposeOwnedView(gltf.scene); return; }
      showCustom(gltf.scene, gltf.animations, file.name.replace(/\.glb$/i, ''));
      setHelp(`Đã nhập ${file.name} · ${animations.length} clip`,`Imported ${file.name} · ${animations.length} clips`);
    }catch(error){if (token === revision) setHelp('Không đọc được GLB: '+error.message,'Could not read GLB: '+error.message);}
  };
  async function exportGLB(){
    if (!root) return false;
    const model = root;
    const filename = (ownedView ? customFilename : select.value+'-'+states.value) + '.glb';
    try{
      const {GLTFExporter}=await import('three/addons/exporters/GLTFExporter.js');
      if (model !== root) return false;
      let output = model;
      if (previewLiquid && animations.length) {
        // A viewer that opens the file without playing the clip still shows a recognizable splash.
        output = model.clone(true);
        const snapshot = new T.AnimationMixer(output);
        snapshot.clipAction(animations[0]).play();
        snapshot.setTime(jarLiquidExportTime);
      }
      const buffer=await new GLTFExporter().parseAsync(output,{binary:true,animations});
      const saved=await saveFile(filename,new Blob([buffer], {type:'model/gltf-binary'}),'model/gltf-binary');
      if (!saved && model === root) setHelp('Không lưu được tệp ở đây.','Could not save the file here.');
      return saved;
    }catch(error){setHelp('Xuất GLB thất bại: '+error.message,'GLB export failed: '+error.message); return false;}
  }
  get('asset-export').onclick=exportGLB;
  function resizePreview() {
    const width = viewport.clientWidth, height = viewport.clientHeight;
    if (!width || !height) return;
    if (previewWidth !== width || previewHeight !== height) {
      previewWidth = width; previewHeight = height;
      renderer.setSize(width, height, false);
    }
    const aspect = (comparisonActive() ? Math.floor(width / 2) : width) / height;
    if (camera.aspect === aspect || aspect <= 0) return;
    const scale = Math.min(camera.aspect, 1) / Math.min(aspect, 1);
    camera.position.sub(orbit.target).multiplyScalar(scale).add(orbit.target);
    lastFrame.distance *= scale;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  function renderComparison() {
    const split = Math.floor(previewWidth / 2);
    renderer.setScissorTest(true);
    try {
      renderer.setViewport(0, 0, split, previewHeight);
      renderer.setScissor(0, 0, split, previewHeight);
      showLook(baseline, baselineCache);
      renderScene();
      renderer.setViewport(split, 0, previewWidth - split, previewHeight);
      renderer.setScissor(split, 0, previewWidth - split, previewHeight);
      showLook(currentLook, skinCache);
      renderScene();
    } finally {
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, previewWidth, previewHeight);
    }
  }
  function renderScene() {
    if (!root || !get('asset-wire').checked) {
      renderer.render(scene, camera);
      return;
    }
    const original = new Map();
    root.traverse(mesh => {
      if (!mesh.isMesh) return;
      for (const material of [mesh.material].flat()) {
        if (!original.has(material)) original.set(material, material.wireframe);
        material.wireframe = true;
      }
    });
    try { renderer.render(scene, camera); }
    finally { for (const [material, wireframe] of original) material.wireframe = wireframe; }
  }
  return {
    get active(){return active},
    setSkinStore: modelActions.setStore,
    refreshSkins(useGameBaseline = false) {
      if (useGameBaseline && baseline && !baselineCaptured && isKnownAsset(select.value)) {
        baseline.skin = getReskin(select.value) ?? skinDefaults;
      }
      skins.refresh();
      modelActions.sync();
    },
    open(value){
      if (active === value) return;
      active=value;orbit.enabled=value;document.body.classList.toggle('inspecting',active);
      if(value){
        viewport.append(canvas);
        previewWidth = previewHeight = 0;
        resizePreview();
        choose();
        renderGameGuide();
      } else {
        revision++;
        videoReference.pause();
        studio.close();
        skins.select(null);
        cleanup();
        canvasParent.append(canvas);
      }
    },
    render(dt){
      resizePreview();
      demo?.tick(dt*Number(sliders.speed.range.value));mixer?.update(Math.min(dt,.1));orbit.update();
      get('asset-export').disabled=!root || !!demo;
      if (gameLighting && !comparisonActive()) updateLighting(studio.getLighting(), currentLook?.skin, true);
      renderGameGuide();
      if (comparisonActive()) renderComparison();
      else renderScene();
    }
  };
}
